import type { GameSnapshot } from '../game/config';
import type { Game } from '../game/Game';
import { WEAPONS } from '../game/weapons';
import { KillCounter } from './KillCounter';

/**
 * 手机端触屏控件：左上战况、右上暂停、右下开火与换弹；技能球由 SkillHud 复用 PC 样式。
 * 设置入口收在暂停菜单里，顶部只留一颗暂停按钮。
 *
 * captionOnly：开局字幕期间已经在开火，此时只挂一颗开火键，其余控件等字幕结束再出现。
 */
export function TouchHud({ state, game, captionOnly = false }: { state: GameSnapshot; game: Game | null; tapToShoot?: boolean; captionOnly?: boolean }) {
  const { rogue, switching, reloading, reloadQueued } = state;
  const weapon = rogue?.stats ?? WEAPONS[state.weaponIndex];
  const skill = rogue?.skill;

  const fireButton = <button type="button" className="touch-fire" aria-label="开火"
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      game?.pressTouchFire(event.pointerId);
    }}
    onPointerUp={event => game?.releaseTouchFire(event.pointerId)}
    onPointerCancel={event => game?.releaseTouchFire(event.pointerId)}
    onLostPointerCapture={event => game?.releaseTouchFire(event.pointerId)}
    onClick={event => {
      if (event.detail === 0) {
        game?.pressTouchFire(-1);
        game?.releaseTouchFire(-1);
      }
    }}>
      <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3">
        <circle cx="16" cy="16" r="11" />
        <path d="M16 0v9m0 14v9M0 16h9m14 0h9" />
        <circle cx="16" cy="16" r="2" fill="currentColor" />
      </svg>
      开火
    </button>;

  if (captionOnly) {
    return <div className="touch-hud">
      <div className="touch-actions">{fireButton}</div>
    </div>;
  }

  return <div className="touch-hud">
    <div className="touch-tools">
      <button type="button" className="touch-tool touch-pause" aria-label="暂停游戏" onClick={() => game?.pause()}><span aria-hidden="true" /></button>
    </div>
    <div className="touch-status">
      <b>第 {rogue?.wave} 波</b>
      <span>剩余 {rogue?.remaining ?? state.alive}</span>
      {state.nearest !== null && state.nearest < 14 && <em>敌人逼近</em>}
    </div>
    {/* 手机端将击杀数并排放在顶部，保留底部拖动区。 */}
    <KillCounter kills={state.kills} onMilestone={() => game?.killThud()} />
    {/* 换弹紧邻弹药读数。 */}
    <div className="touch-side">
      <button type="button" className="touch-reload" aria-label="换弹"
        onPointerDown={event => { event.stopPropagation(); event.preventDefault(); game?.reload(); }}
        onClick={event => { if (event.detail === 0) game?.reload(); }}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 11a8 8 0 1 0-.7 5M20 4v7h-7" />
        </svg>
        <strong>{reloading || reloadQueued ? '装填中' : '换弹'}</strong>
        <small>{switching ? '切换中' : reloading || reloadQueued ? '装填中' : skill?.infiniteAmmo === true ? '弹药超载' : 'R'}</small>
      </button>
    </div>
    <div className="touch-actions">{fireButton}</div>
  </div>;
}
