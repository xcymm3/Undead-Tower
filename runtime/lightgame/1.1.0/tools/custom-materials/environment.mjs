import * as THREE from 'three';
const vertexShader = `
varying vec3 environmentDirection;
void main() {
 environmentDirection = position;
 gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
function sourceMaterial(source) {
    const uniforms = { source: { value: source } };
    const defines = {};
    let declarations = 'uniform sampler2D source;';
    let sample;
    if (source.mapping === THREE.CubeUVReflectionMapping) {
        const image = source.image;
        defines.ENVMAP_TYPE_CUBE_UV = '';
        defines.CUBEUV_TEXEL_WIDTH = 1 / image.width;
        defines.CUBEUV_TEXEL_HEIGHT = 1 / image.height;
        defines.CUBEUV_MAX_MIP = `${Math.log2(image.height / 4)}.0`;
        declarations += '\n#include <cube_uv_reflection_fragment>';
        // 只取宿主 PMREM 的原始最清晰层，不能再对已模糊的粗糙度层重复过滤。
        sample = 'textureCubeUV(source, direction, 0.0).rgb';
    }
    else if (source instanceof THREE.CubeTexture) {
        declarations = 'uniform samplerCube source;';
        sample = `textureCube(source, direction * vec3(${source.isRenderTargetTexture ? '1.0' : '-1.0'}, 1.0, 1.0)).rgb`;
    }
    else if (source.mapping === THREE.EquirectangularReflectionMapping) {
        sample = 'texture2D(source, equirectUv(direction)).rgb';
    }
    else {
        throw Error('Unsupported material environment mapping: ' + source.mapping);
    }
    return new THREE.ShaderMaterial({
        name: 'WXUP material environment source', uniforms, defines, vertexShader,
        fragmentShader: `varying vec3 environmentDirection;
      #include <common>
      ${declarations}
      void main() { vec3 direction = normalize(environmentDirection); gl_FragColor = vec4(${sample}, 1.0); }`,
        side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
    });
}
/** 仅处理环境自身的线性辐射值；强度、旋转和曝光仍由宿主渲染器应用。 */
function filterEnvironment(renderer, source, recipe) {
    const SIZE = recipe.size, MAX_MIP = Math.log2(SIZE);
    const originalTarget = renderer.getRenderTarget();
    const originalFace = renderer.getActiveCubeFace();
    const originalMip = renderer.getActiveMipmapLevel();
    const originalXr = renderer.xr.enabled;
    const originalAutoClear = renderer.autoClear;
    const originalShadowUpdate = renderer.shadowMap.autoUpdate;
    const input = sourceMaterial(source);
    let sourceTarget;
    let result;
    let geometry;
    let filter;
    try {
        sourceTarget = new THREE.WebGLCubeRenderTarget(SIZE, {
            type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false,
        });
        result = new THREE.WebGLCubeRenderTarget(SIZE, {
            type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: false, depthBuffer: false,
        });
        // 显式分配所有 mip，各层过滤由 GLB 提供的着色器和参数定义。
        result.texture.mipmaps = Array.from({ length: MAX_MIP + 1 }, (_, level) => ({ width: SIZE >> level, height: SIZE >> level, data: new Uint8Array(0) }));
        result.texture.name = 'WXUP material filtered environment';
        geometry = new THREE.BoxGeometry(5, 5, 5);
        filter = new THREE.ShaderMaterial({
            name: 'WXUP material environment filter', vertexShader, fragmentShader: recipe.fragment,
            uniforms: { sourceCube: { value: sourceTarget.texture }, roughness: { value: 0 } },
            side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
        });
        const box = new THREE.Mesh(geometry, input);
        const scene = new THREE.Scene();
        scene.add(box);
        renderer.xr.enabled = false;
        renderer.autoClear = true;
        renderer.shadowMap.autoUpdate = false;
        new THREE.CubeCamera(1, 10, sourceTarget).update(renderer, scene);
        box.material = filter;
        const camera = new THREE.CubeCamera(1, 10, result);
        for (let level = 0; level <= MAX_MIP; level++) {
            filter.uniforms.roughness.value = recipe.roughnessByMip[level];
            const size = SIZE >> level;
            result.viewport.set(0, 0, size, size);
            result.scissor.set(0, 0, size, size);
            camera.activeMipmapLevel = level;
            camera.update(renderer, scene);
        }
        return result;
    }
    catch (error) {
        result?.dispose();
        throw error;
    }
    finally {
        renderer.setRenderTarget(originalTarget, originalFace, originalMip);
        renderer.xr.enabled = originalXr;
        renderer.autoClear = originalAutoClear;
        renderer.shadowMap.autoUpdate = originalShadowUpdate;
        geometry?.dispose();
        input.dispose();
        filter?.dispose();
        sourceTarget?.dispose();
    }
}
const caches = new WeakMap();
function rendererCache(renderer) {
    let cache = caches.get(renderer);
    if (!cache) {
        const entries = new Map();
        cache = { entries, bindings: new Set(), restored: () => { for (const entry of [...entries.values()])
                entry.invalidate(); } };
        renderer.domElement.addEventListener('webglcontextrestored', cache.restored);
        caches.set(renderer, cache);
    }
    return cache;
}
/** 同一渲染器的多个角色共享结果；移除角色、切换环境和恢复上下文时释放旧缓存。 */
export function createMaterialEnvironmentBinding(recipe) {
    const filterKey = JSON.stringify(recipe);
    const bindings = new Map();
    function release(renderer) {
        const entry = bindings.get(renderer);
        if (!entry)
            return;
        bindings.delete(renderer);
        if (--entry.refs === 0)
            entry.invalidate();
        const cache = caches.get(renderer);
        cache?.bindings.delete(release);
        if (cache && cache.bindings.size === 0) {
            renderer.domElement.removeEventListener('webglcontextrestored', cache.restored);
            caches.delete(renderer);
        }
    }
    return {
        get(renderer, source) {
            let entry = bindings.get(renderer);
            if (entry?.valid && entry.source === source && entry.version === source.version && entry.pmremVersion === source.pmremVersion)
                return entry.target.texture;
            release(renderer);
            if (!source)
                return null;
            const key = source.uuid + filterKey;
            entry = caches.get(renderer)?.entries.get(key);
            if (entry && (entry.version !== source.version || entry.pmremVersion !== source.pmremVersion)) {
                entry.invalidate();
                entry = undefined;
            }
            if (!entry) {
                const target = filterEnvironment(renderer, source, recipe);
                // 过滤成功后再注册上下文事件，失败时无需保留空缓存。
                const cache = rendererCache(renderer);
                const next = {
                    source, target, version: source.version, pmremVersion: source.pmremVersion, refs: 0, valid: true,
                    invalidate: () => {
                        if (!next.valid)
                            return;
                        next.valid = false;
                        target.dispose();
                        source.removeEventListener('dispose', next.invalidate);
                        if (cache.entries.get(key) === next)
                            cache.entries.delete(key);
                    },
                };
                entry = next;
                source.addEventListener('dispose', entry.invalidate);
                cache.entries.set(key, entry);
            }
            entry.refs++;
            bindings.set(renderer, entry);
            rendererCache(renderer).bindings.add(release);
            return entry.target.texture;
        },
        dispose() { for (const renderer of [...bindings.keys()])
            release(renderer); },
    };
}
/** 临时渲染器销毁前解除其材质过滤缓存，不影响其他画布。 */
export function disposeMaterialEnvironmentRenderer(renderer) {
    const cache = caches.get(renderer);
    if (cache)
        for (const release of [...cache.bindings])
            release(renderer);
}
