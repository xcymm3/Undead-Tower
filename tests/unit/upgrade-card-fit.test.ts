import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { UPGRADES, upgradePreview, freshLevels, formatMetricValue } from '../../src/game/upgrades';
import type { UpgradeId, WeaponId } from '../../src/game/upgrades';

/**
 * 手机端升级卡片不能出现文字冲出边框。
 *
 * 这里钉的是一条真实故障：手机三列卡片的内容宽只有 80 多像素，
 * 而 `.upgrade-card strong` 曾经写着 `word-break: keep-all`——它的语义是
 * 「中文不在字间断行」。于是一串汉字既放不下一行、又不允许断行，整段直接画到边框外。
 * 字数只是加重因素，真正的开关是这条样式。所以两件事都要守住：
 *   1. 样式必须允许中文断行；
 *   2. 卡片正文不能长到需要很多行（卡片高度有限）。
 */

const mobileCss = readFileSync(resolve(process.cwd(), 'src/ui/mobile-tune.css'), 'utf8');
const summaryRules = (() => {
  // 同一个选择器可能在多处出现（基础样式 + 竖屏覆盖），全部取出再逐条断言。
  const selector = '[data-platform="mobile"] .upgrade-card strong {';
  const blocks: string[] = [];
  let from = 0;
  while (true) {
    const start = mobileCss.indexOf(selector, from);
    if (start < 0) break;
    const end = mobileCss.indexOf('}', start);
    blocks.push(mobileCss.slice(start, end).replace(/\/\*[\s\S]*?\*\//g, ''));
    from = end;
  }
  expect(blocks.length, '未找到手机端卡片正文样式，选择器可能已被改写').toBeGreaterThan(0);
  return blocks;
})();

/** 手机竖屏三列卡片的可用内容宽度（390 CSS px 机型）。 */
function cardContentWidth(screen: number) {
  const edge = 12, framePad = 10, gap = 8, cardPad = 10, border = 3;
  const card = (screen - 2 * edge - 2 * framePad - 2 * gap) / 3;
  return card - 2 * cardPad - 2 * border;
}

describe('手机端升级卡片文字不冲出边框', () => {
  it('卡片正文允许中文断行（不能是 keep-all）', () => {
    // keep-all 禁止 CJK 断行，长串汉字会整段溢出新边界。
    for (const rule of summaryRules) expect(rule).not.toContain('keep-all');
    // 至少要有一处显式声明断行，且所有同选择器的声明都不能反过来禁掉它。
    expect(summaryRules.some(rule => /overflow-wrap:\s*(break-word|anywhere)/.test(rule))).toBe(true);
  });

  it('卡片正文最长的内容在竖屏三列卡片里不超过 8 行', () => {
    const width = cardContentWidth(390);
    const fontSize = 15, lineUnit = width / fontSize;
    const base = freshLevels();
    const worst: { name: string; text: string; lines: number }[] = [];
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      const weapon = (UPGRADES[id].weapon ?? 'pistol') as WeaponId;
      for (const level of [0, 1, 2]) {
        const levels = { ...base, [id]: level } as typeof base;
        let metrics: ReturnType<typeof upgradePreview> = [];
        try { metrics = upgradePreview(weapon, levels, id, 'common'); } catch { continue; }
        const text = metrics.length
          ? metrics.map(m => `${m.label} ${formatMetricValue(m.before, m.digits)} → ${formatMetricValue(m.after, m.digits)}${m.unit}`).join(' / ')
          : UPGRADES[id].detail;
        // 汉字按 1 个字号宽，ASCII 按 0.55 个字号宽估算。
        const units = [...text].reduce((n, c) => n + (/[\x00-\x7F]/.test(c) ? .55 : 1), 0);
        worst.push({ name: UPGRADES[id].name, text, lines: Math.ceil(units / lineUnit) });
      }
    }
    worst.sort((a, b) => b.lines - a.lines);
    const longest = worst[0];
    // 卡片高度足够放 8 行（13px×1.5 行高 ≈ 20px，8 行 160px，卡片可用高度约 300px+）。
    expect(longest.lines, `最长的一条：${longest.name}「${longest.text}」占 ${longest.lines} 行`).toBeLessThanOrEqual(8);
  });

  it('数值标签足够短，单个标签不独占多行', () => {
    const width = cardContentWidth(390);
    const fontSize = 15, perLine = width / fontSize;
    const labels = new Set<string>();
    const base = freshLevels();
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      const weapon = (UPGRADES[id].weapon ?? 'pistol') as WeaponId;
      for (const level of [0, 1]) {
        const levels = { ...base, [id]: level } as typeof base;
        try { upgradePreview(weapon, levels, id, 'common').forEach(m => labels.add(m.label)); } catch { /* 跳过非本武器 */ }
      }
    }
    expect(labels.size, '没有采到任何标签').toBeGreaterThan(0);
    for (const label of labels) {
      expect([...label].length, `标签「${label}」有 ${[...label].length} 个字，超过一行的 ${Math.floor(perLine)} 字`).toBeLessThanOrEqual(Math.floor(perLine) + 1);
    }
  });
});

