import type { ReactNode, ReactPortal } from 'react';

// 本沙箱的只读 node_modules 里缺少 package.json 已声明的 @types/react-dom，
// 这里只桥接项目唯一用到的 createPortal 并显式标注签名；其余 react-dom API 不参与本项目。
// @ts-ignore 缺少类型声明的模块，打包器仍会正常解析。
import { createPortal as createPortalImpl } from 'react-dom';

export const createPortal = createPortalImpl as (
  children: ReactNode,
  container: Element | DocumentFragment,
  key?: string | number,
) => ReactPortal;
