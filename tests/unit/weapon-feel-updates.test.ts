import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_WEAPON, WEAPONS, WEAPON_IDS } from '../../src/game/weapons';
import { RARITIES, freshLevels, upgradePreview, weaponStats } from '../../src/game/upgrades';
import { projectileCount, stormPitch, targetLimitFor } from '../../src/game/combat';
import data from '../../configs/upgrades.json';
import { GameAudio } from '../../src/game/audio';

afterEach(() => vi.unstubAllGlobals());

describe('本轮数值与机制改动', () => {
  it('品质倍率改为 普通 150% / 稀有 200% / 史诗 250% / 传奇 300% / 神话 350%', () => {
    expect(RARITIES.common.multiplier).toBe(1.5);
    expect(RARITIES.rare.multiplier).toBe(2);
    expect(RARITIES.epic.multiplier).toBe(2.5);
    expect(RARITIES.legendary.multiplier).toBe(3);
    expect(RARITIES.mythic.multiplier).toBe(3.5);
    // 普通升级只允许普通/稀有/史诗，传奇与神话的抽取权重为 0（只由专属使用）。
    expect(Object.values(RARITIES).map(r => r.weight)).toEqual([55, 25, 20, 0, 0]);
    // 图鉴与卡片读同一份数据：普通品质 = 1 级 + 0.5 级加成 = 1.5 级，伤害 +30%。
    const damage = (rarity: 'common' | 'legendary' | 'mythic') =>
      upgradePreview('rifle', freshLevels(), 'damage', rarity).find(metric => metric.label === '伤害')!;
    expect(damage('common').after / damage('common').before - 1).toBeCloseTo(.3);
    expect(damage('legendary').after / damage('legendary').before - 1).toBeCloseTo(.6);
    // 神话（3.5 倍）= 1 级 + 2.5 级加成，伤害 +70%。
    expect(damage('mythic').after / damage('mythic').before - 1).toBeCloseTo(.7);
  });

  it('初始选中武器是步枪', () => {
    expect(DEFAULT_WEAPON).toBe('rifle');
    expect(WEAPON_IDS[0]).toBe('rifle');
    expect(WEAPONS[0].id).toBe('rifle');
  });

  it('死神之枪弹容锁定为 1，主弹道一枪一个', () => {
    const base = weaponStats('revolver', freshLevels());
    const reaper = weaponStats('revolver', { ...freshLevels(), revolver_reaper: 1 });
    expect(base.capacity).toBeGreaterThan(1);
    expect(reaper.capacity).toBe(1);
    // 额外 3 发是独立索敌的子弹，不走同一条射线。
    expect(targetLimitFor('revolver', false)).toBe(1);
    // 其他武器不受影响；狙击技能期间仍是无限穿透。
    expect(targetLimitFor('sniper', true)).toBe(Infinity);
    expect(targetLimitFor('rifle', true)).toBe(1);
  });

  it('倾泻火力把一次扣扳机变成四发子弹（四把枪各打一发）', () => {
    const levels = { ...freshLevels(), pistol_barrage: 1 };
    expect(projectileCount('pistol', true, levels)).toBe(4);
    // 没有技能、没有这条升级、或换别的枪都只有一发。
    expect(projectileCount('pistol', false, levels)).toBe(1);
    expect(projectileCount('pistol', true, freshLevels())).toBe(1);
    expect(projectileCount('revolver', true, levels)).toBe(1);
  });

  it('狂风骤雨的枪声随同一目标连击逐发变尖，并有上限', () => {
    expect(stormPitch(0, 8)).toBe(1);
    expect(stormPitch(1, 0)).toBe(1);
    expect(stormPitch(1, 1)).toBeCloseTo(1.08);
    expect(stormPitch(1, 2)).toBeGreaterThan(stormPitch(1, 1));
    expect(stormPitch(1, 5)).toBeGreaterThan(stormPitch(1, 4));
    expect(stormPitch(1, 999)).toBeCloseTo(2.2);
  });

  it('技能说明只写玩法，不带音效与配色这类制作备注', () => {
    const definitions = data.definitions as Record<string, { detail: string }>;
    const productionNotes = /咔哒|枪声|音效|声音|红光|由红转金|弹道变红/;
    for (const [id, definition] of Object.entries(definitions)) {
      expect(productionNotes.test(definition.detail), `${id} 的技能说明混入了表现备注：${definition.detail}`).toBe(false);
    }
    // 删掉表现备注的同时，机制与关键数值必须写清楚。
    expect(definitions.rifle_endless.detail).toContain('+0.1 秒');
    expect(definitions.p90_storm.detail).toContain('+5%');
    expect(definitions.revolver_justice.detail).toContain('换弹后 2 秒内');
    expect(definitions.revolver_reaper.detail).toContain('额外击中三名敌人');
    expect(definitions.pistol_barrage.detail).toContain('四枪');
  });

  it('图鉴里死神之枪与最终正义的收益和实际公式一致', () => {
    // 死神之枪：伤害 ×4（+300%）、弹容锁 1、额外命中 3 个；不再锁暴击。
    expect(upgradePreview('revolver', freshLevels(), 'revolver_reaper')).toEqual([
      { label: '伤害', before: 180, after: 720, digits: 1, unit: '' },
      { label: '弹容', before: 6, after: 1, digits: 0, unit: '发' },
      { label: '额外索敌', before: 0, after: 3, digits: 0, unit: '个' },
    ]);
    expect(upgradePreview('revolver', freshLevels(), 'revolver_justice')).toEqual([
      { label: '窗口暴击倍率', before: 1.5, after: 3.5, digits: 1, unit: '倍' },
    ]);
  });
});

/** 与 audio.test.ts 相同的最小 AudioContext 替身：只记录节点参数，不真正出声。 */
function setupAudio() {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) });
  const makeNode = () => ({ onended: null as (() => void) | null, buffer: null as unknown, playbackRate: { value: 1 }, gain: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() }, frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn((target: unknown) => target), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
  const nodes: ReturnType<typeof makeNode>[] = [];
  function node() { const value = makeNode(); nodes.push(value); return value; }
  vi.stubGlobal('AudioContext', class {
    state = 'running'; currentTime = 0; sampleRate = 100; destination = {};
    createGain = node; createOscillator = node; createBiquadFilter = node; createBufferSource = node;
    createBuffer(_channels: number, length: number, rate: number) { const samples = new Float32Array(length); return { getChannelData: () => samples, duration: length / rate }; }
    close() { return Promise.resolve(); }
  });
  return nodes;
}

describe('枪声与「咔」音效', () => {
  it('枪声音高倍率直接抬高振荡器频率', () => {
    const nodes = setupAudio();
    const audio = new GameAudio();
    audio.unlock();
    audio.shot('p90', 1);
    audio.shot('p90', 1.5);
    const frequencies = nodes.map(node => node.frequency.setValueAtTime.mock.calls[0]?.[0]).filter((value): value is number => typeof value === 'number');
    expect(frequencies).toContain(140);
    expect(frequencies).toContain(210);
  });

  it('「咔」每调用一次记一次，静音时不生成音源', () => {
    const nodes = setupAudio();
    const audio = new GameAudio();
    audio.unlock();
    const before = nodes.length;
    audio.click();
    expect(audio.diagnostics().clickCues).toBe(1);
    expect(nodes.length).toBeGreaterThan(before);
    audio.click();
    expect(audio.diagnostics().clickCues).toBe(2);
    audio.enabled = false;
    const muted = nodes.length;
    audio.click();
    expect(nodes).toHaveLength(muted);
    expect(audio.diagnostics().clickCues).toBe(2);
  });
});
