import type { ZombieKind } from './config';
import type { WeaponId } from './weapons';
import assets from '../../configs/assets.json';
import runtime from '../../game-runtime.json';
import { resolveAssetUrl } from '../../runtime/lightgame/1.1.0/tools/assets.mjs';
import { synthesizeDeath, synthesizeMusic } from './soundSynthesis';
import { METAL_VARIANTS, METAL_VOICES, metalRecipe, synthesizeMetal } from './metalSynthesis';

export const AUDIO_SETTINGS_KEY = 'undead-tower.audio.v1';
/**
 * 击败舞王的胜利音效时长：库内「胜利音效」截取前 3.2 秒（木琴 + 铜管 + 风铃的上行句），
 * 收波要等它播完才进三选一。
 */
export const BOSS_VICTORY_SECONDS = 3.2;
/** 音效真正结束的时刻；与收波时长一致，由 boss-dancer 测试守住。 */
export const BOSS_VICTORY_AUDIO_LENGTH = 3.2;
/** 合成兜底用的尾音参数（库内素材缺失时才走）。 */
const BOSS_VICTORY_TAIL_DELAY = .52;
const BOSS_VICTORY_TAIL_LENGTH = 1.9;
// 库内 BGM 有独立母带电平，内置合成循环更轻；两者都要在枪声下保持可闻。
const MUSIC_LEVEL = 0.13;
const DUCKED_MUSIC_LEVEL = 0.055;
/**
 * 库内曲目母带电平差得很远：菜单环境音实测 -48.8 dBFS，战斗曲要响三十多 dB。
 * 同一个音乐音量下，菜单曲就等于静音。所以每条曲解码后先按 RMS 归一到同一档再播。
 */
export const MUSIC_TARGET_RMS = 0.12;
/**
 * 归一倍数：先按 RMS 拉到目标响度（夹在 0.5–40 之间），再用峰值封顶到 0.85 避免削顶。
 * 例：菜单环境音 RMS -48.8 dB、峰值 0.029 → 约 ×31；战斗曲 RMS -18.4 dB、峰值 0.392 → ×1。
 */
export function musicTrimFor(rms: number, peak = 0, target = MUSIC_TARGET_RMS) {
  if (!(rms > 0)) return 1;
  const byRms = Math.min(40, Math.max(0.5, target / rms));
  return peak > 0 ? Math.min(byRms, Math.max(0.5, 0.85 / peak)) : byRms;
}
/** 资产键只在配置里出现；URL 由 resolveAssetUrl 按运行时 CDN 前缀展开。 */
const assetUrl = (key: string) => {
  const path = (assets as Record<string, string>)[key];
  return path ? resolveAssetUrl(path, { cdnBaseUrl: runtime.cdnBase }) : '';
};
const MUSIC_URL = assetUrl('bgm_battle');
/** Boss 战专用曲：只在舞王在场时播放，波次结束后切回战斗曲。 */
const BOSS_MUSIC_URL = assetUrl('bgm_boss');
/** 选枪界面与结束结算用同一首氛围 BGM，进战斗后切回战斗曲。 */
const MENU_MUSIC_URL = assetUrl('bgm_menu');
const SKILL_URL = assetUrl('sfx_skill');
const HIT_URL = assetUrl('sfx_hit');
const CRIT_URL = assetUrl('sfx_crit');
/** 手枪范围爆炸：库内低频轰鸣，取前段瞬态，不打断枪声与 BGM。 */
const EXPLOSION_URL = assetUrl('sfx_explosion');
/** 步枪落雷：库内雷电魔法的劈落瞬态，替换原来的锯齿波合成音。 */
const THUNDER_URL = assetUrl('sfx_thunder');
/** 舞王胜利：库内「胜利音效」，取前段完整上行句。 */
const BOSS_VICTORY_URL = assetUrl('sfx_boss_victory');
/** 敌方狙击手：库内军事枪声与枪械上膛，独立于玩家自己的枪，站位远所以压低音高。 */
const ENEMY_SNIPER_FIRE_URL = assetUrl('sfx_sniper_enemy_fire');
const ENEMY_SNIPER_COCK_URL = assetUrl('sfx_sniper_enemy_cock');
/** 库内枪械零件声：截成一声短促的「咔」，给无尽领域与冷静瞄准用。 */
const CLICK_URL = assetUrl('sfx_click');
/** 成就解锁：库内唯一的正向短句（铜管 + 钟琴），只在真的解锁新成就时响。 */
const ACHIEVEMENT_URL = assetUrl('sfx_achievement');
/** 库内四段死亡人声：交替播放，同一个僵尸模型也不会每次死得一模一样。 */
const DEATH_URLS = ['sfx_zombie_death', 'sfx_zombie_death_2', 'sfx_zombie_death_3', 'sfx_zombie_death_4'].map(key => assetUrl(key)).filter(Boolean);
/** 每把枪一段独立枪声素材：步枪中频连发、冲锋枪轻快、手枪清脆、左轮厚重、狙击巨大。 */
const GUNSHOT_URLS: Record<WeaponId, string> = {
  rifle: assetUrl('sfx_gunshot_rifle'),
  p90: assetUrl('sfx_gunshot_p90'),
  pistol: assetUrl('sfx_gunshot_pistol'),
  revolver: assetUrl('sfx_gunshot_revolver'),
  sniper: assetUrl('sfx_gunshot_sniper'),
};
/** 每把枪的截取长度、音量与低频补强，按口径和射速分档。 */
const SHOT_PROFILES: Record<WeaponId, { gain: number; length: number; rate: number; toneFrom: number; toneTo: number; toneTime: number; toneGain: number }> = {
  rifle: { gain: .42, length: .19, rate: 1, toneFrom: 138, toneTo: 42, toneTime: .13, toneGain: .07 },
  p90: { gain: .33, length: .12, rate: 1.07, toneFrom: 186, toneTo: 68, toneTime: .08, toneGain: .045 },
  pistol: { gain: .4, length: .17, rate: 1.04, toneFrom: 205, toneTo: 72, toneTime: .1, toneGain: .055 },
  revolver: { gain: .6, length: .42, rate: .97, toneFrom: 108, toneTo: 36, toneTime: .2, toneGain: .1 },
  sniper: { gain: .7, length: .62, rate: .94, toneFrom: 92, toneTo: 30, toneTime: .26, toneGain: .11 },
};
const RELOAD_URL = assetUrl('sfx_reload');
/** 左轮换弹是转轮装填，和步枪换弹匣不是一回事。 */
const RELOAD_REVOLVER_URL = assetUrl('sfx_reload_revolver');
/** 五把枪的技能音头，音高与音色都不同，叠在库内技能音效上。 */
const SKILL_VOICES: Record<WeaponId, [number, number, OscillatorType]> = {
  rifle: [220, 420, 'square'],
  p90: [520, 980, 'triangle'],
  pistol: [380, 760, 'triangle'],
  revolver: [160, 300, 'sawtooth'],
  sniper: [720, 1240, 'sine'],
};

