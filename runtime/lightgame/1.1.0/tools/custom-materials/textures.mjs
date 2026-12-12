import * as THREE from 'three';
const filters = {
    9728: THREE.NearestFilter, 9729: THREE.LinearFilter,
    9984: THREE.NearestMipmapNearestFilter, 9985: THREE.LinearMipmapNearestFilter,
    9986: THREE.NearestMipmapLinearFilter, 9987: THREE.LinearMipmapLinearFilter,
};
const wraps = {
    33071: THREE.ClampToEdgeWrapping, 33648: THREE.MirroredRepeatWrapping, 10497: THREE.RepeatWrapping,
};
/** 内嵌 PNG 直接解码，防止透明通道预乘。外置图复用解析器的加载配置和依赖缓存。 */
export async function loadMaterialTexture(parser, index) {
    const definition = parser.json.textures?.[index];
    const image = parser.json.images?.[definition?.source];
    let texture;
    if (image?.bufferView !== undefined && image.mimeType === 'image/png') {
        const bytes = await parser.getDependency('bufferView', image.bufferView);
        const bitmap = await createImageBitmap(new Blob([bytes], { type: image.mimeType }), {
            imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
        });
        texture = new THREE.Texture(bitmap);
        texture.addEventListener('dispose', () => bitmap.close());
        texture.needsUpdate = true;
    }
    else {
        // 定制材质可能在模型加载结束后才请求贴图。KTX2 缺失时解析器可能返回 null。
        const loaded = await parser.getDependency('texture', index).catch(() => null);
        if (loaded)
            return { texture: loaded, owned: false };
        // 仅补取模型原先声明的相对 PNG，不推导分级路径，不改全局加载器。
        const uri = image?.uri;
        if (typeof uri !== 'string' || !uri.endsWith('.png') || !parser.options.manager.getHandler(uri)) {
            throw Error('Missing material texture ' + index);
        }
        const base = new URL(parser.options.path, document.baseURI);
        const url = new URL(uri, base);
        if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || url.search || url.hash) {
            throw Error('Invalid material texture path ' + index);
        }
        const response = await fetch(url);
        if (!response.ok)
            throw Error('Material PNG fallback failed: ' + response.status);
        const bitmap = await createImageBitmap(await response.blob(), {
            imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
        });
        texture = new THREE.Texture(bitmap);
        texture.addEventListener('dispose', () => bitmap.close());
        texture.needsUpdate = true;
    }
    const sampler = parser.json.samplers?.[definition.sampler] ?? {};
    texture.flipY = false;
    texture.magFilter = sampler.magFilter === 9728 ? THREE.NearestFilter : THREE.LinearFilter;
    texture.minFilter = filters[sampler.minFilter] ?? THREE.LinearMipmapLinearFilter;
    texture.wrapS = wraps[sampler.wrapS] ?? THREE.RepeatWrapping;
    texture.wrapT = wraps[sampler.wrapT] ?? THREE.RepeatWrapping;
    texture.name = image.name ?? image.uri ?? ('material-texture-' + index);
    return { texture, owned: true };
}
