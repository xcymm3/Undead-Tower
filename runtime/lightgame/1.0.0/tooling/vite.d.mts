import type { Plugin } from 'vite';
export interface LightgamePluginOptions { entry?: string; profile?: boolean }
export function lightgame(options?: LightgamePluginOptions): Plugin;
