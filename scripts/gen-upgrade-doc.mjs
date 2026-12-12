#!/usr/bin/env node
/**
 * 从 configs/upgrades.json 生成「升级一览」Markdown。
 *
 * 分组顺序固定为：步枪 / 栓动狙击枪 / 左轮手枪 / 半自动手枪 / P90 冲锋枪 / 通用。
 * 每条形如「名称：效果，品质传奇」；技能类加 [技能] 前缀。
 * 通用升级的 rarity 为空，表示品质在三选一时随机，文档里如实写出来。
 *
 * 用法：node scripts/gen-upgrade-doc.mjs [输出路径]
 */
import { readFileSync, writeFileSync } from 'node:fs';

const source = 'configs/upgrades.json';
const target = process.argv[2] ?? 'SPEC/plan/升级一览.md';

const data = JSON.parse(readFileSync(source, 'utf8'));
const definitions = data.definitions;


const WEAPON_ORDER = [
  ['rifle', '步枪'],
  ['sniper', '栓动狙击枪'],
  ['revolver', '左轮手枪'],
  ['pistol', '半自动手枪'],
  ['p90', 'P90 冲锋枪'],
  ['', '通用'],
];

/**
 * 品质判定必须和游戏一致：专属的品质由「等级上限」推导（能升到 2 级以上 = 传奇，
 * 只能升一级 = 神话），配置里的 rarity 字段不参与；通用只有 legendary 是固定档。
 * 直接读配置的 rarity 会把杀戮时刻这类 3 级专属错写成史诗。
 */
const qualityOf = (definition) => {
  if (definition.weapon) return definition.max > 1 || definition.max < 0 ? '传奇' : '神话';
  if (definition.rarity === 'legendary') return '传奇';
  // 没有固定品质：三选一时按权重滚成普通 / 稀有 / 史诗。
  return '随机（普通 / 稀有 / 史诗）';
};

/** 分组标题里的品质统计，和上面同一套判定，避免标题与逐条标注各算各的。 */
const qualityCounts = (items) => {
  const counts = { 传奇: 0, 神话: 0, 随机: 0 };
  for (const item of items) {
    const quality = qualityOf(item);
    if (quality === '传奇') counts.传奇 += 1;
    else if (quality === '神话') counts.神话 += 1;
    else counts.随机 += 1;
  }
  return counts;
};

// JSON 的 skill 字段表示「非纯数值类升级」，其中不少是被动（浴血奋战、强健体魄）。
// 文档只给真正涉及技能的条目加 [技能] 前缀，避免把被动写成技能。
const isSkill = (definition) => Boolean(definition.skill) && /技能/.test(definition.detail);

const line = (definition) => {
  const prefix = isSkill(definition) ? '[技能]' : '';
  // 原文自带句号，拼「，品质X」前先去掉，避免出现「。，」。
  const detail = definition.detail.replace(/。$/, '');
  return `${prefix}${definition.name}：${detail}，品质${qualityOf(definition)}`;
};

const sections = [];
let total = 0;

for (const [weapon, label] of WEAPON_ORDER) {
  const items = Object.values(definitions).filter(definition => (definition.weapon ?? '') === weapon);
  if (items.length === 0) continue;
  total += items.length;
  const counts = qualityCounts(items);
  const summary = weapon
    ? ` · 传奇 ${counts['传奇']} · 神话 ${counts['神话']}`
    : ` · 固定传奇 ${counts['传奇']} · 随机 ${counts['随机']}`;
  sections.push(
    `## ${label}（${items.length} 条${summary}）\n\n`
    + items.map(line).join('\n'),
  );
}

