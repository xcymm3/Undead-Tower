import type { ReactNode } from 'react';

// 本沙箱的只读 node_modules 缺少 package.json 已声明的 @types/react-dom，
// 这里只桥接 createRoot/render 这两个入口；其余 react-dom API 不参与本项目。
// @ts-ignore 缺少类型声明的模块，打包器仍会正常解析。
import { createRoot as createRootImpl } from 'react-dom/client';

type Root = { render(node: ReactNode): void; unmount?(): void };
const createRoot = createRootImpl as (container: Element) => Root;

export function mountApp(container: Element, node: ReactNode) {
  return createRoot(container).render(node);
}
