/**
 * 首次进入游戏的序幕。
 *
 * 前七幕自动放映：每一幕停够 3.5 秒就自动翻到下一幕，玩家不需要操作；
 * 最后一幕不自动跳，停够同样的时间后出现「进入哨站」按钮，由玩家点进选枪界面。
 *
 * 画面层只有一张图：同一时间不叠上一幕、不铺模糊底图，也不加混合模式颗粒层。
 * 大图 + 多层 transform/filter/mix-blend-mode 在部分 WebView 上会出现分块黑区，
 * 单层渲染是比“更炫的转场”更重要的稳定性条件。
 *
 * 八幕都是单层大图；图片未接入或加载失败时用占位卡兜底。
 */
import { useEffect, useRef, useState } from 'react';
import { markPrologueDone } from './prologue';
import { COMIC_SCENES, type ComicScene } from './comicPanels';
import { AUTO_ADVANCE_MS, PROLOGUE_OUT_MS, SCENE_FADE_MS } from './comicTimeline';
import './comic.css';

export function ComicPrologue({ onEnter, onExit, startScene = 0 }: {
  onEnter: () => void;
  onExit: () => void;
  /** 直接从第几幕开始（0 起）：只有验收钩子会传，正式流程总是从第一幕放起。 */
  startScene?: number;
}) {
  const [sceneIndex, setSceneIndex] = useState(() => Math.min(Math.max(0, startScene), COMIC_SCENES.length - 1));
  /** 每幕的图片是否已经完成预载与解码。 */
  const [painted, setPainted] = useState<boolean[]>(() => COMIC_SCENES.map(scene => !scene.src));
  /**
   * 这一帧真正可以显示：只由「渲染用的 <img> 解码完成」置位。
   *
   * 预载器的 Image 解码完不代表页面上这个 <img> 也解码完了，两者是两个元素；
   * 直接拿预载状态去加 is-loaded，偶发会先画出半张图（只出顶部一条）。
   */
  const [shown, setShown] = useState<boolean[]>(() => COMIC_SCENES.map(scene => !scene.src));
  /** 哪一幕的收尾按钮已经到时间：存幕号而不是布尔，切幕当帧就不会残留上一幕的按钮。 */
  const [doneFor, setDoneFor] = useState(-1);
  const [leaving, setLeaving] = useState(false);
  /** 翻幕过渡中：整层压到全黑，在全黑那一瞬换图再亮回来。 */
  const [fading, setFading] = useState(false);
  /** 加载失败的幕：换成占位卡，仍然算“可画”，不阻塞翻页。 */
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const timers = useRef<number[]>([]);
  const committed = useRef(false);
  const enterTarget = useRef(onEnter);
  enterTarget.current = onEnter;
  const exitTarget = useRef(onExit);
  exitTarget.current = onExit;

  const markPainted = (index: number) => setPainted(previous => {
    if (previous[index]) return previous;
    const next = [...previous];
    next[index] = true;
    return next;
  });

  const markShown = (index: number) => setShown(previous => {
    if (previous[index]) return previous;
    const next = [...previous];
    next[index] = true;
    return next;
  });

  useEffect(() => {
    // 八幕不是同时挂载的，必须由独立预载器把图都载入并解码；
    // 否则翻到下一幕时 <img> 才刚开始解码，WebView 会先画出黑块。
    let cancelled = false;
    const preload = COMIC_SCENES.map((scene, index) => {
      if (!scene.src) return null;
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        void image.decode().catch(() => undefined).finally(() => {
          if (!cancelled) markPainted(index);
        });
      };
      image.onerror = () => {
        if (cancelled) return;
        setBroken(previous => ({ ...previous, [index]: true }));
        markPainted(index);
      };
      image.src = scene.src;
      return image;
    });
    return () => {
      cancelled = true;
      for (const image of preload) {
        if (!image) continue;
        image.onload = null;
        image.onerror = null;
      }
    };
  }, []);

  const active = COMIC_SCENES[sceneIndex];
  /** 当前这一幕的图是否已经解码完成：字幕与自动翻页都跟着它就位，不抢跑。 */
  const sceneReady = painted[sceneIndex];
  /** 第一幕的图没到位之前整层保持纯黑：先出画面，再出字幕。 */
  const firstReady = painted[0];
  const lastScene = sceneIndex + 1 >= COMIC_SCENES.length;
  const buttonDue = lastScene && doneFor === sceneIndex;

  useEffect(() => {
    // 这一幕的图就绪之后才开始计时：图还没出来就切幕，等于把这一幅跳过去。
    if (!sceneReady) return;
    const id = window.setTimeout(() => {
      // 最后一幕不自动跳，改成把收尾按钮放出来。
      if (lastScene) { setDoneFor(sceneIndex); return; }
      // 先压到全黑，等 CSS 过渡走完再换图：换的是整幕（图 + 字幕），两者永远同帧。
      setFading(true);
      timers.current.push(window.setTimeout(() => {
        setSceneIndex(sceneIndex + 1);
        setFading(false);
      }, SCENE_FADE_MS));
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(id);
  }, [sceneIndex, sceneReady, lastScene]);

  useEffect(() => () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);

  const enter = () => {
    if (committed.current) return;
    committed.current = true;
    markPrologueDone();
    setLeaving(true);
    timers.current.push(window.setTimeout(() => {
      enterTarget.current();
      exitTarget.current();
    }, PROLOGUE_OUT_MS));
  };

  /**
   * 右上角跳过：任何一幕（含首幕还在解码的黑屏等待）都能直接进选枪。
   * 复用「进入哨站」的同一条提交路径，所以标记完成、淡出、切界面只有一个入口。
   */
  const skipButton = <button type="button" className="comic-skip" onClick={enter}
    data-testid="comic-skip" aria-label="跳过序幕，直接进入选枪">跳过</button>;

  const renderScene = (scene: ComicScene, index: number) => (
    <figure key={scene.key} className={`comic-scene ${scene.src && !broken[index] ? 'has-image' : ''}`} data-scene={index + 1}>
      <div className="comic-scene-fallback" aria-hidden="true">
        <span>{scene.chapter}</span>
        <b>{scene.src && !broken[index] ? '' : '画面待接入'}</b>
      </div>
      {scene.src && !broken[index] && <img
        src={scene.src}
        alt=""
        draggable={false}
        decoding="async"
        className={shown[index] ? 'is-loaded' : ''}
        onLoad={event => {
          // 解码完成再显示：纹理还没上传完就先加 is-loaded，
          // 部分 WebView 会先画出半张图（典型的「只有顶部一条」）。
          const image = event.currentTarget;
          void image.decode().catch(() => undefined).finally(() => markShown(index));
        }}
        onError={() => {
          setBroken(previous => ({ ...previous, [index]: true }));
          markPainted(index);
        }}
      />}
      <div className="comic-scene-shade" aria-hidden="true" />
    </figure>
  );

  // 第一幕还在下载/解码：整层只给纯黑，幕内容不挂载。
  // 若先把字幕挂上去，字幕会出现在黑底上，等图出现时已经静止，就成了「字幕抢在画面前面」。
  if (!firstReady) {
    return <div className="comic-prologue is-waiting"
      role="dialog" aria-modal="true" aria-label="序幕" data-testid="comic-prologue">
      <div className="comic-topline"><span />{skipButton}</div>
    </div>;
  }

  return <div className={`comic-prologue ${leaving ? 'is-leaving' : ''} ${fading ? 'is-fading' : ''}`}
    role="dialog" aria-modal="true" aria-label="序幕" data-testid="comic-prologue">
    <div className="comic-stage">
      <div className="comic-viewport">
        {renderScene(active, sceneIndex)}
        <div className="comic-vignette" aria-hidden="true" />
        <div className="comic-topline">
          <span className="comic-brand">深圳 · 最后守望者<em>序幕</em></span>
          <span className="comic-counter">
            {String(sceneIndex + 1).padStart(2, '0')} <i>/</i> {String(COMIC_SCENES.length).padStart(2, '0')}
          </span>
          {skipButton}
        </div>
        <div className={`comic-caption ${sceneReady ? 'is-ready' : ''}`} key={active.key} aria-live="polite">
          <span className="comic-chapter">{active.chapter}</span>
          <p>{active.caption}</p>
        </div>
        <div className="comic-fade" aria-hidden="true" />
        <div className="comic-progress" aria-hidden="true">
          {COMIC_SCENES.map((scene, index) => <i key={scene.key}
            className={index < sceneIndex ? 'is-done' : index === sceneIndex ? 'is-current' : ''} />)}
        </div>
      </div>
      {/* 只有最后一幕有按钮：前七幕到点自动翻页，玩家不用点任何东西。 */}
      {buttonDue && <button type="button" className="comic-next" onClick={enter} data-testid="comic-next"
        aria-label="进入游戏">
        <b>{'>>'}</b><span>进入哨站</span>
      </button>}
    </div>
  </div>;
}
