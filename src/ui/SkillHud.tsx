import type { CSSProperties } from 'react';
import { skillName } from '../game/upgrades';
import type { RogueSnapshot } from '../game/rogue';
import type { WeaponId } from '../game/weapons';
import { SkillArt } from './SkillArt';

export function SkillIcon({ weapon, size }: { weapon: WeaponId; size: number }) {
  return <SkillArt weapon={weapon} size={size} />;
}

/**
 * 新手引导箭头：斜向右下指向技能球，来回移动提示玩家点它。
 * 纯装饰，不参与命中判定与无障碍朗读。
 */
function HintArrow() {
  return <span className="skill-hint" aria-hidden="true">
    <svg viewBox="0 0 32 32" fill="currentColor" stroke="var(--comic-ink)" strokeWidth="2.2" strokeLinejoin="round">
      <path d="m3 10 7-7 10 11 6-6 3 21-21-3 6-6Z" />
    </svg>
  </span>;
}

/**
 * 战斗技能：圆形图标 + 环形充能条，图标下方是技能名与剩余/冷却时间。
 * 生效时环条随剩余时间回落，冷却时重新充满；手机端把它当按钮触发技能。
 * hint 为真时（第一次玩、技能就绪）在图标上挂一个提示箭头，点过一次技能后由上层关掉。
 */
export function SkillHud({ state, hint, onActivate }: { state: RogueSnapshot; hint?: boolean; onActivate?: () => void }) {
  const { skill, skillStats: stats, weapon } = state;
  // 以暴制暴让技能真常驻（没有倒计时、不进冷却）；激光穿透把攻击方式换成持续激光，
  // 它不再禁用技能，所以这里只看真实技能状态和升级等级，不自己推「已禁用」。
  const permanent = skill.permanent;
  const laserMode = weapon === 'sniper' && (state.levels.sniper_laser ?? 0) > 0;
  const ready = !permanent && !skill.active && skill.cooldownRemaining <= 0;
  const progress = permanent ? 1
    : skill.active ? skill.remaining / stats.duration
      : ready ? 1 : 1 - skill.cooldownRemaining / stats.cooldown;
  const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  const name = skillName(weapon, state.levels);
  // PC 端在按键上提示操作方式；手机端技能球本身就是按钮，不写“右键”。
  const readyLabel = laserMode ? '按住开火' : onActivate ? '就绪' : '右键使用 · 就绪';
  const status = permanent ? '常驻生效'
    : skill.active ? `剩余 ${skill.remaining.toFixed(1)}s`
      : ready ? readyLabel : `冷却 ${skill.cooldownRemaining.toFixed(1)}s`;
  const label = permanent ? `${name} 常驻生效`
    : name + ' ' + (skill.active ? `生效中 · 剩余 ${skill.remaining.toFixed(1)} 秒` : ready ? '已就绪' : `冷却 ${skill.cooldownRemaining.toFixed(1)} 秒`);
  const body = <>
    <div className="skill-orb">
      <div className="skill-orb-ring" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} />
      <div className="skill-orb-core"><SkillIcon weapon={weapon} size={44} /></div>
      {hint && ready && <HintArrow />}
    </div>
    <span className="skill-name">{name}</span>
    <span className="skill-state">{status}</span>
  </>;
  const className = `skill-hud skill-${weapon} ${permanent || skill.active ? 'active' : ready ? 'ready' : 'cooldown'}`;
  const style = { '--skill-progress': `${percent * 3.6}deg` } as CSSProperties;
  if (onActivate) {
    // 用 pointerdown 而不是 click：按住屏幕/开火时，第二根手指的点击在部分机型上不会派发 click。
    // 也不用 disabled —— 禁用状态的按钮会吞掉触摸，改成 aria-disabled 让游戏自己判断能否生效。
    return <button type="button" className={className + ' is-touch'} style={style} aria-label={label} title={label}
      aria-disabled={!ready}
      onPointerDown={event => {
        event.stopPropagation();
        if (!ready) return;
        event.preventDefault();
        onActivate();
      }}
      onClick={event => { if (event.detail === 0 && ready) onActivate(); }}
      onContextMenu={event => event.preventDefault()}>{body}</button>;
  }
  return <aside className={className} style={style} aria-label={label} title={label}>{body}</aside>;
}