/**
 * 手机横屏（844×390）三列卡片：每列只有 250px 宽，「激光穿透」这类 70 多字的
 * 专属说明要占 4–5 行，而卡片本身只有实测 228px 高。
 *
 * 这里钉两条：横屏的那组字号/图标不能再被文件末尾的「放大一档」盖掉，
 * 以及最长说明按当前字号估算后必须仍落在 228px 以内。
 */
describe('手机横屏升级卡片放得下', () => {
  /** 横屏生效的那组尺寸：与 mobile-tune.css 的 landscape 段保持一致。 */
  const layout = {
    padding: 8, gap: 4, indexFont: 11, indexLine: 1.2,
    badge: 40, titleFont: 16, titleLine: 1.2,
    bodyFont: 12, bodyLine: 1.42, bodyPadTop: 5,
    // 844 宽减去左右安全边、左侧额外的 26px、frame 内边距与两列间距后，单卡内容宽的下限。
    contentWidth: 224,
  };
  /** qa:upgrade-fit 在 844×390 下读到的卡片实际高度。 */
  const CARD_HEIGHT = 228;

  const textUnits = (text: string) => [...text].reduce((n, c) => n + (/[\x00-\x7F]/.test(c) ? .55 : 1), 0);
  const lines = (text: string) => Math.ceil(textUnits(text) / (layout.contentWidth / layout.bodyFont));
  const height = (text: string, metricLines = 0) =>
    layout.padding * 2
    + layout.indexFont * layout.indexLine + layout.gap
    + Math.max(layout.badge, layout.titleFont * layout.titleLine) + layout.gap
    + layout.bodyPadTop
    + (lines(text) + metricLines) * layout.bodyFont * layout.bodyLine;

  it('最长说明按横屏字号估算后仍在卡片高度以内', () => {
    const base = freshLevels();
    const worst: { name: string; height: number; lines: number }[] = [];
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      if (!UPGRADES[id].detail) continue;
      const weapon = (UPGRADES[id].weapon ?? 'pistol') as WeaponId;
      let metricLines = 0;
      try {
        const metrics = upgradePreview(weapon, { ...base, [id]: 0 } as typeof base, id, 'common');
        metricLines = metrics.length;
      } catch { metricLines = 0; }
      worst.push({ name: UPGRADES[id].name, height: height(UPGRADES[id].detail, metricLines), lines: lines(UPGRADES[id].detail) });
    }
    worst.sort((a, b) => b.height - a.height);
    const longest = worst[0];
    // 留 8px 余量：估算按最窄内容宽算，实际只会更矮。
    expect(longest.height, `最高的一张：${longest.name}，${longest.lines} 行，估算 ${Math.round(longest.height)}px / 可用 ${CARD_HEIGHT}px`)
      .toBeLessThanOrEqual(CARD_HEIGHT - 8);
  });

  it('横屏的放大字号被限定在竖屏，不会反过来盖掉横屏那组', () => {
    // 之前就是这条没加容器查询：文件末尾的 22px 把横屏的紧凑值全部覆盖，卡片溢出 41–47px。
    const marker = '[data-platform="mobile"] .upgrade-card h3 { font-size: 22px; }';
    const at = mobileCss.indexOf(marker);
    expect(at, '没有找到竖屏那组放大规则').toBeGreaterThan(0);
    const before = mobileCss.slice(0, at);
    const containerAt = before.lastIndexOf('@container');
    const head = before.slice(containerAt, before.indexOf(')', containerAt) + 1);
    expect(head).toContain('portrait');
    expect(head).not.toContain('landscape');
  });

  it('横屏那组尺寸确实写进了 landscape 段', () => {
    // 文件里不止一个 landscape 块，按「40px 徽章」这条去定位它所在的容器查询。
    const at = mobileCss.indexOf('upgrade-badge { width: 40px !important');
    expect(at, '没有找到横屏的徽章尺寸').toBeGreaterThan(0);
    for (const snippet of ['.upgrade-card h3 { font-size: 16px;', '.upgrade-card strong { font-size: 12px;']) {
      const found = mobileCss.indexOf(snippet);
      expect(found, `没有找到「${snippet}」`).toBeGreaterThan(0);
      const before = mobileCss.slice(0, found);
      const containerAt = before.lastIndexOf('@container');
      const head = before.slice(containerAt, before.indexOf(')', containerAt) + 1);
      expect(head, `「${snippet}」不在 landscape 容器查询里`).toContain('landscape');
    }
  });
});
