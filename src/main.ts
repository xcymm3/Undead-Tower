import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/fonts.css';
import '../tokens.css';
import './style.css';
import { App } from './App';
// 通用布局与触屏规则先加载。各漫画界面在自己的样式表中处理横竖屏。
import './ui/rpg.css';
import './ui/hud.css';
import './ui/mobile.css';
import './ui/mobile-tune.css';
import './ui/comic-theme.css';
import './ui/armory.css';
import './ui/comic-combat.css';
import './ui/comic-upgrade.css';

createRoot(document.getElementById('root')!).render(createElement(App));
