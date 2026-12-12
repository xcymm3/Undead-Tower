export type RuntimeResult = 0 | 1 | 2;
export type LogLevel = 'info' | 'debug' | 'warn' | 'error';
export interface LogEntry { time: number; level: LogLevel; message: string; source: string }
export interface UiRectSnapshot { x: number; y: number; w: number; h: number }
export interface UiNodeSnapshot {
  desc: string;
  rect: UiRectSnapshot;
  text?: string;
  overflow?: string;
  layer?: number;
  children?: UiNodeSnapshot[];
}
/** Rectangles are in backing-store pixels, relative to the union of canvas and UI roots. */
export interface UiTreeSnapshot {
  design: { width: number; height: number };
  scale: number;
  nodeCount: number;
  truncated: boolean;
  hiddenSkipped: number;
  issues: string[];
  layers: UiNodeSnapshot[];
}
export type CaptureResult = {
  ok: true;
  data: string;
  composited: boolean;
  note?: string;
  uiTree: UiTreeSnapshot | null;
} | { ok: false; error: string };
export interface PlatformOptions {
  /** Defaults to whether the URL has a preview query parameter. */
  preview?: boolean;
  /** Configure a known parent origin where available; legacy default is '*'. */
  targetOrigin?: string;
  /** Defaults to 3000 ms after the first actual frame, or an initialization error. */
  resultDelayMs?: number;
  /** Frame + DOM composition deadline; defaults to 4000 ms. */
  captureTimeoutMs?: number;
  maxLogs?: number;
  maxLogChars?: number;
  /** Defaults to true; preview-only panel stays visible even with no logs. A compatible Web host can take over its controls. */
  showLogPanel?: boolean;
}
export interface PreviewOptions extends PlatformOptions {
  /**
   * Omit to discover #ui-root and canvas siblings. Use null or false to capture only the canvas.
   * Reserve `data-game-runtime-ignore` for preview-only tooling such as the debug log panel.
   * Applying it to player-visible UI makes that UI disappear from screenshots and the captured UI tree.
   */
  uiRoot?: HTMLElement | string | Array<HTMLElement | string> | null | false;
  /**
   * Render the current game frame synchronously without updating game state.
   * Include postprocessing if used. The bridge copies the canvas before awaiting
   * UI resources. Active render loops normally serve requests through afterRender().
   * This callback is the fallback if a normal frame is unavailable. Static/on-demand
   * scenes should provide it. Asynchronous renderers should only use afterRender().
   */
  renderForCapture?: () => void;
}
export interface PreviewConnection {
  /** Call immediately after the renderer submits a real frame, in the same task. */
  afterRender(): void;
  /** Mark initialization complete; ready/onloadend also require a rendered frame. */
  markReady(): void;
  /** Cancels pending captures; the last connection also disposes the page bridge. */
  dispose(): void;
}
export interface PlatformBridge {
  readonly disposed: boolean;
  connect(canvas: HTMLCanvasElement, options?: PreviewOptions): PreviewConnection;
  getLogs(): LogEntry[];
  exportLogs(): string;
  clearLogs(): void;
  /** Explicit user action only. Returns false when unframed, empty, or disposed. */
  sendLogsToParent(): boolean;
  /** Capture the active (most recently connected) canvas without posting a reply. */
  capture(): Promise<CaptureResult>;
  captureUiTree(): UiTreeSnapshot | null;
  dispose(): void;
}
/** Import has no browser side effects. First initialization determines page options. */
export function startPlatform(options?: PlatformOptions): PlatformBridge;
/** Connect before renderer construction to capture WebGL creation errors. */
export function connectPreview(canvas: HTMLCanvasElement, options?: PreviewOptions): PreviewConnection;
