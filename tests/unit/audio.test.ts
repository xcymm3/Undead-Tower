import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUDIO_SETTINGS_KEY, GameAudio, MUSIC_TARGET_RMS, musicTrimFor } from '../../src/game/audio';
import { synthesizeDeath, synthesizeMusic } from '../../src/game/soundSynthesis';
import { METAL_VARIANTS, metalRecipe, synthesizeMetal } from '../../src/game/metalSynthesis';

afterEach(() => vi.unstubAllGlobals());
function setup() {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
  const makeNode = () => ({ onended: null as (() => void) | null, gain: { value: 0, setValueAtTime(v: number) { this.value = v; }, exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn((target: unknown) => target), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
  const nodes: ReturnType<typeof makeNode>[] = [];
  function node() { const value = makeNode(); nodes.push(value); return value; }
  vi.stubGlobal('AudioContext', class {
    state = 'running'; currentTime = 0; sampleRate = 100; destination = {};
    createGain = node; createOscillator = node; createBiquadFilter = node;
    createBufferSource = node;
    createBuffer(_channels: number, length: number, rate: number) { const samples = new Float32Array(length); return { getChannelData: () => samples, duration: length / rate }; }
    close() { return Promise.resolve(); }
  });
  return { data, nodes };
}

describe('BGM 母带电平归一', () => {
  it('菜单环境音远超战斗曲的电平差：按 RMS 拉到同一档', () => {
    // 实测值：菜单曲 -48.8 dB（RMS 0.00363、峰值 0.029），战斗曲 -18.4 dB（RMS 0.12、峰值 0.392）。
    expect(MUSIC_TARGET_RMS).toBeCloseTo(.12);
    const menu = musicTrimFor(.00363, .029);
    const battle = musicTrimFor(.12, .392);
    // 战斗曲本来就达标，不放大。
    expect(battle).toBeCloseTo(1);
    // 菜单曲被大幅拉起来，但峰值封顶到 0.85，不会削顶。
    expect(menu).toBeGreaterThan(25);
    expect(.029 * menu).toBeLessThanOrEqual(.85 + 1e-9);
    // 归一之后两条曲的 RMS 落在同一水平。
    expect(20 * Math.log10(.00363 * menu)).toBeGreaterThan(-24);
  });

  it('倍数有上下限，静音曲或无峰值信息时不会乱来', () => {
    expect(musicTrimFor(0)).toBe(1);
    expect(musicTrimFor(.000001)).toBeLessThanOrEqual(40);
    expect(musicTrimFor(1)).toBeGreaterThanOrEqual(.5);
    expect(musicTrimFor(.12, 0)).toBeCloseTo(1);
  });
});

describe('统一音量与护甲声音', () => {
  it('所有声音经过主音量，零音量和静音不生成音源，恢复保持原音量', () => {
    const { nodes } = setup(); const audio = new GameAudio(); audio.unlock();
    audio.volume = 0.35;
    audio.shot(); audio.armor('bucket', false);
    const master = nodes[0];
    expect(master.gain.value).toBe(0.35);
    expect(nodes.slice(1).filter(n => n.connect.mock.calls.some(([target]) => target === master)).length).toBe(3);
    audio.enabled = false; expect(master.gain.value).toBe(0);
    const count = nodes.length; audio.shot(); audio.armor('cone', true); expect(nodes).toHaveLength(count);
    audio.enabled = true; expect(master.gain.value).toBe(0.35);
    audio.volume = 0; audio.shot(); audio.tone(1, 2, 1); expect(nodes).toHaveLength(count);
    expect(new GameAudio().volume).toBe(0);
  });
  it('Boss 战切曲与胜利音效：切到 boss 曲后胜利音效只记一次', () => {
    setup(); const audio = new GameAudio(); audio.unlock();
    audio.setMusicMode('boss');
    expect(audio.diagnostics().musicMode).toBe('boss');
    audio.setMusicMode('battle');
    expect(audio.diagnostics().musicMode).toBe('battle');
    const before = audio.diagnostics().bossVictoryCues;
    audio.bossVictory();
    expect(audio.diagnostics().bossVictoryCues).toBe(before + 1);
  });

  it('护甲命中和脱落有不同音色，持久化且损坏设置不阻止启动', () => {
    const { data, nodes } = setup(); const audio = new GameAudio(); audio.unlock();
    audio.armor('cone', false); const cone = nodes[1].frequency.setValueAtTime.mock.calls[0][0];
    audio.armor('bucket', true); const bucket = audio.diagnostics().lastMetal!.resonances[0].frequency;
    expect(cone).not.toBe(bucket);
    expect(audio.diagnostics().lastArmorCue).toEqual({ kind: 'bucket', broken: true });
    audio.volume = 0.42; audio.enabled = false;
    const restored = new GameAudio(); expect(restored.volume).toBe(0.42); expect(restored.enabled).toBe(false);
    data.set(AUDIO_SETTINGS_KEY, '{broken'); expect(new GameAudio().volume).toBe(1);
    vi.stubGlobal('localStorage', { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } });
    const unavailable = new GameAudio(); unavailable.volume = 0.6; expect(unavailable.volume).toBe(0.6);
  });
  it('BGM 仅游玩时单实例循环，战斗压低，暂停/静音停止，恢复不叠加', () => {
    const { nodes } = setup(); const audio = new GameAudio(); audio.unlock();
    expect(audio.diagnostics().musicPlaying).toBe(false);
    audio.setPlaying(true); const count = nodes.length;
    expect(audio.diagnostics().musicPlaying).toBe(true);
    audio.setPlaying(true); audio.unlock(); expect(nodes).toHaveLength(count);
    audio.shot(); expect(audio.diagnostics().musicDucked).toBe(true);
    expect(audio.diagnostics().duckedMusicLevel).toBeLessThan(audio.diagnostics().musicLevel);
    const musicSource = nodes[2];
    audio.setPlaying(false); expect(musicSource.stop).toHaveBeenCalledOnce();
    expect(audio.diagnostics().musicPlaying).toBe(false);
    audio.setPlaying(true); expect(audio.diagnostics().musicPlaying).toBe(true);
    audio.enabled = false; expect(audio.diagnostics().musicPlaying).toBe(false);
    audio.enabled = true; expect(audio.diagnostics().musicPlaying).toBe(true);
    audio.volume = 0; expect(audio.diagnostics().musicPlaying).toBe(false);
    audio.volume = 0.4; audio.resetMusic(); expect(audio.diagnostics().musicPlaying).toBe(false);
    audio.dispose(); audio.setPlaying(true); expect(audio.diagnostics().musicPlaying).toBe(false);
  });
  it('失败声停止背景音乐并经过主音量，静音时不创建失败音源', () => {
    const { nodes } = setup(); const audio = new GameAudio(); audio.unlock();
    audio.volume = 0.37; audio.setPlaying(true);
    const before = nodes.length; audio.failure();
    expect(audio.diagnostics().musicPlaying).toBe(false);
    expect(audio.diagnostics().failureCues).toBe(1);
    expect(nodes[0].gain.value).toBe(0.37);
    expect(nodes.slice(before).filter(n => n.connect.mock.calls.some(([target]) => target === nodes[0]))).toHaveLength(3);
    audio.enabled = false; const mutedCount = nodes.length;
    audio.failure(); expect(nodes).toHaveLength(mutedCount);
  });
  it('落雷音效：每次调用记一次，静音时不发声源', () => {
    const { nodes } = setup(); const audio = new GameAudio(); audio.unlock();
    const before = nodes.length;
    audio.thunder();
    expect(audio.thunderCueCount).toBe(1);
    expect(nodes.length).toBeGreaterThan(before);
    audio.enabled = false;
    const muted = nodes.length;
    audio.thunder();
    expect(audio.thunderCueCount).toBe(1);
    expect(nodes).toHaveLength(muted);
  });
  it('死亡低吼有三种变化且最多三声重叠，静音不触发', () => {
    setup(); const audio = new GameAudio(); audio.unlock();
    for (let i = 0; i < 9; i++) audio.death();
    expect(audio.diagnostics().deathCues).toBe(9);
    expect(audio.diagnostics().activeDeaths).toBe(3);
    audio.enabled = false; audio.death(); expect(audio.diagnostics().deathCues).toBe(9);
  });
  it('合成音乐能无声接缝循环，混音能量低于死亡音效且样本不削波', () => {
    const rms = (samples: Float32Array) => Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
    const music = synthesizeMusic(24000), death = synthesizeDeath(24000, 0);
    expect(music.length).toBe(24000 * 9.6);
    expect(music[0]).toBe(0); expect(Math.abs(music[music.length - 1])).toBeLessThan(0.002);
    for (const samples of [music, death]) expect(samples.every(value => Number.isFinite(value) && Math.abs(value) < 1)).toBe(true);
    expect(rms(music) * 0.028).toBeLessThan(rms(death) * 0.12 / 3);
    expect(synthesizeDeath(24000, 1)).not.toEqual(death);
  });
});

describe('分层金属桶音', () => {
  it('四组可复现变化、20–45ms瞬态、非整数共振和桶腔体，完整/破裂包络不同', () => {
    const outputs: Float32Array[] = [];
    for (const broken of [false, true]) for (let variant = 0; variant < 4; variant++) {
      const r = metalRecipe(broken, variant), samples = synthesizeMetal(24000, broken, variant);
      expect(r.transientSeconds).toBeGreaterThanOrEqual(.02); expect(r.transientSeconds).toBeLessThanOrEqual(.045);
      expect(r.resonances.length).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < r.resonances.length; i++) {
        const ratio = r.resonances[i].frequency / r.resonances[0].frequency;
        expect(Math.abs(ratio - Math.round(ratio))).toBeGreaterThan(.005);
      }
      expect(r.cavity.frequency).toBeLessThan(r.resonances[0].frequency);
      expect(samples).toEqual(synthesizeMetal(24000, broken, variant));
      expect(samples.every(s => Number.isFinite(s))).toBe(true);
      const peak = samples.reduce((p, s) => Math.max(p, Math.abs(s)), 0);
      expect(peak).toBeCloseTo(r.peak); expect(peak).toBeGreaterThan(.025); expect(peak).toBeLessThan(.21);
      expect(Math.abs(samples[0])).toBe(0); expect(Math.abs(samples[samples.length - 1])).toBeLessThan(.001);
      expect(outputs.every(previous => JSON.stringify(previous) !== JSON.stringify(samples))).toBe(true); outputs.push(samples);
    }
    for (const v of METAL_VARIANTS) { expect(Math.abs(v.pitch - 1)).toBeLessThanOrEqual(.030001); expect(Math.abs(v.decay - 1)).toBeLessThanOrEqual(.080001); expect(Math.abs(v.gain - 1)).toBeLessThanOrEqual(.100001); }
    expect(metalRecipe(true, 0).duration).toBeGreaterThan(metalRecipe(false, 0).duration);
    expect(metalRecipe(true, 0).resonances[0].frequency).toBeLessThan(metalRecipe(false, 0).resonances[0].frequency);
  });
  it('最多六组、淘汰最旧、结束/暂停/静音/dispose回收，混音通过统一master', () => {
    const { nodes } = setup(); const audio = new GameAudio(); audio.unlock(); audio.volume = .37;
    audio.armor('bucket', false);
    const master = nodes[0], bus = nodes[1], first = nodes[2];
    expect(bus.connect).toHaveBeenCalledWith(master); expect(first.connect).toHaveBeenCalledWith(bus);
    for (let i = 0; i < 12; i++) audio.armor('bucket', i % 2 === 0);
    expect(audio.diagnostics().activeMetal).toBe(6); expect(audio.diagnostics().cachedMetal).toBeLessThanOrEqual(8);
    expect(first.stop).toHaveBeenCalledOnce(); expect(first.disconnect).toHaveBeenCalled(); expect(first.onended).toBeNull();
    expect(bus.gain.value).toBeCloseTo(1 / 6); expect(master.gain.value).toBe(.37);
    nodes[nodes.length - 1].onended?.(); expect(audio.diagnostics().activeMetal).toBe(5); expect(bus.gain.value).toBe(.2);
    audio.enabled = false; expect(audio.diagnostics().activeMetal).toBe(0); const before = nodes.length;
    audio.armor('bucket', false); expect(nodes).toHaveLength(before);
    audio.enabled = true; audio.armor('bucket', true); expect(audio.diagnostics().activeMetal).toBe(1);
    audio.setPlaying(false); expect(audio.diagnostics().activeMetal).toBe(0);
    audio.armor('bucket', false); audio.resetMusic(); expect(audio.diagnostics().activeMetal).toBe(0);
    audio.armor('bucket', false); audio.failure(); expect(audio.diagnostics().activeMetal).toBe(0);
    audio.armor('bucket', false); audio.dispose(); expect(audio.diagnostics().activeMetal).toBe(0); expect(audio.diagnostics().cachedMetal).toBe(0);
  });
});

/**
 * 打完一局回主菜单没有 BGM：根因是音频上下文被浏览器挂起后，
 * setPlaying(true) 里的 syncMusic 会因为 state 不是 running 直接返回，之后再没人唤醒它。
 */
describe('回主菜单后 BGM 能重新起来', () => {
  const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  const game = read('src/game/Game.ts');
  const audio = read('src/game/audio.ts');

  it('menu() 会重新唤醒音频并重启菜单曲', () => {
    const menu = game.slice(game.indexOf('  menu() {'), game.indexOf('  setWeapon('));
    expect(menu).toContain("setMusicMode('menu')");
    expect(menu).toContain('setPlaying(true)');
    expect(menu).toContain('this.audio.unlock()');
  });

  it('setPlaying(true) 与切曲都会在上下文挂起时 resume 并补一次同步', () => {
    const setter = audio.slice(audio.indexOf('setPlaying(playing: boolean)'), audio.indexOf('resetMusic()'));
    expect(setter).toContain('ensureRunning()');
    const ensure = audio.slice(audio.indexOf('private ensureRunning()'), audio.indexOf('private clearMetal()'));
    expect(ensure).toContain('ctx.resume()');
    expect(ensure).toContain('this.syncMusic()');
  });

  it('停止音乐时不再假设 musicBuffer 有值', () => {
    const sync = audio.slice(audio.indexOf('private syncMusic()'), audio.indexOf('private duckMusic()'));
    // 之前写成 this.musicBuffer!.duration：setMusicMode 清空后这里会抛异常，
    // 后面的恢复逻辑整段中断，表现就是回主菜单后没有 BGM。
    expect(sync).not.toContain('this.musicBuffer!.duration');
    expect(sync).toContain('this.musicBuffer?.duration ?? 0');
  });
});

describe('BGM 循环与前后台切换', () => {
  const audio = readFileSync('src/game/audio.ts', 'utf8');
  const game = readFileSync('src/game/Game.ts', 'utf8');

  it('菜单曲循环播放', () => {
    expect(audio).toContain('source.loop = true;');
  });

  it('切到后台不再无条件停音乐，切回来会恢复播放并唤醒上下文', () => {
    // pause() 只有真的进入暂停（对局中）才停音乐。
    expect(game).toContain('// 只有在真的进入暂停时才停音乐');
    expect(game).toContain("if (this.phase === 'playing' || this.phase === 'countdown') {\n      this.audio.setPlaying(false);");
    // 回到前台：非暂停态恢复播放 + 唤醒音频上下文。
    expect(game).toContain('if (this.phase !== \'paused\') this.audio.setPlaying(true);');
    expect(game).toContain('this.audio.wake();');
    expect(audio).toContain('wake() {');
  });
});
