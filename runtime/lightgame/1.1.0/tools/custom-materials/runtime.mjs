import * as THREE from 'three';
import { MATERIAL_EXTENSION, validateMaterialRecipe } from './contract.mjs';
import { compileMaterialShader, prepareLightChunk } from './compiler.mjs';
import { createMaterialEnvironmentBinding } from './environment.mjs';
import { loadMaterialTexture } from './textures.mjs';
import { bindFrameInputs } from './frame.mjs';
/** 骨架内的命名和排列在绑定期间固定。换骨架或骨骼数组时重建索引，矩阵始终实时读取。 */
function createFrameLookup() {
    const indices = new WeakMap();
    return (mesh, name) => {
        const skeleton = mesh.skeleton;
        if (!skeleton || skeleton.bones.length !== skeleton.boneInverses.length)
            return undefined;
        const { bones } = skeleton;
        let cached = indices.get(skeleton);
        if (!cached || cached.bones !== bones || cached.count !== bones.length) {
            const names = new Map();
            bones.forEach((bone, index) => {
                if (bone)
                    names.set(bone.name, names.has(bone.name) ? 'ambiguous' : index);
            });
            cached = { bones, count: bones.length, names };
            indices.set(skeleton, cached);
        }
        const index = cached.names.get(name);
        if (typeof index !== 'number')
            return index;
        return bones[index]?.name === name && skeleton.boneInverses[index] instanceof THREE.Matrix4 ? index : undefined;
    };
}
/** 安装 GLB 描述的计算阶段；运行时不根据材质名称选择光照公式。 */
// 同一帧同一场景和相机共享光照采样，多个角色不会分别遍历整棵场景树。
const mainLights = new WeakMap();
export function forgetMainLight(renderer) { mainLights.delete(renderer); }
function sampleMainLight(renderer, scene, camera, frame) {
    let sample = mainLights.get(renderer);
    if (!sample) {
        sample = { direction: new THREE.Vector3(), target: new THREE.Vector3(), radiance: new THREE.Color() };
        mainLights.set(renderer, sample);
    }
    if (sample.scene === scene && sample.camera === camera && sample.frame === frame) return sample;
    sample.scene = scene;
    sample.camera = camera;
    sample.frame = frame;
    let mainLight;
    scene.traverseVisible(light => {
        if (!mainLight && light.isDirectionalLight && light.intensity > 0 && light.layers.test(camera.layers))
            mainLight = light;
    });
    if (mainLight) {
        mainLight.getWorldPosition(sample.direction);
        mainLight.target.getWorldPosition(sample.target);
        sample.direction.sub(sample.target).normalize();
        sample.radiance.copy(mainLight.color).multiplyScalar(mainLight.intensity);
    } else {
        sample.direction.set(0, 1, 0);
        sample.radiance.setRGB(0, 0, 0);
    }
    return sample;
}

// 每个副本独立更新骨骼、相机和参数；图片、浮点 LUT 及场景采样纹理沿用共享引用。
function cloneUniforms(uniforms) {
    const copy = {};
    for (const [name, { value }] of Object.entries(uniforms)) {
        let next = value;
        if (Array.isArray(value)) next = value.slice();
        else if (!value?.isTexture && value?.clone) next = value.clone();
        copy[name] = { value: next };
    }
    return copy;
}

