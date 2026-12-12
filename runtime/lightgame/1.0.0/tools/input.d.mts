export function canvasPoint(canvas: HTMLCanvasElement, event: Pick<PointerEvent, 'clientX' | 'clientY'>): { x: number; y: number };
export interface Keyboard {
  isDown(code: string): boolean; wasPressed(code: string): boolean; wasReleased(code: string): boolean;
  axis(negative: readonly string[], positive: readonly string[]): number;
  endFrame(): void; clear(): void; dispose(): void;
}
export function createKeyboard(target: EventTarget, options?: { blurTarget?: EventTarget; visibilityTarget?: Document; preventDefault?: readonly string[]; ignoreEditable?: boolean }): Keyboard;
export interface JoystickValue { x: number; y: number; active: boolean }
export function createJoystick(element: HTMLElement, options?: { radius?: number; deadZone?: number; floating?: boolean; scale?: () => number; onChange?: (value: JoystickValue) => void; blurTarget?: EventTarget }): { value(): JoystickValue; reset(): void; dispose(): void };
export interface ActionInputOptions {
  keyboard?: Pick<Keyboard, 'isDown'>;
  actions?: Record<string, readonly string[]>;
  axes?: Record<string, { negative?: readonly string[]; positive?: readonly string[] }>;
  buttons?: Record<string, () => boolean>;
  analog?: Record<string, () => number>;
}
export function createActionInput(options?: ActionInputOptions): { sample(): void; isDown(name: string): boolean; wasPressed(name: string): boolean; wasReleased(name: string): boolean; axis(name: string): number; reset(): void };
