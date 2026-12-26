/**
 * 生命条：屏幕左下一条连续血条，长度就是当前生命占上限的比例。
 *
 * 早先是五格血条，但生命上限会被天赋与体魄类升级抬高，五格固定刻度就对不上了；
 * 改成一条连续填充，上限变化时只是「同样长度代表更多血」，读数始终直观。
 * 血量归零才结束本局，所以它必须在整场战斗里常驻可见。
 */
export function HealthPanel({ health, maxHealth }: { health: number; maxHealth: number }) {
  const ratio = Math.max(0, Math.min(1, health / Math.max(1, maxHealth)));
  return <div className={`health-panel ${ratio <= .4 ? 'is-low' : ''}`} aria-label="生命值">
    <svg className="health-emblem" viewBox="0 0 44 48" aria-hidden="true" strokeLinejoin="round">
      <path d="M22 2 41 8v13q0 13-19 25Q3 34 3 21V8Z" fill="currentColor" stroke="var(--comic-ink)" strokeWidth="3" />
      <path d="m22 6 15 5v9L22 36Z" fill="#fff" opacity=".36" />
      <path d="M18 11h8v7h7v8h-7v7h-8v-7h-7v-8h7z" fill="var(--comic-ink)" />
    </svg>
    <div className="health-head">
      <span>生命</span>
      <b data-testid="health">{Math.round(health)}<i>/{Math.round(maxHealth)}</i></b>
    </div>
    <div className="health-pips" role="progressbar" aria-label="剩余生命" aria-valuemin={0} aria-valuemax={Math.round(maxHealth)} aria-valuenow={Math.round(health)}>
      <i><em style={{ width: `${ratio * 100}%` }} /></i>
    </div>
  </div>;
}
