import * as THREE from 'three';
const requests = new WeakMap();
const captures = new WeakMap();
export function bindFrameInputs(material, uniforms) {
    requests.set(material, uniforms);
    return () => requests.delete(material);
}
export function disposeMaterialFrame(renderer) {
    captures.get(renderer)?.dispose();
    captures.delete(renderer);
}
/** 按材质能力捕获一次不透明场景；没有屏幕采样需求时直接调用原渲染器。 */
export function renderMaterialScene(renderer, scene, camera) {
    const uniforms = new Set();
    const hidden = new Map();
    scene.traverseVisible(object => {
        if (!(object instanceof THREE.Mesh))
            return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
            const request = requests.get(material);
            if (request && material.visible)
                uniforms.add(request);
            if (request || material.transparent)
                hidden.set(material, material.visible);
        }
    });
    if (!uniforms.size) {
        disposeMaterialFrame(renderer);
        renderer.render(scene, camera);
        return;
    }
    const previousTarget = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const size = previousTarget ? new THREE.Vector2(previousTarget.width, previousTarget.height) : renderer.getDrawingBufferSize(new THREE.Vector2());
    let target = captures.get(renderer);
    if (!target) {
        target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: true,
            minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
        target.depthTexture = new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType);
        target.texture.name = 'WXUP shared scene color';
        captures.set(renderer, target);
    }
    target.setSize(size.x, size.y);
    const toneMapping = renderer.toneMapping, autoClear = renderer.autoClear, xr = renderer.xr.enabled;
    const clearColor = renderer.autoClearColor, clearDepth = renderer.autoClearDepth;
    const viewport = renderer.getViewport(new THREE.Vector4()), scissor = renderer.getScissor(new THREE.Vector4()), scissorTest = renderer.getScissorTest();
    try {
        for (const material of hidden.keys())
            material.visible = false;
        renderer.xr.enabled = false;
        renderer.toneMapping = THREE.NoToneMapping;
        // 捕获需要干净的颜色和深度，由渲染器按场景背景统一清除一次。
        renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = true;
        renderer.setRenderTarget(target);
        renderer.setScissorTest(false);
        renderer.render(scene, camera);
    }
    finally {
        for (const [material, visible] of hidden)
            material.visible = visible;
        renderer.setRenderTarget(previousTarget, face, mip);
        renderer.setViewport(viewport);
        renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest);
        renderer.toneMapping = toneMapping;
        renderer.autoClear = autoClear;
        renderer.xr.enabled = xr;
        renderer.autoClearColor = clearColor;
        renderer.autoClearDepth = clearDepth;
    }
    const view = camera;
    for (const u of uniforms) {
        u.wxSceneColor.value = target.texture;
        u.wxSceneDepth.value = target.depthTexture;
        u.wxSceneSize.value.copy(size);
        u.wxCameraNearFar.value.set(view.near, view.far);
        u.wxOrthographic.value = camera.isOrthographicCamera ? 1 : 0;
    }
    renderer.render(scene, camera);
}
