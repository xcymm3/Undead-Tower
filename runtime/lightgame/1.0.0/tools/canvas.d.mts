export interface SpriteFrame { x: number; y: number; width: number; height: number }
export function gridFrames(image: { width: number; height: number; naturalWidth?: number; naturalHeight?: number }, options: { frameWidth: number; frameHeight: number; count?: number; margin?: number; spacing?: number }): SpriteFrame[];
export interface SpriteDrawOptions { width?: number; height?: number; originX?: number; originY?: number; rotation?: number; flipX?: boolean; flipY?: boolean; alpha?: number }
export function createSpriteAnimation(image: CanvasImageSource, options: { frames: readonly SpriteFrame[]; fps?: number; loop?: boolean; playbackRate?: number; autoplay?: boolean; onComplete?: () => void }): {
  readonly frameIndex: number; readonly finished: boolean; readonly playing: boolean;
  update(dt: number): void; play(options?: { restart?: boolean }): void; pause(): void; setPlaybackRate(value: number): void;
  draw(context: CanvasRenderingContext2D, x: number, y: number, options?: SpriteDrawOptions): void; dispose(): void;
};
export const easing: Readonly<Record<'linear' | 'inOutQuad' | 'outCubic', (progress: number) => number>>;
export function createTween<T extends object>(target: T, to: Partial<Record<keyof T, number>>, options?: { duration?: number; repeat?: number; yoyo?: boolean; ease?: (progress: number) => number; onComplete?: () => void }): { readonly finished: boolean; update(dt: number): void; pause(): void; resume(): void; dispose(): void };
export interface ParticleOptions {
  x?: number; y?: number; count?: number; lifetime?: number | readonly [number, number]; speed?: number | readonly [number, number];
  angle?: number | readonly [number, number]; radius?: number | readonly [number, number]; gravity?: number;
  color?: string; image?: CanvasImageSource; fade?: boolean;
}
export function createParticleSystem(options?: { maxParticles?: number; random?: () => number }): {
  readonly count: number; emit(options?: ParticleOptions): number;
  startEmitter(options: ParticleOptions, emission?: { rate?: number; duration?: number }): { dispose(): void };
  update(dt: number): void; draw(context: CanvasRenderingContext2D): void; clear(): void; dispose(): void;
};
export function createCameraShake(options?: { duration?: number; amplitude?: number; frequency?: number; seed?: number }): { readonly finished: boolean; update(dt: number): void; offset(): { x: number; y: number }; dispose(): void };