export async function attachCustomMaterials(gltf, anisotropy = 1) {
    const lights = prepareLightChunk();
    const frameIndex = createFrameLookup();
    const ownedTextures = new Set();
    const materials = new Map();
    const instances = new Set();
    const clones = new Map();
    const shadowSlots = [];
    const restore = [];
    const textureCache = new Map();
    let disposed = false;
    const dispose = () => {
        if (disposed)
            return;
        disposed = true;
        for (const { mesh, material, cast, receive } of restore) {
            mesh.material = material;
            mesh.castShadow = cast;
            mesh.receiveShadow = receive;
        }
        for (const material of instances)
            material.dispose();
        for (const texture of ownedTextures)
            texture.dispose();
        restore.length = 0;
        shadowSlots.length = 0;
        materials.clear();
        ownedTextures.clear();
        textureCache.clear();
    };
    function prepareShadows() {
        if (!clones.size) return;
        // 在阴影通道之前，仅当原模型换上策略相同的 Custom 副本时恢复文件设置。
        // 不在每帧覆盖业务后来有意调整的阴影，也不修改普通材质所在的网格。
        for (const { mesh, previous, slotPolicies, policy } of shadowSlots) {
            const current = mesh.material;
            const count = Array.isArray(current) ? current.length : 1;
            let replaced = false;
            for (let i = 0; i < count; i++) {
                const material = Array.isArray(current) ? current[i] : current;
                if (previous[i] === material) continue;
                previous[i] = material;
                const clonePolicy = clones.get(material);
                if (clonePolicy && clonePolicy === slotPolicies[i]) replaced = true;
            }
            previous.length = count;
            if (replaced) {
                mesh.castShadow = policy.castShadow;
                mesh.receiveShadow = policy.receiveShadow;
            }
        }
    }
    async function convert(original) {
        if (materials.has(original))
            return materials.get(original);
        const index = gltf.parser.associations.get(original)?.materials;
        const recipe = index === undefined ? undefined : gltf.parser.json.materials[index].extensions?.[MATERIAL_EXTENSION];
        if (!recipe)
            return original;
        validateMaterialRecipe(recipe);
        const uniforms = {
            wxObjectFrame: { value: new THREE.Matrix4() }, wxFrameForward: { value: new THREE.Vector3().fromArray(recipe.frame?.forward ?? [0, 0, 1]) },
            wxFrameViewDir: { value: new THREE.Vector3(0, 0, 1) }, wxMainLightDirectionWorld: { value: new THREE.Vector3() },
            wxMainLightRadiance: { value: new THREE.Color() }, wxFilteredEnvironment: { value: null },
            wxSceneColor: { value: null }, wxSceneDepth: { value: null }, wxSceneSize: { value: new THREE.Vector2(1, 1) },
            wxCameraNearFar: { value: new THREE.Vector2(0.1, 1000) },
            wxOrthographic: { value: 0 },
            wxCameraWorld: { value: new THREE.Matrix4() }, wxInverseProjection: { value: new THREE.Matrix4() },
        };
        for (const binding of recipe.textures) {
            // 浮点查找表始终存储线性数据，只有图像纹理区分颜色空间。
            const key = JSON.stringify(binding.data ?? { texture: binding.texture, srgb: binding.srgb });
            let texture = textureCache.get(key);
            if (!texture) {
                if (binding.data) {
                    const bytes = await gltf.parser.getDependency('bufferView', binding.data.bufferView);
                    if (bytes.byteLength !== binding.data.width * binding.data.height * 16)
                        throw Error('Invalid material data texture byte length');
                    texture = new THREE.DataTexture(new Float32Array(bytes.slice(0)), binding.data.width, binding.data.height, THREE.RGBAFormat, THREE.FloatType);
                    texture.minFilter = texture.magFilter = THREE.LinearFilter;
                    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
                    texture.generateMipmaps = false;
                    texture.needsUpdate = true;
                }
                else {
                    const loaded = await loadMaterialTexture(gltf.parser, binding.texture);
                    // GLB 同一图像可在不同色彩空间使用，通用绑定各自持有纹理对象。
                    texture = loaded.owned ? loaded.texture : loaded.texture.clone();
                    if (texture.magFilter !== THREE.NearestFilter)
                        texture.magFilter = THREE.LinearFilter;
                    texture.colorSpace = binding.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
                    texture.anisotropy = anisotropy;
                    texture.needsUpdate = true;
                }
                ownedTextures.add(texture);
                textureCache.set(key, texture);
            }
            uniforms[binding.uniform] = { value: texture };
        }
        for (const [name, parameter] of Object.entries(recipe.parameters ?? {}))
            uniforms[name] = { value: parameter.value };
        const material = new THREE.MeshStandardMaterial();
        materials.set(original, material);
        material.name = original.name + ' / ' + recipe.label;
        material.side = recipe.render.side === 'double' ? THREE.DoubleSide : THREE.FrontSide;
        material.transparent = ['blend', 'refract'].includes(recipe.render.mode);
        material.depthWrite = recipe.render.depthWrite;
        material.blending = recipe.render.blend === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
        // 空间法线由 surface 阶段计算；占位贴图只用于启用宿主切线空间管线。
        let normalTexture = ownedTextures.values().next().value;
        if (!normalTexture) {
            normalTexture = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
            normalTexture.needsUpdate = true;
            ownedTextures.add(normalTexture);
        }
        material.normalMap = normalTexture;
        material.userData.wxupMaterial = { abi: recipe.abi, label: recipe.label, capabilities: recipe.capabilities, frame: recipe.frame, render: recipe.render };
        const programKey = JSON.stringify(recipe);
        function bindInstance(material, uniforms) {
            const filter = recipe.environmentFilter ? createMaterialEnvironmentBinding(recipe.environmentFilter) : null;
            const unbindFrame = recipe.capabilities.includes('scene-color') ? bindFrameInputs(material, uniforms) : null;
            material.customProgramCacheKey = () => programKey;
            material.onBeforeCompile = shader => { Object.assign(shader.uniforms, uniforms); compileMaterialShader(shader, recipe, lights); };
            const framePosition = new THREE.Vector3();
            const warned = new WeakSet();
            material.onBeforeRender = (renderer, scene, camera, _geometry, object) => {
                uniforms.wxCameraWorld.value.copy(camera.matrixWorld);
                uniforms.wxInverseProjection.value.copy(camera.projectionMatrixInverse);
                const renderFrame = renderer.info.render.frame;
                const main = sampleMainLight(renderer, scene, camera, renderFrame);
                uniforms.wxMainLightDirectionWorld.value.copy(main.direction);
                uniforms.wxMainLightRadiance.value.copy(main.radiance);
                if (filter)
                    uniforms.wxFilteredEnvironment.value = filter.get(renderer, material.envMap ?? scene.environment);
                const matrix = uniforms.wxObjectFrame.value;
                matrix.copy(object.matrixWorld);
                framePosition.setFromMatrixPosition(matrix);
                if (recipe.frame) {
                    const mesh = object instanceof THREE.SkinnedMesh ? object : null;
                    const index = mesh ? frameIndex(mesh, recipe.frame.bone) : undefined;
                    if (mesh && typeof index === 'number') {
                        const bone = mesh.skeleton.bones[index];
                        matrix.copy(bone.matrixWorld).multiply(mesh.skeleton.boneInverses[index]).multiply(mesh.bindMatrix);
                        bone.getWorldPosition(framePosition);
                    }
                    else if (!warned.has(object)) {
                        // 运行中换装或复用材质时，保留本次网格的坐标，避免沿用上个对象的头部朝向。
                        warned.add(object);
                        console.warn('[WXUP] 材质骨骼绑定失效，使用网格坐标', recipe.frame.bone, object.name);
                    }
                }
                const view = uniforms.wxFrameViewDir.value;
                if (camera.isOrthographicCamera)
                    view.set(0, 0, 1);
                else
                    view.setFromMatrixPosition(camera.matrixWorld).sub(framePosition).transformDirection(camera.matrixWorldInverse);
            };
            material.clone = function () {
                if (disposed) throw Error('无法克隆已卸载模型的定制材质');
                const copy = THREE.MeshStandardMaterial.prototype.clone.call(this);
                bindInstance(copy, cloneUniforms(uniforms));
                clones.set(copy, recipe.render);
                return copy;
            };
            instances.add(material);
            function onDispose() {
                unbindFrame?.();
                filter?.dispose();
                clones.delete(material);
                instances.delete(material);
                material.removeEventListener('dispose', onDispose);
            }
            material.addEventListener('dispose', onDispose);
        }
        bindInstance(material, uniforms);
        return material;
    }
    try {
        const meshes = [];
        gltf.scene.traverse(object => { if (object instanceof THREE.Mesh)
            meshes.push(object); });
        for (const mesh of meshes) {
            const original = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            const converted = [];
            for (const material of original)
                converted.push(await convert(material));
            if (converted.every((material, i) => material === original[i])) continue;
            restore.push({ mesh, material: mesh.material, cast: mesh.castShadow, receive: mesh.receiveShadow });
            for (const material of converted) {
                const frame = material.userData.wxupMaterial?.frame;
                if (!frame)
                    continue;
                const index = mesh instanceof THREE.SkinnedMesh ? frameIndex(mesh, frame.bone) : undefined;
                if (typeof index !== 'number') {
                    const reason = index === 'ambiguous' ? 'Ambiguous material frame bone' : 'Missing material frame bone or invalid inverse bind matrices';
                    throw Error(`${reason}: ${frame.bone} (mesh=${mesh.name}, material=${material.name})`);
                }
            }
            mesh.material = Array.isArray(mesh.material) ? converted : converted[0];
            const policy = converted.find(m => m.userData.wxupMaterial)?.userData.wxupMaterial.render;
            if (policy) {
                // 同一网格共享阴影开关，普通分区保留网格原值；冲突的分区必须拆成独立网格。
                if (converted.some(m => {
                    const other = m.userData.wxupMaterial?.render ?? mesh;
                    return other.castShadow !== policy.castShadow || other.receiveShadow !== policy.receiveShadow;
                })) {
                    throw Error('Mixed material shadow policies require separate primitives: ' + mesh.name);
                }
                mesh.castShadow = policy.castShadow;
                mesh.receiveShadow = policy.receiveShadow;
                const slotPolicies = converted.map(material => material.userData.wxupMaterial?.render);
                shadowSlots.push({ mesh, previous: converted.slice(), slotPolicies, policy });
            }
        }
        return { dispose, prepareShadows };
    }
    catch (error) {
        dispose();
        throw error;
    }
}
