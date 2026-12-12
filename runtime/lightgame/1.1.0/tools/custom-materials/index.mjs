import { attachCustomMaterials, forgetMainLight } from './runtime.mjs';
import { MATERIAL_EXTENSION, validateMaterialRecipe } from './contract.mjs';
import { disposeMaterialEnvironmentRenderer } from './environment.mjs';
import { disposeMaterialFrame } from './frame.mjs';
export { renderMaterialScene, disposeMaterialFrame } from './frame.mjs';
export function disposeMaterialRenderer(renderer) {
    forgetMainLight(renderer);
    disposeMaterialFrame(renderer);
    disposeMaterialEnvironmentRenderer(renderer);
}
/** 朝向属于模型坐标，即使材质回退到 PBR，也应使用导出的前向。 */
export function readModelYaw(gltf) {
    const json = gltf.parser.json;
    const metadata = json.asset?.extras?.wxup;
    if (!metadata || !json.materials?.some((m) => m.extensions?.[MATERIAL_EXTENSION] || m.extensions?.WXUP_materials_toon))
        return undefined;
    const front = metadata?.front;
    const up = metadata?.up;
    const tolerance = 1e-5;
    if (metadata.unit !== 'meter' || !Array.isArray(up) || up.length !== 3 || !up.every(Number.isFinite)
        || Math.hypot(up[0], up[1] - 1, up[2]) > tolerance
        || !Array.isArray(front) || front.length !== 3 || !front.every(Number.isFinite)
        || Math.abs(front[1]) > tolerance || Math.abs(Math.hypot(...front) - 1) > tolerance)
        return undefined;
    return Math.atan2(-front[0], front[2]);
}
/** 根据 GLB 声明的材质和坐标安装通用渲染绑定。 */
export async function bindModelMaterials(gltf, renderer) {
    const json = gltf.parser.json;
    const recipes = (json.materials ?? []).map((m) => m.extensions?.[MATERIAL_EXTENSION]).filter(Boolean);
    if (!recipes.length)
        throw Error('Missing WXUP material data');
    if ((json.materials ?? []).some((m) => m.extensions?.WXUP_materials_toon))
        throw Error('Mixed legacy/custom material protocols are not supported');
    recipes.forEach(validateMaterialRecipe);
    const metadata = json.asset?.extras?.wxup;
    if (metadata?.requiredRuntime !== 'wxup-material-1' || metadata?.materialVersion !== 1)
        throw Error('Unsupported WXUP material metadata');
    if (readModelYaw(gltf) === undefined)
        throw Error('Invalid WXUP model orientation or unit');
    const binding = await attachCustomMaterials(gltf, renderer.capabilities.getMaxAnisotropy());
    return {
        needsSceneCapture: recipes.some((recipe) => recipe.capabilities.includes('scene-color')),
        ...binding,
    };
}
