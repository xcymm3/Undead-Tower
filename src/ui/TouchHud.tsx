import type { GameSnapshot } from '../game/config';
import type { Game } from '../game/Game';
import { SKILLS } from '../game/rogue';
import { WEAPONS } from '../game/weapons';

export function TouchHud({ state, game, tapToShoot }: { state: GameSnapshot; game: Game | null; tapToShoot: boolean }) {
  const { rogue, switching, reloading, reloadQueued, ammo } = state;
  const weapon = rogue?.stats ?? WEAPONS[state.weaponIndex];
  const skill = rogue?.skill;
  const status = skill?.active ? `剩余 ${skill.remaining.toFixed(1)} 秒`
    : skill && skill.cooldownRemaining > 0 ? `冷却 ${Math.ceil(skill.cooldownRemaining)} 秒`
    : rogue ? `持续 ${Number(rogue.skillStats.duration.toFixed(1))} 秒` : '';
  const blocked = skill?.active || (skill?.cooldownRemaining ?? 0) > 0 || switching || (reloading && !(weapon.id === 'rifle' && ammo === 0));

  return <div className="touch-hud">
    <div className="touch-status">第 {rogue?.wave} 波 · 剩余 {rogue?.remaining}{state.nearest !== null && state.nearest < 14 && ' · 敌人逼近'}</div>
    {!tapToShoot && <span className="touch-aim-hint" aria-hidden="true">滑动瞄准</span>}
    <div className="touch-actions">
      {rogue && <button type="button" className="touch-skill" disabled={blocked} onClick={() => game?.useTouchSkill()}>
        {SKILLS[rogue.weapon].name}<small>{status}</small>
      </button>}
      <button type="button" className="touch-fire" aria-label="开火"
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
        }}>开火</button>
      <button type="button" className="touch-reload" aria-label="换弹" onClick={() => game?.reload()}>
        <strong>{skill?.active && weapon.id === 'rifle' ? '∞' : ammo} / {weapon.capacity}</strong>
        <small>{switching ? '切换中' : reloading || reloadQueued ? '装填中' : '换弹'}</small>
      </button>
    </div>
  </div>;
}
