export interface UiRect { x: number; y: number; width: number; height: number }
export interface UiStage {
  root: HTMLDivElement; stage: HTMLDivElement; readonly scale: number;
  resize(cssWidth?: number, cssHeight?: number): void; layer(name: string): HTMLDivElement; dispose(): void;
}
export function createUiStage(container: HTMLElement, options: { width: number; height: number; layers?: Record<string, number>; zIndex?: number }): UiStage;
export function setRect(element: HTMLElement, rect: UiRect): void;
export function applyNineSlice<T extends HTMLElement>(element: T, url: string, borders: { top: number; right?: number; bottom?: number; left?: number }): T;
export function createButton(document: Document, options?: { label?: string; onClick?: (event: MouseEvent) => void; dragThreshold?: number; scale?: () => number; disabled?: boolean; className?: string }): { element: HTMLButtonElement; dispose(): void };
export function createWorldLabel(element: HTMLElement, project: () => { x: number; y: number; visible?: boolean } | null, options?: { offsetX?: number; offsetY?: number }): { update(): void; dispose(): void };