export class GameAudio {
  private context?: AudioContext;
  private noise?: AudioBuffer;
  private master?: GainNode;
  private musicGain?: GainNode;
  private musicBuffer?: AudioBuffer;
  private musicSource?: AudioBufferSourceNode;
  private musicOffset = 0;
  /** 当前播放的是哪首 BGM：菜单/结算用 menu，普通波次用 battle，Boss 波用 boss。 */
  private trackMode: 'battle' | 'menu' | 'boss' = 'menu';
  private bossTrack?: AudioBuffer;
  private bossLoading = false;
  /** 胜利音效调用次数探针：静音时也记录，验收用。 */
  private bossVictoryCues = 0;
  /** 每条曲按 RMS 归一后的增益倍数（解码后算一次）。 */
  private trims = new WeakMap<AudioBuffer, number>();
  private menuTrack?: AudioBuffer;
  private menuLoading = false;
  private musicStartedAt = 0;
  private duckUntil = 0;
  private playing = false;
  private disposed = false;
  private deaths = new Map<number, AudioBuffer>();
  private deathSources = new Set<AudioBufferSourceNode>();
  private deathCues = 0;
  private failureCues = 0;
  private muted = false;
  private level = 1;
  private armorCues = 0;
  private metalCues = 0;
  private metalBuffers = new Map<string, AudioBuffer>();
  private metalGain?: GainNode;
  private metalSources = new Set<AudioBufferSourceNode>();
  private lastMetal: ReturnType<typeof metalRecipe> | null = null;
  private lastArmorCue: { kind: ZombieKind; broken: boolean } | null = null;
  private fileTrack?: AudioBuffer;
  private fileTrackLoading = false;
  private skillBuffer?: AudioBuffer;
  private skillBufferLoading = false;
  private skillCues = 0;
  private skillReadyCues = 0;
  private hitBuffer?: AudioBuffer;
  private hitLoading = false;
  private deathClips: AudioBuffer[] = [];
  private deathClipLoading = false;
  private shotClips = new Map<WeaponId, AudioBuffer>();
  private shotClipLoading = false;
  private reloadBuffer?: AudioBuffer;
  private reloadRevolverBuffer?: AudioBuffer;
  private reloadLoading = false;
  private enemySniperFireBuffer?: AudioBuffer;
  private enemySniperCockBuffer?: AudioBuffer;
  private enemySniperLoading = false;
  private shotCues = 0;
  private reloadCues = 0;
  private critBuffer?: AudioBuffer;
  private critLoading = false;
  private critCues = 0;
  private lastCritAt = 0;
  private achievementBuffer?: AudioBuffer;
  private achievementLoading = false;
  private achievementCues = 0;
  /** 上一次成就音的触发时刻与连击数：连解锁一串时逐条升调。 */
  private lastAchievementAt = -1;
  private achievementChain = 0;
  private clickBuffer?: AudioBuffer;
  private clickLoading = false;
  private clickCues = 0;
  private explosionBuffer?: AudioBuffer;
  private explosionLoading = false;
  private explosionCues = 0;
  private thunderBuffer?: AudioBuffer;
  private thunderLoading = false;
  private thunderCues = 0;
  private bossVictoryBuffer?: AudioBuffer;
  private bossVictoryLoading = false;
  /** 调用参数探针：静音/无 AudioContext 时也记录，验收用，不影响发声。 */
  private shotPitches: number[] = [];
  private clickCalls = 0;
  clearProbes() { this.shotPitches.length = 0; this.clickCalls = 0; }

