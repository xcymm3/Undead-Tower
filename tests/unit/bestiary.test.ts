import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BESTIARY_KEY, bestiaryEntry, mergeBestiary, readBestiary } from '../../src/game/bestiary';
import { ENEMY_INTEL, waveCounts, waveIntel } from '../../src/game/rogue';
import { BESTIARY_KINDS, BOSS_DANCE_TIME, BOSS_WAVE_INTERVAL, ENEMY_RULES, ZOMBIE_KINDS, ZOMBIE_TYPES, type ZombieKind } from '../../src/game/config';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
}

describe('机器人图鉴', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); });

  it('没有记录时保持空列表，只解锁真正遭遇过的种类', () => {
    expect(readBestiary()).toEqual([]);
    expect(mergeBestiary(['charger'])).toEqual(['charger']);
    expect(readBestiary()).toEqual(['charger']);
    expect(mergeBestiary(['charger', 'giant'])).toEqual(['giant', 'charger']);
  });

  it('按固定顺序输出、忽略未知种类并合并旧记录', () => {
    mergeBestiary(['berserker', 'normal', 'shield' as ZombieKind]);
    const seen = mergeBestiary(['cone']);
    expect(seen).toEqual(ZOMBIE_KINDS.filter(kind => ['normal', 'cone', 'berserker'].includes(kind)));
    expect(JSON.parse(localStorage.getItem(BESTIARY_KEY)!)).toEqual(seen);
  });

  it('存储损坏或不可写时不影响本局记录', () => {
    localStorage.setItem(BESTIARY_KEY, '{not json');
    expect(readBestiary()).toEqual([]);
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('quota'); },
      removeItem: () => undefined, clear: () => undefined, key: () => null, length: 0,
    });
    expect(mergeBestiary(['wizard'])).toEqual(['wizard']);
  });

  it('条目数值直接取配置，熔核狂战机说明跟随当前阈值', () => {
    const giant = bestiaryEntry('giant');
    expect(giant).toMatchObject({ label: ZOMBIE_TYPES.giant.label, health: 3500, armor: 1000, wave: 7 });
    expect(giant.note.length).toBeGreaterThan(0);
    expect(bestiaryEntry('berserker').note).toContain('50%');
    expect(bestiaryEntry('charger').note).toContain('5 秒硬直');
  });

  it('机器人沿用旧存档里的种类，图鉴与波次提示使用同一名称', () => {
    localStorage.setItem(BESTIARY_KEY, JSON.stringify([
      'normal', 'cone', 'bucket', 'football', 'giant', 'wizard', 'charger', 'howler', 'berserker', 'sniper', 'dancer',
    ]));
    const entries = readBestiary().map(bestiaryEntry);
    expect(entries.map(entry => entry.label)).toEqual([
      '双足机', '锥盾卫兵', '重装履带机', '疾跑突击机', '堡垒巨械', '相位跃迁机',
      '涡轮冲锋机', '声波指挥机', '熔核狂战机', '轨道狙击机', '节拍主宰',
    ]);
    for (const entry of entries) {
      const intel = ENEMY_INTEL[entry.kind];
      if (!intel) continue;
      expect(waveIntel(entry.wave)).toContain(intel.tip);
      expect(intel.tip).toContain(entry.label);
    }
    expect(bestiaryEntry('bucket').note).toContain('护甲耗尽后变成双足机');
    expect(bestiaryEntry('cone').note).toContain('护甲耗尽后变成双足机');
    expect(bestiaryEntry('dancer').note).toContain('10 台重装履带机');
    expect(bestiaryEntry('dancer').note).toContain(`无敌 ${BOSS_DANCE_TIME} 秒`);
    expect(bestiaryEntry('sniper').note).toContain(`当前波数 × ${ENEMY_RULES.sniper.damagePerWave}`);
    expect(waveIntel(bestiaryEntry('football').wave).join()).toContain('双足机');
  });

  it('图鉴的登场波次与波表逐条对齐，图鉴保留十一类敌人', () => {
    // 直接扫波表求每种敌人的首次出现波，然后和图鉴条目比对。
    // 节拍主宰不走波表，每 10 波单独投放。
    for (const kind of ZOMBIE_KINDS) {
      if (kind === 'dancer') continue;
      let debut = 0;
      for (let wave = 1; wave <= 40 && !debut; wave++) if (waveCounts(wave)[kind] > 0) debut = wave;
      expect(bestiaryEntry(kind).wave).toBe(debut);
    }
    expect(bestiaryEntry('dancer').wave).toBe(BOSS_WAVE_INTERVAL);
    // 首领的生命随波数变化，图鉴只留问号，不写死数字也不算公式。
    expect(bestiaryEntry('dancer').healthText).toBe('？？？');
    // 其余条目只写生命值本身：护甲既不单列，也不在生命后面加括号。
    expect(bestiaryEntry('normal').healthText).toBe(String(ZOMBIE_TYPES.normal.health));
    expect(bestiaryEntry('cone').healthText).toBe(String(ZOMBIE_TYPES.cone.health));
    expect(bestiaryEntry('giant').healthText).toBe(String(ZOMBIE_TYPES.giant.health));
    expect(bestiaryEntry('giant').healthText).not.toContain('护甲');
    // 图鉴与出战机型一一对应，包括只作为 Boss 投放的节拍主宰。
    expect(BESTIARY_KINDS).toHaveLength(11);
    expect(mergeBestiary(['normal'])).toEqual(['normal']);
  });
});
