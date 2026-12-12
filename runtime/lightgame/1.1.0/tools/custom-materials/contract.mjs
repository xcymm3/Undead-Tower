import { ShaderLib } from 'three';
export const MATERIAL_EXTENSION = 'WXUP_materials_shader';
export const MATERIAL_ABI = 'wxup-lighting-v1';
const hostUniforms = new Set([
    ...Object.keys(ShaderLib.standard.uniforms), 'modelMatrix', 'modelViewMatrix', 'projectionMatrix',
    'viewMatrix', 'normalMatrix', 'cameraPosition', 'isOrthographic', 'bindMatrix', 'bindMatrixInverse',
    'boneTexture', 'morphTargetBaseInfluence', 'morphTargetInfluences', 'morphTargetsTexture',
    'morphTargetsTextureSize', 'morphTexture', 'batchingTexture', 'batchingIdTexture', 'batchingColorTexture',
    'clippingPlanes', 'toneMappingExposure', 'logDepthBufFC',
]);
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** 能力声明与绘制状态属于文件协议，未知版本必须在 GPU 分配前被拒绝。 */
export function validateMaterialRecipe(value) {
    const r = value;
    const fail = (detail) => { throw Error('Invalid WXUP material: ' + detail); };
    if (!r || r.version !== 1 || r.abi !== MATERIAL_ABI)
        fail('version/abi');
    if (!Array.isArray(r.capabilities) || r.capabilities.some(c => !['environment', 'scene-color', 'scene-depth'].includes(c)))
        fail('capabilities');
    if (!r.render || !['opaque', 'mask', 'blend', 'refract'].includes(r.render.mode)
        || !['front', 'double'].includes(r.render.side) || typeof r.render.depthWrite !== 'boolean'
        || typeof r.render.castShadow !== 'boolean' || typeof r.render.receiveShadow !== 'boolean'
        || !Number.isFinite(r.render.alphaCutoff) || r.render.alphaCutoff < 0 || r.render.alphaCutoff > 1)
        fail('render state');
    if (r.render.blend && !['alpha', 'additive'].includes(r.render.blend))
        fail('blend');
    if (r.render.mode !== 'opaque' && r.render.castShadow)
        fail('non-opaque shadow caster requires an alpha shadow contract');
    if (r.render.mode === 'refract' && !r.capabilities.includes('scene-color'))
        fail('refraction requires scene-color');
    if (r.capabilities.includes('scene-depth') && !r.capabilities.includes('scene-color'))
        fail('depth requires scene-color capture');
    if (!r.shader || ['declarations', 'surface', 'direct', 'indirectDiffuse', 'indirectSpecular'].some(k => typeof r.shader[k] !== 'string'))
        fail('shader stages');
    for (const key of ['indirectFrame', 'environmentDirection', 'environmentLod', 'composite']) {
        if (r.shader[key] !== undefined && typeof r.shader[key] !== 'string')
            fail('shader stage ' + key);
    }
    // 允许语句块和预处理指令，具体语法由 GLSL 编译器校验。
    const direction = r.shader.environmentDirection?.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').trim();
    if (direction && !/[;}]$|(?:^|\n)\s*#[^\n]*$/.test(direction))
        fail('environmentDirection statement');
    const names = new Set();
    const addName = (name) => {
        if (typeof name !== 'string' || !identifier.test(name) || name.startsWith('wx') || name.startsWith('gl_')
            || name in Object.prototype || hostUniforms.has(name) || names.has(name))
            fail('binding name');
        names.add(name);
    };
    if (!Array.isArray(r.textures))
        fail('textures');
    for (const t of r.textures) {
        if (!record(t) || (t.data !== undefined && !record(t.data)))
            fail('texture binding');
        addName(t.uniform);
        if ((t.texture !== undefined) === (t.data !== undefined))
            fail('texture binding');
        if (t.texture !== undefined && (!Number.isInteger(t.texture) || t.texture < 0 || typeof t.srgb !== 'boolean'))
            fail('texture index/color space');
        if (t.data && (![t.data.bufferView, t.data.width, t.data.height].every(Number.isInteger)
            || t.data.bufferView < 0 || t.data.width < 1 || t.data.height < 1 || t.data.width * t.data.height > 16777216))
            fail('data texture');
    }
    if (r.parameters !== undefined && !record(r.parameters))
        fail('parameters');
    for (const [name, p] of Object.entries(r.parameters ?? {})) {
        addName(name);
        if (!record(p))
            fail('parameter ' + name);
        const size = ({ float: 1, vec2: 2, vec3: 3, vec4: 4 })[p.type];
        const values = Array.isArray(p.value) ? p.value : [p.value];
        if (!size || values.length !== size || !values.every(Number.isFinite))
            fail('parameter');
    }
    if (r.frame !== undefined && (!record(r.frame) || typeof r.frame.bone !== 'string' || !r.frame.bone.trim()
        || !Array.isArray(r.frame.forward) || r.frame.forward.length !== 3 || !r.frame.forward.every(Number.isFinite)
        || Math.abs(Math.hypot(...r.frame.forward) - 1) > 1e-5))
        fail('frame');
    const f = r.environmentFilter;
    if (f !== undefined && (!record(f) || !Array.isArray(f.roughnessByMip)
        || !r.capabilities.includes('environment') || ![64, 128, 256, 512].includes(f.size)
        || f.roughnessByMip.length !== Math.log2(f.size) + 1 || !f.roughnessByMip.every(v => Number.isFinite(v) && v >= 0)
        || typeof f.fragment !== 'string' || !f.fragment.trim() || !r.shader.environmentLod?.trim()))
        fail('environment filter');
}
