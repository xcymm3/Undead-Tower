/** 一次开火里的命中汇总：HUD 只用它决定准星命中标记、爆头收线与暴击提示音。 */
export interface HitPopup {
  /** 暴击率带来的暴击（不是爆头）。 */
  critical: boolean;
  /** 超载暴击：暴击率超过 100% 后额外抽中的那一次，准星用红色而不是金色。 */
  overcharge?: boolean;
  /** 这一枪打中了头部。与 critical 互不排斥，可以同时成立。 */
  head: boolean;
  killed: boolean;
}
