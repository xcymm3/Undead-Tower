import { defineConfig } from 'vite';
import { lightgame } from './runtime/lightgame/1.1.0/tooling/vite.mjs';
import { gameConfig } from './scripts/skill-modules/export-config/vite.mjs';

export default defineConfig({ base: './', plugins: [lightgame(), gameConfig()] });
