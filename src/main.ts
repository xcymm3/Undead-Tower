import { createElement } from 'react';
import { mountApp } from './ui/react-root';
import { startPlatform } from './game/cloudBoard';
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

// 先装好平台消息监听，再挂载界面，避免宿主的 runtime-init 在 React 挂载前到达而被丢弃。
try { startPlatform(); } catch { /* 非平台环境忽略 */ }
mountApp(document.getElementById('root')!, createElement(App));