// 通用升级的数值随品质浮动（卡面只给「当前 → 升级后」），这里补一张基础值表方便核对。
const GENERIC_BASE = [
  ['强装药', '基础伤害 +20%/级'],
  ['轻快扳机', '射速 +20%/级'],
  ['扩容弹匣', '弹匣容量 +20%/级'],
  ['快速装填', '装填速度 +20%/级'],
  ['致命概率', '暴击率 +10 个百分点/级（上限 10 级）'],
  ['致命冲击', '暴击伤害 +50%/级'],
  ['持久战术', '技能持续 +25%/级'],
  ['快速整备', '技能冷却 ÷1.2/级（约 −16.7%）'],
  ['蓄势待发', '满匣换弹后下一匣伤害 +40%/级'],
  ['燃烧之魂', '燃烧 3 秒，每秒按最大生命 6.67%/级掉血，每秒封顶 30%'],
  ['纯净射击', '伤害 +33.33%/级，每次用技能后失效 20 秒'],
  ['强健体魄', '生命上限 +33.33%/级'],
  ['强力射击', '每 10 点生命 +0.67%/级'],
  ['趁热打铁', '对燃烧目标伤害 +66.67%/级'],
  ['浴血奋战', '每次射击失去 1 点生命，暴击倍数 ×2（固定传奇）'],
  ['不屈不挠', '满血复活，成功率 100% → 75% → 50% → 25% → 0（固定传奇）'],
  ['非人体魄', '生命上限 ×2（固定传奇）'],
  ['烧尽一切', '燃烧每秒伤害 ×2（固定传奇）'],
];
const genericTable = '## 通用升级的基础数值\n\n'
  + '> 这些数值按「每级」计，实际生效等级会含品质带来的额外等级，所以卡面只显示当前 → 升级后。\n\n'
  + '| 升级 | 基础数值 |\n|---|---|\n'
  + GENERIC_BASE.map(([name, value]) => `| ${name} | ${value} |`).join('\n');

const ZONES = `## 伤害乘区（实现口径）

\`\`\`
单发伤害 = 面板
         × 爆头（×2；倾泻火力 ×7）
         × 暴击（×1.5 起，超载暴击再 ×2）
         × 通用技能乘区（多个相加）
         × 特殊技能乘区（多个相乘）
         × 特殊减伤
         + 闪电（惩戒降临 5% 最大生命；雷霆领域 500 点 + 20% 最大生命；双重闪电让落雷伤害翻倍）

面板 = 基础伤害 × (1 + 20%×强装药 + 80%×重型弹芯 / 150%×重径枪管) × (1 + 5%×天赋伤害) × 死神之枪倍率（仅左轮）
\`\`\`

| 乘区 | 包含 | 规则 |
|---|---|---|
| 通用技能 | 纯净射击、蓄势待发、强力射击、趁热打铁 | 加成相加：\`1 + 33.33% + 40% + …\` |
| 特殊技能 | 杀戮时刻、穿心射击、白洞吞噬、狂风骤雨、冰雪之怒、越战越勇 | 倍率相乘：\`3.0 × 1.5 × …\` |
| 特殊减伤 | 以暴制暴 | 每多穿一个目标 ×0.5 |

激光（狙击）走另一条链，但共用面板与通用乘区：

\`\`\`
每 0.1 秒 = 面板 × 形态占比（20% / 100%）× (1 + 100%×纳米科技) × 通用技能乘区 × 燃烧增伤
\`\`\`

### 不属于单发乘区的升级

- **连锁反应 / 战争之王 / 爆燃弹药**：决定爆炸的触发概率、半径与爆炸伤害（爆炸伤害基于单发，不额外乘单发倍率）。
- **黑洞吞噬**：攻速，不是伤害。
- **极寒领域 / 冰雪蔓延**：控制（冰冻 / 减速），本身不产生伤害；**冰冻三尺**是「新冻结时触发」的爆发伤害，按最大生命百分比结算，不走单发乘区。
- **百步穿杨 / 激光穿透 / 纳米科技**：激光形态的倍率（见上）。
- **无限狙杀**：弹药回复。
- **致命锁定 / 浴血奋战 / 超载暴击**：暴击率与暴击倍率，属于「暴击」乘区；**最终正义**是换弹后窗口内必定暴击，只抬暴击倍率。
- **强健体魄 / 非人体魄**：生命上限。
- **不屈不挠**：满血复活。
- **燃烧之魂 / 烧尽一切**：燃烧的持续伤害。
- **惩戒降临 / 雷霆领域 / 双重闪电**：闪电附加伤害。
- **重型弹芯 / 重径枪管 / 强装药 / 死神之枪**：面板。`;

const doc = `# 升级一览

共 ${total} 条：武器专属 ${Object.values(definitions).filter(d => d.weapon).length} 条，通用 ${Object.values(definitions).filter(d => !d.weapon).length} 条。

品质说明：专属升级的品质由等级上限决定——能升到 2 级以上的是传奇，只能升一级的是神话（配置文件里专属条目的 rarity 字段不参与判定，卡面只按等级上限算）；通用升级里少数固定为传奇，其余在三选一时按普通 / 稀有 / 史诗的权重滚出品质。

标注说明：[技能] 表示该条与技能联动（技能期间生效、改变技能持续或冷却等），其余为常驻效果。

${sections.join('\n\n')}

${genericTable}

${ZONES}
`;

writeFileSync(target, doc);
console.log(`已生成 ${target}（${total} 条）`);
