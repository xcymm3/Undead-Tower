import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/fonts.css';
import '../tokens.css';
import './style.css';
import { App } from './App';
// 样式表顺序固定：先桌面基础，再手机覆盖。手机文件必须在最后，
// 否则同特异度的手写覆盖会被桌面规则盖回去（图鉴/结算曾因此仍是桌面布局）。
import './ui/rpg.css';
import './ui/hud.css';
import './ui/armory.css';
import './ui/title.css';
import './ui/comic.css';
import './ui/mobile.css';
import './ui/mobile-tune.css';

createRoot(document.getElementById('root')!).render(createElement(App));
