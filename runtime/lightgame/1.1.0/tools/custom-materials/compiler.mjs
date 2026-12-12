import * as THREE from 'three';
// 文件只依赖 Wx* 类型和 wx* 输入；Three 的私有字段集中在本桥接层。
const inputs = `
varying vec2 wxUV;
uniform mat4 wxObjectFrame;
uniform vec3 wxFrameForward;
uniform vec3 wxFrameViewDir;
uniform vec3 wxMainLightDirectionWorld;
uniform vec3 wxMainLightRadiance;
uniform samplerCube wxFilteredEnvironment;
uniform sampler2D wxSceneColor;
uniform sampler2D wxSceneDepth;
uniform vec2 wxSceneSize;
uniform vec2 wxCameraNearFar;
uniform float wxOrthographic;
uniform mat4 wxCameraWorld;
uniform mat4 wxInverseProjection;
struct WxSurface { vec3 baseColor; vec3 diffuseColor; vec3 f0; vec3 tangentNormal; vec3 emissive; float roughness; float metallic; float alpha; };
struct WxGeometry { vec3 normal; vec3 viewDir; vec3 position; };
struct WxLight { vec3 direction; vec3 color; vec3 radiance; float visibility; };
struct WxLighting { vec3 directDiffuse; vec3 directSpecular; vec3 indirectDiffuse; vec3 indirectSpecular; };
WxSurface wxSurface;
vec3 wxUnshadowedRadiance;
float wxShadowVisibility;
vec3 wxDirectionToWorld(vec3 direction) { return inverseTransformDirection(direction,viewMatrix); }
vec3 wxDirectionToView(vec3 direction) { return normalize(mat3(viewMatrix)*direction); }
vec3 wxPositionToWorld(vec3 position) { return (wxCameraWorld*vec4(position,1.0)).xyz; }
vec3 wxReconstructViewPosition(vec2 uv,float depth) { vec4 p=wxInverseProjection*vec4(uv*2.0-1.0,depth*2.0-1.0,1.0);return p.xyz/p.w; }
vec2 wxScreenUV() { return gl_FragCoord.xy / wxSceneSize; }
vec4 wxSampleSceneColor(vec2 uv) { return texture2D(wxSceneColor,clamp(uv,vec2(0.0),vec2(1.0))); }
float wxSampleSceneDepth(vec2 uv) { return texture2D(wxSceneDepth,clamp(uv,vec2(0.0),vec2(1.0))).r; }
float wxLinearDepth(float depth) { return mix(wxCameraNearFar.x*wxCameraNearFar.y / (wxCameraNearFar.y-depth*(wxCameraNearFar.y-wxCameraNearFar.x)),mix(wxCameraNearFar.x,wxCameraNearFar.y,depth),wxOrthographic); }
vec3 wxSampleEnvironment(vec3 worldDirection,float roughness);
`;
function replace(source, marker, value) {
    if (!source.includes(marker))
        throw Error('Unsupported Three material bridge: ' + marker);
    return source.replace(marker, () => value);
}
/** r185 对点光、聚光和方向光各有一组注入点，在安装材质时检测宿主版本变化。 */
export function prepareLightChunk() {
    function inject(pattern, replacement) {
        if (begin.match(pattern)?.length !== 3)
            throw Error('Unsupported Three light chunk: ' + pattern.source);
        begin = begin.replace(pattern, replacement);
    }
    let begin = THREE.ShaderChunk.lights_fragment_begin;
    inject(/(get(?:Point|Spot|Directional)LightInfo\([^;]+;)/g, '$1\n wxUnshadowedRadiance=directLight.color;wxShadowVisibility=1.0;');
    inject(/directLight.color \*= ([^;]+);/g, 'wxUnshadowedRadiance=directLight.color;wxShadowVisibility=$1;directLight.color*=wxShadowVisibility;');
    inject(/(RE_Direct\( directLight,)/g, 'if(wxShadowVisibility==1.0)wxUnshadowedRadiance=directLight.color;\n$1');
    return begin;
}
export function compileMaterialShader(shader, recipe, lights = prepareLightChunk()) {
    const r = recipe.shader;
    const declarations = recipe.textures.map(t => `uniform sampler2D ${t.uniform};`).join('\n')
        + Object.entries(recipe.parameters ?? {}).map(([n, p]) => `uniform ${p.type} ${n};`).join('\n');
    const surface = `void wxEvaluateSurface(inout WxSurface s) {\n${r.surface}\n}`;
    const env = `
vec3 wxSampleEnvironment(vec3 worldDirection,float roughness) {
 #ifdef USE_ENVMAP
 #ifdef ENVMAP_TYPE_CUBE_UV
 ${recipe.environmentFilter
        ? `float mip;\n${r.environmentLod}\n return textureLod(wxFilteredEnvironment, envMapRotation*worldDirection,mip).rgb*envMapIntensity;`
        : 'return textureCubeUV(envMap,envMapRotation*worldDirection,roughness).rgb*envMapIntensity;'}
 #endif
 #endif
 return vec3(0.0);
}
vec3 getIBLIrradiance(const in vec3 normal) {
 #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
 return PI*textureCubeUV(envMap,envMapRotation*wxDirectionToWorld(normal),1.0).rgb*envMapIntensity;
 #else
 return vec3(0.0);
 #endif
}
vec3 getIBLRadiance(const in vec3 viewDir,const in vec3 normal,const in float roughness) {
 vec3 direction=reflect(-viewDir,normal);
 ${r.environmentDirection?.trim() || 'direction=normalize(mix(direction,normal,pow4(roughness)));'}
 return wxSampleEnvironment(wxDirectionToWorld(direction),roughness);
}`;
    // v1 仅定义点光、聚光和方向光的积分接口，因此禁用宿主的矩形面光源分支。
    const lighting = `
void wxDirect(WxGeometry g,WxLight l,WxSurface s,inout WxLighting o) {\n${r.direct}\n}
void wxIndirectDiffuse(WxGeometry g,vec3 irradiance,WxSurface s,inout WxLighting o) {\n${r.indirectDiffuse}\n}
void wxIndirectSpecular(WxGeometry g,vec3 radiance,vec3 irradiance,WxSurface s,inout WxLighting o) {\n${r.indirectSpecular}\n}
void WX_Direct(const in IncidentLight light,const in vec3 position,const in vec3 normal,const in vec3 viewDir,const in vec3 clearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight result) {
 WxLighting o=WxLighting(vec3(0.0),vec3(0.0),vec3(0.0),vec3(0.0));
 wxDirect(WxGeometry(normal,viewDir,position),WxLight(light.direction,light.color,wxUnshadowedRadiance,wxShadowVisibility),wxSurface,o);
 result.directDiffuse+=o.directDiffuse; result.directSpecular+=o.directSpecular;
}
void WX_IndirectDiffuse(const in vec3 irradiance,const in vec3 position,const in vec3 normal,const in vec3 viewDir,const in vec3 clearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight result) {
 WxLighting o=WxLighting(vec3(0.0),vec3(0.0),vec3(0.0),vec3(0.0));
 wxIndirectDiffuse(WxGeometry(normal,viewDir,position),irradiance,wxSurface,o);
 result.indirectDiffuse+=o.indirectDiffuse;
}
void WX_IndirectSpecular(const in vec3 radiance,const in vec3 irradiance,const in vec3 clearcoatRadiance,const in vec3 position,const in vec3 normal,const in vec3 viewDir,const in vec3 clearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight result) {
 WxLighting o=WxLighting(vec3(0.0),vec3(0.0),vec3(0.0),vec3(0.0));
 wxIndirectSpecular(WxGeometry(normal,viewDir,position),radiance,irradiance,wxSurface,o);
 result.indirectDiffuse+=o.indirectDiffuse; result.indirectSpecular+=o.indirectSpecular;
}
#undef RE_Direct
#define RE_Direct WX_Direct
#undef RE_IndirectDiffuse
#define RE_IndirectDiffuse WX_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_IndirectSpecular WX_IndirectSpecular
#undef RE_Direct_RectArea
`;
    let begin = lights;
    begin = replace(begin, '#if defined( RE_IndirectDiffuse )', `
vec3 wxOriginalNormal=geometryNormal,wxOriginalView=geometryViewDir;
WxGeometry wxIndirectGeometry=WxGeometry(geometryNormal,geometryViewDir,geometryPosition);
${r.indirectFrame ?? ''}
geometryNormal=wxIndirectGeometry.normal;geometryViewDir=wxIndirectGeometry.viewDir;
#if defined( RE_IndirectDiffuse )`);
    shader.vertexShader = 'varying vec2 wxUV;\n' + replace(shader.vertexShader, '#include <uv_vertex>', '#include <uv_vertex>\nwxUV=uv;');
    let fragment = shader.fragmentShader;
    fragment = replace(fragment, '#include <common>', '#include <common>\n' + inputs + declarations + '\n' + r.declarations + '\n' + surface);
    fragment = replace(fragment, '#include <envmap_physical_pars_fragment>', env);
    fragment = replace(fragment, '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + lighting);
    fragment = replace(fragment, '#include <map_fragment>', `
wxSurface=WxSurface(vec3(1.0),vec3(1.0),vec3(0.04),vec3(0.0,0.0,1.0),vec3(0.0),0.5,0.0,1.0);
wxEvaluateSurface(wxSurface);
diffuseColor=vec4(wxSurface.baseColor,wxSurface.alpha);
${recipe.render.mode === 'mask' ? `if(diffuseColor.a<${recipe.render.alphaCutoff.toFixed(9)})discard;` : ''}`);
    fragment = replace(fragment, '#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(wxSurface.roughness,0.001,1.0);');
    fragment = replace(fragment, '#include <metalnessmap_fragment>', 'float metalnessFactor=clamp(wxSurface.metallic,0.0,1.0);');
    fragment = replace(fragment, '#include <normal_fragment_maps>', 'normal=normalize(tbn*wxSurface.tangentNormal);');
    fragment = replace(fragment, '#include <emissivemap_fragment>', 'totalEmissiveRadiance=wxSurface.emissive;');
    fragment = replace(fragment, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.roughness=roughnessFactor;material.diffuseContribution=wxSurface.diffuseColor;
material.specularColorBlended=wxSurface.f0;wxSurface.roughness=roughnessFactor;`);
    fragment = replace(fragment, '#include <lights_fragment_begin>', begin);
    fragment = replace(fragment, '#include <lights_fragment_end>', '#include <lights_fragment_end>\ngeometryNormal=wxOriginalNormal;geometryViewDir=wxOriginalView;');
    fragment = replace(fragment, '#include <opaque_fragment>', `
WxLighting wxResult=WxLighting(reflectedLight.directDiffuse,reflectedLight.directSpecular,reflectedLight.indirectDiffuse,reflectedLight.indirectSpecular);
WxGeometry wxGeometry=WxGeometry(geometryNormal,geometryViewDir,geometryPosition);
vec4 wxOutput=vec4(outgoingLight,diffuseColor.a);
${r.composite ?? ''}
outgoingLight=wxOutput.rgb;diffuseColor.a=wxOutput.a;
// 文件自发光由配方计算。再叠加玩法写入标准材质的 emissive，默认黑色。
outgoingLight += emissive;
#include <opaque_fragment>`);
    shader.fragmentShader = fragment;
}
