import type { AssetUrlOptions } from './assets.mjs';
export interface VideoRect { x: number; y: number; width: number; height: number }
export interface VideoOverlayOptions extends AssetUrlOptions {
  crossOrigin?: string; muted?: boolean; mutedRetry?: boolean; loop?: boolean; controls?: boolean; interactive?: boolean;
  fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down'; autoClose?: boolean; rect?: VideoRect;
  onEnded?: () => void; onError?: (error: Error) => void;
}
export function createVideoOverlay(container: HTMLElement, url: string, options?: VideoOverlayOptions): { element: HTMLVideoElement; play(): Promise<void>; setRect(rect?: VideoRect): void; dispose(): void };
