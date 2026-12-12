/**
 * 序幕八个场景的图片与文案。
 *
 * 只从 `configs/assets.json` 取图，不在组件里写死路径：
 * 换图 / 放到资源库 / 面板里覆盖都只动配置。
 * 解析走 resolveAssetUrl，`./` 开头的本地打包资源保持相对路径，`Game/` 开头的库资源补 CDN 前缀。
 */
import assets from '../../configs/assets.json';
import runtime from '../../game-runtime.json';
import { resolveAssetUrl } from '../../runtime/lightgame/1.1.0/tools/assets.mjs';

/** 顺序即放映顺序：第一幕到第八幕。 */
export const COMIC_PANEL_KEYS = [
  'comic_panel_1', 'comic_panel_2', 'comic_panel_3', 'comic_panel_4',
  'comic_panel_5', 'comic_panel_6', 'comic_panel_7', 'comic_panel_8',
] as const;

export interface ComicScene {
  key: typeof COMIC_PANEL_KEYS[number];
  src: string;
  chapter: string;
  caption: string;
}

function panelUrl(key: string): string {
  const path = (assets as Record<string, string>)[key];
  if (!path) return '';
  try {
    return resolveAssetUrl(path, { cdnBaseUrl: runtime.cdnBase });
  } catch {
    return '';
  }
}

/**
 * 八幕只显示「第几幕 + 一句描述」，不再有单独的场景标题：
 * 标题那一行会挤掉正文的阅读空间，也会和画面重复讲同一件事。
 *
 * 文案照用户给的原文，不改写；省略号也按原样保留。
 */
const SCENE_META: Array<Omit<ComicScene, 'src'>> = [
  {
    key: 'comic_panel_1',
    chapter: '第一幕',
    caption: '你是一名退役的士兵，这天你正在深圳的一家有名的茶楼惬意的喝茶',
  },
  {
    key: 'comic_panel_2',
    chapter: '第二幕',
    caption: '突然，你看到电视上播出了突发新闻，发生什么了？',
  },
  {
    key: 'comic_panel_3',
    chapter: '第三幕',
    caption: '这时候，你看到远处的人群发生了骚乱。',
  },
  {
    key: 'comic_panel_4',
    chapter: '第四幕',
    caption: '你凑进一看，发现了令人惊恐的一幕！你瞬间联想到了电视上报道的内容。',
  },
  {
    key: 'comic_panel_5',
    chapter: '第五幕',
    caption: '看来事态有点失去控制了......百姓需要你的庇护！你毅然冲回你的家里，拿出尘封多年的箱子。',
  },
  {
    key: 'comic_panel_6',
    chapter: '第六幕',
    caption: '积灰的箱子里，武器依然崭新如初，你仿佛回忆起了从前......',
  },
  {
    key: 'comic_panel_7',
    chapter: '第七幕',
    caption: '你不停的向幸存者们招手，现在是你站出来的时候了。',
  },
  {
    key: 'comic_panel_8',
    chapter: '第八幕',
    caption: '幸存者撤离需要时间，而你，是他们与丧尸之间的最后一道壁垒。',
  },
];

export const COMIC_SCENES: ComicScene[] = SCENE_META.map(scene => ({
  ...scene,
  src: panelUrl(scene.key),
}));

/** 兼容旧调用：只取按顺序排列的图片地址。 */
export const COMIC_PANELS: string[] = COMIC_SCENES.map(scene => scene.src);

let prefetched = false;
/**
 * 进主菜单时就把八幕拉进浏览器缓存。
 *
 * 序幕是全屏放映：如果等玩家点「开始游戏」才开始下载，每幕的图
 * 会先给出一段空黑画面（手机上尤其明显，看起来就像“图没显示出来”）。
 * 主菜单到点开始之间通常有好几秒，足够把图预热完；已经看过序幕的玩家不会触发。
 */
export function prefetchComicPanels() {
  if (prefetched || typeof Image === 'undefined') return;
  prefetched = true;
  for (const scene of COMIC_SCENES) {
    if (!scene.src) continue;
    const image = new Image();
    image.decoding = 'async';
    image.src = scene.src;
  }
}
