import { useCallback, useState, type ReactNode } from 'react';
import { createPortal } from './portal';

export interface HoverDetailState { rect: DOMRect; content: ReactNode; }

/**
 * 悬浮详情：把详情放进浮窗，而不是挤在卡片/条目下面。
 * 鼠标停留与键盘聚焦都会打开，触屏点按后焦点留在按钮上同样能看到。
 */
export function useHoverDetail() {
  const [detail, setDetail] = useState<HoverDetailState | null>(null);
  const show = useCallback((element: HTMLElement | null, content: ReactNode) => {
    if (!element) return;
    setDetail({ rect: element.getBoundingClientRect(), content });
  }, []);
  const hide = useCallback(() => setDetail(null), []);
  const node = detail ? createPortal(<FloatingDetail detail={detail} />, document.body) : null;
  return { show, hide, node };
}

const GAP = 12, MARGIN = 12, MAX_HEIGHT = 420;

function FloatingDetail({ detail }: { detail: HoverDetailState }) {
  const { rect, content } = detail;
  const width = Math.min(340, window.innerWidth - MARGIN * 2);
  const narrow = window.innerWidth < 760;
  const right = rect.right + GAP;
  const leftSide = rect.left - width - GAP;
  let left: number;
  if (!narrow && right + width <= window.innerWidth - MARGIN) left = right;
  else if (!narrow && leftSide >= MARGIN) left = leftSide;
  else left = Math.max(MARGIN, Math.min(window.innerWidth - width - MARGIN, rect.left + rect.width / 2 - width / 2));
  let top = narrow ? rect.bottom + GAP : rect.top;
  let above = false;
  if (narrow && rect.bottom + GAP + 180 > window.innerHeight) { top = Math.max(MARGIN, rect.top - GAP); above = true; }
  if (!narrow) top = Math.max(MARGIN, Math.min(top, window.innerHeight - MAX_HEIGHT - MARGIN));
  return <div className="hover-detail" role="tooltip" style={{ left, top, width, maxHeight: MAX_HEIGHT, transform: above ? 'translateY(-100%)' : undefined }}>
    {content}
  </div>;
}
