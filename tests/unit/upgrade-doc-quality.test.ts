import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import upgradeData from '../../configs/upgrades.json';
import { UPGRADE_IDS, UPGRADES, upgradeRarity, isExclusive } from '../../src/game/upgrades';

/**
 * 文档里的品质曾经整套写反（说「只能升一级的是传奇、能升多级的是史诗」），
 * 与升级一览的分组统计也不一致。这里直接读游戏用的 upgradeRarity 反查文档，
 * 不把品质规则复制进测试，避免以后实现改了、文档和测试一起错。
 */
const doc = readFileSync(resolve(process.cwd(), 'SPEC/plan/升级一览.md'), 'utf8');
const lines = doc.split('\n');

const qualityText = (id: (typeof UPGRADE_IDS)[number]) => {
  const rarity = upgradeRarity(id);
  if (rarity === 'legendary') return '品质传奇';
  if (rarity === 'mythic') return '品质神话';
  if (rarity === 'epic') return '品质史诗';
  if (rarity === 'rare') return '品质稀有';
  if (rarity === 'common') return '品质普通';
  return '品质随机（普通 / 稀有 / 史诗）';
};

const WEAPON_GROUPS = [
  ['rifle', '步枪'],
  ['sniper', '栓动狙击枪'],
  ['revolver', '左轮手枪'],
  ['pistol', '半自动手枪'],
  ['p90', 'P90 冲锋枪'],
] as const;

describe('升级一览：品质标注与实现一致', () => {
  it('品质说明按等级上限判定，不再写成配置字段直读', () => {
    expect(doc).toContain('专属升级的品质由等级上限决定');
    expect(doc).toContain('只能升一级的是神话');
    expect(doc).toContain('rarity 字段不参与判定');
  });

  it.each(UPGRADE_IDS)('%s 的文档品质等于游戏内品质', (id) => {
    const name = UPGRADES[id].name;
    const row = lines.find(line => line.includes(`${name}：`));
    expect(row, `文档里没有「${name}」这一条`).toBeDefined();
    expect(row).toContain(qualityText(id));
  });

  it.each(WEAPON_GROUPS)('%s 分组的标题统计与逐条品质一致', (weapon, label) => {
    const ids = UPGRADE_IDS.filter(id => (UPGRADES[id].weapon ?? '') === weapon);
    const legendary = ids.filter(id => upgradeRarity(id) === 'legendary').length;
    const mythic = ids.filter(id => upgradeRarity(id) === 'mythic').length;
    const header = lines.find(line => line.startsWith(`## ${label}（`) && line.includes(' 条'));
    expect(header).toContain(`${ids.length} 条`);
    expect(header).toContain(`传奇 ${legendary}`);
    expect(header).toContain(`神话 ${mythic}`);
  });

  it('通用分组统计固定传奇与随机品质', () => {
    const ids = UPGRADE_IDS.filter(id => !isExclusive(id));
    const legendary = ids.filter(id => upgradeRarity(id) === 'legendary').length;
    const random = ids.length - legendary;
    const header = lines.find(line => line.startsWith('## 通用（') && line.includes(' 条'));
    expect(header).toContain(`固定传奇 ${legendary}`);
    expect(header).toContain(`随机 ${random}`);
  });

  it('文档覆盖配置里的全部升级', () => {
    const names = Object.values(upgradeData.definitions).map(item => item.name);
    for (const name of names) expect(lines.some(line => line.includes(`${name}：`))).toBe(true);
  });
});