  constructor() {
    try {
      const value = JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) ?? '{}');
      if (typeof value?.volume === 'number' && Number.isFinite(value.volume)) this.level = Math.max(0, Math.min(1, value.volume));
      this.muted = value?.enabled === false;
    } catch { /* 存储不可用或损坏时使用默认音量。 */ }
  }

  get enabled() { return !this.muted; }
  get volume() { return this.level; }
  set enabled(value: boolean) { this.muted = !value; this.applyVolume(); }
  set volume(value: number) { if (Number.isFinite(value)) { this.level = Math.max(0, Math.min(1, value)); this.applyVolume(); } }

  private applyVolume() {
    if (this.master) {
      // Settings are immediate, including when the audio render clock is suspended.
      this.master.gain.cancelScheduledValues(0);
      this.master.gain.value = this.muted ? 0 : this.level;
    }
    if (this.muted || this.level === 0) this.clearMetal();
    try { localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({ enabled: this.enabled, volume: this.level })); }
    catch { /* 当前会话的音量调节仍然有效。 */ }
    this.syncMusic();
  }

  unlock() {
    if (this.disposed) return;
    try {
      this.context ??= new AudioContext();
      if (!this.master) {
        this.master = this.context.createGain();
        this.master.gain.value = this.muted ? 0 : this.level;
        this.master.connect(this.context.destination);
      }
      if (this.context.state === 'suspended') void this.context.resume().then(() => this.syncMusic()).catch(() => {});
      else this.syncMusic();
      this.loadClips();
    } catch { /* 无音频设备时继续运行视觉原型。 */ }
  }

  /** 首次可信输入后取库内 BGM 与技能音效；取不到时保留内置合成音，不影响玩法。 */
  private loadClips() {
    const ctx = this.context;
    if (this.disposed || !ctx || typeof ctx.decodeAudioData !== 'function' || typeof fetch !== 'function') return;
    if (MUSIC_URL && !this.fileTrack && !this.fileTrackLoading) {
      this.fileTrackLoading = true;
      void this.decodeClip(MUSIC_URL)
        .then(buffer => { if (buffer && !this.disposed) { this.registerTrack(buffer); this.fileTrack = buffer; this.adoptTrack(); } })
        .finally(() => { this.fileTrackLoading = false; });
    }
    if (MENU_MUSIC_URL && !this.menuTrack && !this.menuLoading) {
      this.menuLoading = true;
      void this.decodeClip(MENU_MUSIC_URL)
        .then(buffer => { if (buffer && !this.disposed) { this.registerTrack(buffer); this.menuTrack = buffer; this.adoptTrack(); } })
        .finally(() => { this.menuLoading = false; });
    }
    if (BOSS_MUSIC_URL && !this.bossTrack && !this.bossLoading) {
      this.bossLoading = true;
      void this.decodeClip(BOSS_MUSIC_URL)
        .then(buffer => { if (buffer && !this.disposed) { this.registerTrack(buffer); this.bossTrack = buffer; this.adoptTrack(); } })
        .finally(() => { this.bossLoading = false; });
    }
    if (SKILL_URL && !this.skillBuffer && !this.skillBufferLoading) {
      this.skillBufferLoading = true;
      void this.decodeClip(SKILL_URL)
        .then(buffer => { if (buffer && !this.disposed) this.skillBuffer = buffer; })
        .finally(() => { this.skillBufferLoading = false; });
    }
    if (HIT_URL && !this.hitBuffer && !this.hitLoading) {
      this.hitLoading = true;
      void this.decodeClip(HIT_URL)
        .then(buffer => { if (buffer && !this.disposed) this.hitBuffer = buffer; })
        .finally(() => { this.hitLoading = false; });
    }
    if (DEATH_URLS.length && !this.deathClips.length && !this.deathClipLoading) {
      this.deathClipLoading = true;
      void Promise.all(DEATH_URLS.map(url => this.decodeClip(url)))
        .then(list => { if (!this.disposed) this.deathClips = list.filter((buffer): buffer is AudioBuffer => Boolean(buffer)); })
        .finally(() => { this.deathClipLoading = false; });
    }
    if (!this.shotClips.size && !this.shotClipLoading) {
      this.shotClipLoading = true;
      const entries = Object.entries(GUNSHOT_URLS).filter(([, url]) => Boolean(url)) as [WeaponId, string][];
      void Promise.all(entries.map(async ([id, url]) => [id, await this.decodeClip(url)] as const))
        .then(list => { if (!this.disposed) for (const [id, buffer] of list) if (buffer) this.shotClips.set(id, buffer); })
        .finally(() => { this.shotClipLoading = false; });
    }
    if (RELOAD_URL && !this.reloadBuffer && !this.reloadLoading) {
      this.reloadLoading = true;
      void this.decodeClip(RELOAD_URL)
        .then(buffer => { if (buffer && !this.disposed) this.reloadBuffer = buffer; })
        .finally(() => { this.reloadLoading = false; });
    }
    if (!this.enemySniperFireBuffer && !this.enemySniperLoading && (ENEMY_SNIPER_FIRE_URL || ENEMY_SNIPER_COCK_URL)) {
      this.enemySniperLoading = true;
      void Promise.all([
        ENEMY_SNIPER_FIRE_URL ? this.decodeClip(ENEMY_SNIPER_FIRE_URL) : Promise.resolve(undefined),
        ENEMY_SNIPER_COCK_URL ? this.decodeClip(ENEMY_SNIPER_COCK_URL) : Promise.resolve(undefined),
      ]).then(([fire, cock]) => {
        if (this.disposed) return;
        if (fire) this.enemySniperFireBuffer = fire;
        if (cock) this.enemySniperCockBuffer = cock;
      }).finally(() => { this.enemySniperLoading = false; });
    }
    if (RELOAD_REVOLVER_URL && !this.reloadRevolverBuffer) {
      void this.decodeClip(RELOAD_REVOLVER_URL).then(buffer => { if (buffer && !this.disposed) this.reloadRevolverBuffer = buffer; });
    }
    if (CRIT_URL && !this.critBuffer && !this.critLoading) {
      this.critLoading = true;
      void this.decodeClip(CRIT_URL)
        .then(buffer => { if (buffer && !this.disposed) this.critBuffer = buffer; })
        .finally(() => { this.critLoading = false; });
    }
    if (EXPLOSION_URL && !this.explosionBuffer && !this.explosionLoading) {
      this.explosionLoading = true;
      void this.decodeClip(EXPLOSION_URL)
        .then(buffer => { if (buffer && !this.disposed) this.explosionBuffer = buffer; })
        .finally(() => { this.explosionLoading = false; });
    }
    if (THUNDER_URL && !this.thunderBuffer && !this.thunderLoading) {
      this.thunderLoading = true;
      void this.decodeClip(THUNDER_URL)
        .then(buffer => { if (buffer && !this.disposed) this.thunderBuffer = buffer; })
        .finally(() => { this.thunderLoading = false; });
    }
    if (BOSS_VICTORY_URL && !this.bossVictoryBuffer && !this.bossVictoryLoading) {
      this.bossVictoryLoading = true;
      void this.decodeClip(BOSS_VICTORY_URL)
        .then(buffer => { if (buffer && !this.disposed) this.bossVictoryBuffer = buffer; })
        .finally(() => { this.bossVictoryLoading = false; });
    }
    if (ACHIEVEMENT_URL && !this.achievementBuffer && !this.achievementLoading) {
      this.achievementLoading = true;
      void this.decodeClip(ACHIEVEMENT_URL)
        .then(buffer => { if (buffer && !this.disposed) this.achievementBuffer = buffer; })
        .finally(() => { this.achievementLoading = false; });
    }
    if (CLICK_URL && !this.clickBuffer && !this.clickLoading) {
      this.clickLoading = true;
      void this.decodeClip(CLICK_URL)
        .then(buffer => { if (buffer && !this.disposed) this.clickBuffer = buffer; })
        .finally(() => { this.clickLoading = false; });
    }
  }

  private async decodeClip(url: string) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await this.context!.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn(`[audio] 库内音频不可用，继续使用内置合成音：${(error as Error)?.message ?? error}`);
      return undefined;
    }
  }

  /** 库内音轨到达后无缝接管：先记下当前播放位置，再用新音轨从同一位置续播，始终只有一路音源。 */
  /** 当前模式应该播放的库内音轨；Boss 曲或菜单曲没到就先借用战斗曲。 */
  private currentTrack() {
    if (this.trackMode === 'boss') return this.bossTrack ?? this.fileTrack ?? this.menuTrack;
    const primary = this.trackMode === 'menu' ? this.menuTrack : this.fileTrack;
    return primary ?? this.fileTrack ?? this.menuTrack;
  }

  private adoptTrack() {
    const ctx = this.context;
    if (!ctx) return;
    const next = this.currentTrack();
    if (!next) return;
    const wasPlaying = Boolean(this.musicSource);
    if (this.musicSource && this.musicBuffer) {
      this.musicOffset = (this.musicOffset + ctx.currentTime - this.musicStartedAt) % this.musicBuffer.duration;
      this.musicSource.stop(); this.musicSource.disconnect(); this.musicSource = undefined;
    }
    this.musicOffset %= next.duration;
    this.musicBuffer = next;
    // 之前只在“播放中”才重启，导致首次进菜单时解码完成却没有起播。
    if (wasPlaying || this.playing) this.syncMusic();
  }

  /** 切换 BGM：换曲时丢掉上一首的播放位置，从新曲开头进入。 */
  setMusicMode(mode: 'battle' | 'menu' | 'boss') {
    if (this.trackMode === mode) return;
    this.trackMode = mode;
    this.musicOffset = 0;
    this.musicBuffer = undefined;
    const ctx = this.context;
    if (this.musicSource && ctx) { this.musicSource.stop(); this.musicSource.disconnect(); this.musicSource = undefined; }
    this.syncMusic();
    if (this.playing) this.ensureRunning();
  }
  /** 技能快结束：音量渐强的上扬音，提醒玩家技能将在 2 秒内结束。 */
  skillEnding(duration = 1.8) {
    const ctx = this.context;
    if (this.disposed || !ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.linearRampToValueAtTime(820, now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.085, now + duration);
      gain.gain.linearRampToValueAtTime(0.0001, now + duration + 0.12);
      osc.connect(gain); gain.connect(this.master);
      osc.start(now); osc.stop(now + duration + 0.16);
    } catch { /* 音频不可用时静默 */ }
  }

  setPlaying(playing: boolean) {
    this.playing = playing;
    if (!playing) this.clearMetal();
    this.syncMusic();
    if (playing) this.ensureRunning();
  }

  /**
   * 唤醒被浏览器挂起的音频上下文。
   *
   * 一局打下来可能好几分钟，期间页面不响就不算「用户激活」，浏览器（尤其移动端）
   * 会把 AudioContext 挂起；这时 setPlaying(true) 里的 syncMusic 会因为 state 不是
   * running 直接返回，菜单曲就再也起不来。resume 是异步的，成功后再补一次同步。
   */
  private ensureRunning() {
    const ctx = this.context;
    if (!ctx || this.disposed || ctx.state === 'running') return;
    void ctx.resume().then(() => this.syncMusic()).catch(() => {});
  }
  /**
   * 回到前台时唤醒音频：浏览器会在页面切到后台时挂起 AudioContext，
   * 挂起期间的 syncMusic 全部无效，只 loop 的播放源也不会自己恢复，所以要主动 resume 再补一次同步。
   */
  wake() {
    this.ensureRunning();
    this.syncMusic();
  }

  resetMusic() { this.setPlaying(false); this.musicOffset = 0; this.duckUntil = 0; this.clearMetal(); }

  private clearMetal() {
    for (const source of this.metalSources) { source.onended = null; source.stop(); source.disconnect(); }
    this.metalSources.clear();
    this.updateMetalGain();
  }
  private updateMetalGain() {
    if (this.metalGain) {
      this.metalGain.gain.cancelScheduledValues(0);
      this.metalGain.gain.value = 1 / Math.max(1, this.metalSources.size);
    }
  }

  private buffer(samples: Float32Array) {
    const buffer = this.context!.createBuffer(1, samples.length, this.context!.sampleRate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  }

  private syncMusic() {
    const ctx = this.context;
    if (!ctx || !this.master) return;
    if (this.disposed || !this.playing || !this.enabled || this.level === 0 || ctx.state !== 'running') {
      if (this.musicSource) {
        // setMusicMode 会先清空 musicBuffer：这里不能再假设它一定有值，否则停止时抛异常，
        // 后面的恢复逻辑全部中断（表现就是「回主菜单后没有 BGM」）。
        const duration = this.musicBuffer?.duration ?? 0;
        if (duration > 0) this.musicOffset = (this.musicOffset + ctx.currentTime - this.musicStartedAt) % duration;
        this.musicSource.stop(); this.musicSource.disconnect(); this.musicSource = undefined;
      }
      return;
    }
    if (this.musicSource) return;
    this.musicBuffer = this.currentTrack() ?? this.musicBuffer ?? this.buffer(synthesizeMusic(ctx.sampleRate));
    if (!this.musicGain) { this.musicGain = ctx.createGain(); this.musicGain.connect(this.master); }
    // 母带电平差的曲目在这里拉齐：菜单环境音比战斗曲轻三十多 dB，不归一就等于没放。
    const level = MUSIC_LEVEL * this.trimOf(this.musicBuffer);
    this.musicGain.gain.cancelScheduledValues(ctx.currentTime);
    this.musicGain.gain.setValueAtTime(0, ctx.currentTime);
    this.musicGain.gain.linearRampToValueAtTime(level, ctx.currentTime + 0.3);
    const source = ctx.createBufferSource();
    source.buffer = this.musicBuffer; source.loop = true;
    source.connect(this.musicGain);
    this.musicStartedAt = ctx.currentTime;
    source.start(0, this.musicOffset % this.musicBuffer.duration);
    this.musicSource = source;
  }

  private duckMusic(duration = 0.3) {
    const ctx = this.context;
    if (!ctx || !this.musicGain || !this.musicSource) return;
    this.duckUntil = Math.max(this.duckUntil, ctx.currentTime + duration);
    const gain = this.musicGain.gain;
    gain.cancelScheduledValues(ctx.currentTime);
    const level = MUSIC_LEVEL * this.trimOf(this.musicBuffer);
    const ducked = DUCKED_MUSIC_LEVEL * this.trimOf(this.musicBuffer);
    gain.setValueAtTime(ducked, ctx.currentTime);
    gain.setValueAtTime(ducked, this.duckUntil);
    gain.linearRampToValueAtTime(level, this.duckUntil + 0.35);
  }

  /**
   * 枪声。pitch 是音高倍率：狂风骤雨在连击同一只僵尸时逐发提高它，
   * 所以素材截取速率与低频补强音一起被抬高，听起来是同一声枪响越来越尖。
   */
  shot(weapon: WeaponId = 'rifle', pitch = 1) {
    // 记录调用参数（即使静音也要能核对狂风骤雨的音高递增）。
    this.shotPitches.push(pitch);
    if (this.shotPitches.length > 32) this.shotPitches.shift();
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0) return;
    // 首次可信输入会异步唤醒 WebAudio；保留这次枪声，而不是在 resume 完成前静默丢弃。
    if (ctx.state === 'suspended') { void ctx.resume().then(() => this.shot(weapon, pitch)).catch(() => {}); return; }
    if (ctx.state !== 'running') return;
    this.shotCues++;
    this.duckMusic();
    // 不同枪走各自的素材与包络：截取长度、音量、音高偏移、低频补强都按枪型分档。
    const clip = this.shotClips.get(weapon) ?? this.shotClips.get('rifle');
    if (clip) {
      const profile = SHOT_PROFILES[weapon];
      this.burst(clip, profile.gain, profile.length, .008, profile.rate * pitch * (.97 + Math.random() * .06));
      this.tone(profile.toneFrom * pitch, profile.toneTo * pitch, profile.toneTime, profile.toneGain);
      return;
    }
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.18);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.21, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    noise.connect(filter).connect(gain).connect(this.master);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); gain.disconnect(); };
    noise.start();
    noise.stop(ctx.currentTime + 0.26);
    this.tone(140 * pitch, 44 * pitch, 0.17, 0.12);
  }

  /**
   * 「咔」：无尽领域每触发一次、冷静瞄准每点一次都会响的这一声。
   * 库内枪械零件声只截前 0.09 秒（那一下金属脆响），再叠两个极短的合成音；
   * 素材没到位时合成音自己就够像一声上膛的咔哒。
   */
  click() {
    this.clickCalls++;
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0) return;
    if (ctx.state === 'suspended') { void ctx.resume().then(() => this.click()).catch(() => {}); return; }
    if (ctx.state !== 'running') return;
    this.clickCues++;
    if (this.clickBuffer) this.burst(this.clickBuffer, .55, .09, 0, 1.24);
    this.tone(2400, 900, .035, .05, 'square');
    this.tone(760, 240, .06, .028, 'square', .03);
  }

  /** 库内换弹：弹匣插入与拉机柄的一次性操作声，叠一个短促的机械尾音。 */
  reload(weapon: WeaponId = 'rifle') {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.reloadCues++;
    if (weapon === 'revolver') {
      // 左轮：转轮装填 + 弹巢合拢的两段金属声。
      const clip = this.reloadRevolverBuffer ?? this.reloadBuffer;
      if (clip) this.burst(clip, .5, 1.15, .02, .98);
      this.tone(240, 90, .09, .035, 'square', .02);
      this.tone(520, 150, .12, .03, 'square', .42);
      return;
    }
    if (this.reloadBuffer) this.burst(this.reloadBuffer, .5, .92, .02, 1);
    this.tone(320, 110, .07, .028, 'square', .02);
  }

  /** 敌方狙击手拉栓：库内「枪械上膛」的机械声，比玩家换弹更短更干。 */
  enemySniperCock() {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    if (this.enemySniperCockBuffer) this.burst(this.enemySniperCockBuffer, .55, .55, 0, .92);
    else this.tone(1400, 700, .07, .03, 'square');
  }

  /** 敌方狙击手开火：库内军事枪声，音高压到 0.82 让远处那一声更沉。 */
  enemySniperFire() {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.duckMusic(.5);
    if (this.enemySniperFireBuffer) this.burst(this.enemySniperFireBuffer, .6, 1, 0, .82);
    else this.tone(420, 90, .2, .06, 'sawtooth');
  }

  /** 技能启动：库内技能音效 + 武器专属音头；整体音量抬高到和枪声同一档。 */
  skill(weapon: WeaponId) {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.skillCues++;
    if (this.skillBuffer) this.sample(this.skillBuffer, 0.95);
    const [from, to, type] = SKILL_VOICES[weapon];
    this.tone(from, to, .24, .085, type);
    this.tone(to * 1.5, to * 2.4, .16, .05, 'sine', .06);
  }

  /**
   * 冷却结束提示：短促上行双音。
   *
   * 库内的「解锁成就」短句留给成就本身——两者共用一段素材时，
   * 每半分钟响一次的准备音会把真正解锁成就的那一刻淹掉。
   */
  skillReady() {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.skillReadyCues++;
    this.tone(880, 1320, .1, .07, 'triangle');
    this.tone(1320, 1980, .14, .045, 'sine', .09);
  }

  /**
   * 成就解锁：整局里唯一的正向长提示。
   *
   * 一局可能连解锁三条，所以 1.2 秒内再次触发就逐条升调，
   * 叠在一起也能听出「又一条」，而不是糊成一声。
   */
  achievement() {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.achievementCues++;
    const chained = this.lastAchievementAt >= 0 && ctx.currentTime - this.lastAchievementAt < 1.2;
    this.achievementChain = chained ? this.achievementChain + 1 : 0;
    this.lastAchievementAt = ctx.currentTime;
    const rate = Math.min(1.28, 1 + this.achievementChain * 0.055);
    if (this.achievementBuffer) {
      this.sample(this.achievementBuffer, 1, rate);
      return;
    }
    // 素材没就绪时给一声更亮的上行三音，别让解锁提示静音。
    this.tone(1046, 1568, .12, .085, 'triangle');
    this.tone(1568, 2093, .16, .06, 'sine', .1);
    this.tone(2093, 2637, .18, .04, 'sine', .22);
  }

  private sample(buffer: AudioBuffer, gainValue: number, rate = 1) {
    const ctx = this.context!;
    const source = ctx.createBufferSource(); source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain(); gain.gain.value = gainValue;
    source.connect(gain).connect(this.master!);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
  }

  /** 截取库内音频的一段（爆炸式长素材只取前面的瞬态），末端快速收尾。 */
  private slice(buffer: AudioBuffer, gainValue: number, duration: number, offset = 0) {
    const ctx = this.context;
    if (!ctx || !this.master) return;
    const at = Math.max(0, Math.min(offset, Math.max(0, buffer.duration - 0.05)));
    const length = Math.max(0.05, Math.min(duration, buffer.duration - at));
    const source = ctx.createBufferSource(); source.buffer = buffer;
    const gain = ctx.createGain();
    const start = ctx.currentTime;
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.setValueAtTime(gainValue, start + Math.max(0, length - 0.06));
    gain.gain.linearRampToValueAtTime(0.0001, start + length);
    source.connect(gain).connect(this.master);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(start, at, length);
    this.duckMusic(length);
  }

  /**
   * 播放库内音频片段的一段，可指定播放速率制造细微差异。
   * 与 slice 的区别是它不参与 BGM 压低：连续枪声、连续死亡声都走这里，避免音乐被反复拉低。
   */
  private burst(buffer: AudioBuffer, gainValue: number, duration: number, offset = 0, rate = 1) {
    const ctx = this.context;
    if (!ctx || !this.master) return;
    const at = Math.max(0, Math.min(offset, Math.max(0, buffer.duration - 0.05)));
    const length = Math.max(0.04, Math.min(duration, buffer.duration - at));
    const source = ctx.createBufferSource(); source.buffer = buffer;
    if ('playbackRate' in source) source.playbackRate.value = rate;
    const gain = ctx.createGain();
    const start = ctx.currentTime;
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.setValueAtTime(gainValue, start + Math.max(0, length - 0.05));
    gain.gain.linearRampToValueAtTime(0.0001, start + length);
    source.connect(gain).connect(this.master);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(start, at, length);
  }

  /** 落雷音效调用次数：静音或无音频设备时也记录，验收用。 */
  get thunderCueCount() { return this.thunderCues; }

  failure() {
    this.failureCues++;
    this.clearMetal();
    this.setPlaying(false);
    this.tone(140, 35, 1.2, 0.12, 'sine');
    this.tone(480, 75, 0.45, 0.055, 'triangle');
    this.tone(72, 38, 1.8, 0.025, 'sawtooth');
  }

  /**
   * 击败舞王的胜利音效：三音上行的大三和弦，最后接一段长尾。
   * 收波会等 BOSS_VICTORY_SECONDS 播完，而音效真正的结束点在 BOSS_VICTORY_AUDIO_LENGTH；
   * 两者由 boss-dancer 测试锁住，改动这里的音符长度会让测试先红。
   */
  bossVictory() {
    this.bossVictoryCues++;
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.duckMusic(BOSS_VICTORY_SECONDS);
    // 库内胜利音效：木琴 + 铜管 + 风铃，截前 3.2 秒的完整上行句，不会断在半句上。
    if (this.bossVictoryBuffer) {
      this.burst(this.bossVictoryBuffer, 0.62, BOSS_VICTORY_SECONDS, 0, 1);
      return;
    }
    // 素材缺失时的合成兜底：G4 → C5 → E5 上行三音 + 低音铺底。
    this.tone(392, 396, .3, .075, 'triangle', 0);
    this.tone(523, 528, .3, .075, 'triangle', .26);
    this.tone(659, 666, .62, .08, 'triangle', BOSS_VICTORY_TAIL_DELAY);
    this.tone(196, 392, BOSS_VICTORY_TAIL_LENGTH, .035, 'sine', BOSS_VICTORY_TAIL_DELAY);
    this.tone(784, 1046, .9, .028, 'sine', 1.1);
  }

  tone(from: number, to: number, duration: number, volume = 0.035, type: OscillatorType = 'triangle', delay = 0) {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.duckMusic(duration + delay);
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.connect(gain).connect(this.master);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  armor(kind: ZombieKind, broken: boolean) {
    if (!this.context || !this.enabled || this.level === 0 || this.context.state !== 'running') return;
    this.armorCues++; this.lastArmorCue = { kind, broken };
    if (kind === 'bucket') {
      this.metal(broken);
    } else {
      // 塑料路锥以低沉的空腔撞击搭配短促的敲击起音。
      this.tone(broken ? 260 : 430, 95, broken ? 0.22 : 0.13, 0.11, 'triangle', 0.035);
      this.tone(1050, 390, 0.055, 0.045, 'square', 0.035);
    }
  }

  private metal(broken: boolean) {
    const ctx = this.context;
    if (!ctx || !this.master || this.disposed) return;
    const variant = this.metalCues++ % METAL_VARIANTS.length, key = `${broken}:${variant}`;
    this.lastMetal = metalRecipe(broken, variant);
    if (!this.metalBuffers.has(key)) this.metalBuffers.set(key, this.buffer(synthesizeMetal(ctx.sampleRate, broken, variant)));
    if (this.metalSources.size >= METAL_VOICES) {
      const oldest = this.metalSources.values().next().value!;
      oldest.onended = null; oldest.stop(); oldest.disconnect(); this.metalSources.delete(oldest);
    }
    this.metalGain ??= ctx.createGain();
    if (!this.metalSources.size) { this.metalGain.disconnect(); this.metalGain.connect(this.master); }
    const source = ctx.createBufferSource(); source.buffer = this.metalBuffers.get(key)!;
    source.connect(this.metalGain);
    source.onended = () => { source.disconnect(); this.metalSources.delete(source); this.updateMetalGain(); };
    this.metalSources.add(source); this.updateMetalGain(); source.start(ctx.currentTime + .018);
    this.duckMusic(source.buffer.duration);
  }

  /** 命中：库内肉体打击声截取前段，叠加原有短促音，保证连射不糊。 */
  hit(head: boolean) {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    if (this.hitBuffer) this.slice(this.hitBuffer, head ? 0.5 : 0.36, 0.16, 0.02);
    this.tone(head ? 1100 : 800, 450, 0.07, 0.025);
  }

  /** 范围爆炸：库内低频轰鸣 + 自带合成兜底，经过主音量且计数可验收。 */
  explosion() {
    const ctx = this.context;
    if (this.disposed || !ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.explosionCues++;
    if (this.explosionBuffer) this.burst(this.explosionBuffer, 0.6, 0.95, 0, 0.96);
    else {
      this.tone(118, 36, 0.42, 0.08, 'sawtooth');
      this.tone(64, 28, 0.5, 0.05, 'sine', 0.02);
    }
  }

  /**
   * 落雷：库内雷电魔法只取前段劈落瞬态（素材 1.75 秒，这里截 0.55 秒），
   * 再叠一层低频轰鸣补体量；素材未就绪时退回原来的锯齿波，不会没声音。
   */
  thunder() {
    const ctx = this.context;
    if (this.disposed || !ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    this.thunderCues++;
    if (this.thunderBuffer) this.slice(this.thunderBuffer, 0.5, 0.55, 0);
    else this.tone(1500, 180, .16, .05, 'sawtooth');
    this.tone(96, 44, .28, .04, 'sine', 0.015);
  }

  /** 暴击提示：库内铃铛叮声；同一帧多次暴击只响一声。 */
  critical() {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - this.lastCritAt < 0.055) return;
    this.lastCritAt = now;
    this.critCues++;
    if (this.critBuffer) this.slice(this.critBuffer, 0.5, 0.55, 0);
    else this.tone(1180, 1560, 0.18, 0.035, 'sine');
  }

  /** 总击杀跨档：一声低沉、短促的「咚」，和枪声/暴击的清脆高频拉开距离。 */
  thud() {
    this.tone(132, 46, 0.26, 0.075, 'sine');
    this.tone(74, 40, 0.34, 0.05, 'sine', 0.012);
    this.tone(240, 90, 0.06, 0.02, 'triangle');
  }

  /** 僵尸死亡：库内四段临死声轮流播放，起音位置与音高每次都轻微变化。 */
  death() {
    const ctx = this.context;
    if (!ctx || !this.master || !this.enabled || this.level === 0 || ctx.state !== 'running') return;
    const turn = this.deathCues++;
    let buffer: AudioBuffer;
    if (this.deathClips.length) buffer = this.deathClips[turn % this.deathClips.length];
    else {
      const variant = turn % 3;
      if (!this.deaths.has(variant)) this.deaths.set(variant, this.buffer(synthesizeDeath(ctx.sampleRate, variant)));
      buffer = this.deaths.get(variant)!;
    }
    // 连续击杀时保留最新三声，避免低吼叠加盖住射击声。
    if (this.deathSources.size >= 3) {
      const oldest = this.deathSources.values().next().value!;
      oldest.stop(); this.deathSources.delete(oldest);
    }
    const source = ctx.createBufferSource(); source.buffer = buffer;
    if ('playbackRate' in source) source.playbackRate.value = 0.92 + Math.random() * 0.16;
    const gain = ctx.createGain(); gain.gain.value = this.deathClips.length ? 0.19 : 0.12;
    source.connect(gain).connect(this.master);
    source.onended = () => { source.disconnect(); gain.disconnect(); this.deathSources.delete(source); };
    this.deathSources.add(source);
    const at = this.deathClips.length ? Math.random() * Math.max(0, buffer.duration - 1.3) : 0;
    const length = Math.max(0.05, Math.min(this.deathClips.length ? 1.3 : buffer.duration, buffer.duration - at));
    source.start(ctx.currentTime, at, length);
    this.duckMusic(length);
  }

  /** 曲目 RMS（0–1）。每 64 个采样取一个点，够用来算响度。 */
  private bufferRms(buffer: AudioBuffer): number {
    let sum = 0, count = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i += 64) { sum += data[i] * data[i]; count++; }
    }
    if (!count) return 0;
    return Math.sqrt(sum / count);
  }

  /** 曲目峰值，用来防止归一后削顶。 */
  private bufferPeak(buffer: AudioBuffer): number {
    let peak = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i += 16) peak = Math.max(peak, Math.abs(data[i]));
    }
    return peak;
  }

  /** 解码完成后立刻算好这条曲的归一倍数：按 RMS 拉齐，同时按峰值封顶不让它削顶。 */
  private registerTrack(buffer: AudioBuffer) {
    this.trims.set(buffer, musicTrimFor(this.bufferRms(buffer), this.bufferPeak(buffer)));
  }

  /** 当前曲该乘的倍数；没登记过就现算一次。 */
  private trimOf(buffer?: AudioBuffer) {
    if (!buffer) return 1;
    const cached = this.trims.get(buffer);
    if (cached !== undefined) return cached;
    const trim = musicTrimFor(this.bufferRms(buffer), this.bufferPeak(buffer));
    this.trims.set(buffer, trim);
    return trim;
  }

  /** 解码后的曲目响度（dBFS，峰值采样近似）：用来判断「有没有声」和「是不是太轻」。 */
  trackRms(kind: 'menu' | 'battle' | 'boss'): number | null {
    const buffer = kind === 'menu' ? this.menuTrack : kind === 'battle' ? this.fileTrack : this.bossTrack;
    if (!buffer) return null;
    const rms = this.bufferRms(buffer);
    return rms > 0 ? 20 * Math.log10(rms) : -120;
  }

  /** 曲目峰值（0–1），用来判断放大后会不会削顶。 */
  trackPeak(kind: 'menu' | 'battle' | 'boss') {
    const buffer = kind === 'menu' ? this.menuTrack : kind === 'battle' ? this.fileTrack : this.bossTrack;
    if (!buffer) return null;
    let peak = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i += 16) peak = Math.max(peak, Math.abs(data[i]));
    }
    return peak;
  }

  /** 这条曲的归一倍数（验收面板用）。 */
  trimFor(kind: 'menu' | 'battle' | 'boss') {
    const buffer = kind === 'menu' ? this.menuTrack : kind === 'battle' ? this.fileTrack : this.bossTrack;
    return buffer ? this.trimOf(buffer) : null;
  }

  /** 当前在播的是哪条曲：菜单/战斗/Boss/合成兜底。 */
  private trackKind(): 'menu' | 'battle' | 'boss' | 'synth' | 'none' {
    if (!this.musicSource || !this.musicBuffer) return 'none';
    if (this.musicBuffer === this.menuTrack) return 'menu';
    if (this.musicBuffer === this.bossTrack) return 'boss';
    if (this.musicBuffer === this.fileTrack) return 'battle';
    return 'synth';
  }
  diagnostics() { return { contextState: this.context?.state ?? 'none', menuTrackClip: Boolean(this.menuTrack), fileTrackClip: Boolean(this.fileTrack), trackKind: this.trackKind(), menuUrl: Boolean(MENU_MUSIC_URL), enabled: this.enabled, volume: this.volume, gain: this.master?.gain.value ?? (this.muted ? 0 : this.level), armorCues: this.armorCues, lastArmorCue: this.lastArmorCue, metalCues: this.metalCues, activeMetal: this.metalSources.size, cachedMetal: this.metalBuffers.size, lastMetal: this.lastMetal, deathCues: this.deathCues, failureCues: this.failureCues, activeDeaths: this.deathSources.size, skillCues: this.skillCues, skillReadyCues: this.skillReadyCues, achievementCues: this.achievementCues, achievementClip: Boolean(this.achievementBuffer), skillClip: Boolean(this.skillBuffer), critCues: this.critCues, critClip: Boolean(this.critBuffer), hitClip: Boolean(this.hitBuffer), explosionCues: this.explosionCues, explosionClip: Boolean(this.explosionBuffer), deathClips: this.deathClips.length, shotClips: this.shotClips.size, reloadClip: Boolean(this.reloadBuffer), shotCues: this.shotCues, shotPitches: [...this.shotPitches], reloadCues: this.reloadCues, clickCues: this.clickCues, clickCalls: this.clickCalls, clickClip: Boolean(this.clickBuffer), musicPlaying: Boolean(this.musicSource), musicLevel: MUSIC_LEVEL * this.trimOf(this.musicBuffer), musicTrim: this.trimOf(this.musicBuffer), musicSourceKind: this.fileTrack ? 'file' : 'synth', musicMode: this.trackMode, bossTrackClip: Boolean(this.bossTrack), bossVictoryCues: this.bossVictoryCues, musicDucked: Boolean(this.musicSource && this.context && this.context.currentTime < this.duckUntil), duckedMusicLevel: DUCKED_MUSIC_LEVEL }; }
  dispose() { this.disposed = true; this.setPlaying(false); this.clearMetal(); this.metalGain?.disconnect(); this.metalBuffers.clear(); this.deathSources.clear(); void this.context?.close().catch(() => {}); }
}
