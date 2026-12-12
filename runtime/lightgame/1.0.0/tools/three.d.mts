import type * as Three from 'three';
export interface AssetBox { size: Three.Vector3; min: Three.Vector3; max: Three.Vector3; center: Three.Vector3 }
export interface BoxCollider { cx: number; cy: number; cz: number; hw: number; hh: number; hd: number }
export function measureObject(THREE: typeof Three, object: Three.Object3D): AssetBox;
export function measureFromManifest(THREE: typeof Three, boxSize: string, boxOrigin?: string): AssetBox;
export function scaleForHeight(box: AssetBox, target: number): number;
export function scaleForWidth(box: AssetBox, target: number): number;
export function scaleForDepth(box: AssetBox, target: number): number;
export function scaleToFit(box: AssetBox, extent: number): number;
export function colliderTop(collider: BoxCollider): number;
export function colliderBottom(collider: BoxCollider): number;
export interface Placement { scale: Three.Vector3; size: Three.Vector3; bounds: Three.Box3; collider: BoxCollider; bottomY: number; topY: number }
export function placeOnSurface(THREE: typeof Three, object: Three.Object3D, options: { surfaceY: number; x: number; z: number; hover?: number; shrink?: number; rotationY?: number; scale?: number; targetHeight?: number; targetWidth?: number; targetDepth?: number }): Placement;
export function resolveGround(colliders: readonly BoxCollider[], x: number, z: number, radius: number, previousY: number, nextY: number, tolerance?: number): { grounded: boolean; groundY: number; index: number };
export function resolveSolid(colliders: readonly BoxCollider[], actor: { radius: number; height: number }, fromY: number, toX: number, toY: number, toZ: number): { x: number; y: number; z: number; grounded: boolean; ceiling: boolean; pushed: boolean };
export function hitByReach(origin: Three.Vector3Like, direction: Three.Vector3Like, reach: number, arcDot: number, target: BoxCollider, verticalTolerance: number): boolean;
export function hitByRadius(center: Three.Vector3Like, radius: number, target: BoxCollider, verticalTolerance: number): boolean;
export function makeTerrainMaterial(THREE: typeof Three, texture: Three.Texture, options: { planeSize: number | [number, number]; textureWorldSize?: number; tint?: Three.ColorRepresentation; roughness?: number; metalness?: number }): Three.MeshStandardMaterial;
export function makeFallbackTerrainTexture(THREE: typeof Three, canvas: HTMLCanvasElement, options?: { size?: number; color?: string; noise?: number; random?: () => number }): Three.CanvasTexture;
export function auditPlacement(entries: readonly { slot: string; placed: Placement; expectSurfaceY?: number; logicHalfWidth?: number }[], options?: { playerHeight?: number; maxHeightRatio?: number; minHeightRatio?: number; surfaceTolerance?: number; colliderTolerance?: number }): { slot: string; kind: 'oversize' | 'undersize' | 'not_on_surface' | 'collider_mismatch'; actual: number; expected: number }[];
export interface DisposeObjectOptions { disposeTextures?: boolean; exclude?: ReadonlySet<unknown>; remove?: boolean }
export function disposeObject(object: Three.Object3D, options?: DisposeObjectOptions): void;
export function loadModel<T>(loader: { loadAsync(url: string): Promise<T> }, url: string, options?: { signal?: AbortSignal; dispose?: (value: T) => void; onDisposeError?: (error: unknown) => void }): Promise<T>;
export function cloneModel<T extends Three.Object3D>(object: T, options?: { cloneSkeleton?: (object: T) => T; cloneMaterials?: boolean }): T;
export function createAnimationController(THREE: typeof Three, object: Three.Object3D, clips: readonly Three.AnimationClip[], options?: { onFinished?: (action: Three.AnimationAction) => void }): {
  mixer: Three.AnimationMixer;
  play(name: string, options?: { loop?: boolean; repetitions?: number; fadeSeconds?: number; timeScale?: number }): Three.AnimationAction;
  update(dt: number): void; stop(): void; dispose(): void;
};
export function projectWorldLabel(THREE: typeof Three, position: Three.Vector3Like, camera: Three.Camera, width: number, height: number): { x: number; y: number; visible: boolean };
export function sunDirectionFrom(THREE: typeof Three, elevationDeg: number, azimuthDeg: number): Three.Vector3;
export function skyScaleFor(cameraFar: number): number;
export function createSky<T extends Three.Mesh<Three.BufferGeometry, Three.ShaderMaterial>>(THREE: typeof Three, options: {
  Sky: new () => T; scene: Three.Scene; renderer?: Three.WebGLRenderer; cameraFar?: number; elevationDeg?: number; azimuthDeg?: number;
  atmosphere?: Record<string, number>; bakeEnvironment?: boolean; nightBakeElevationDeg?: number;
}): { sky: T; sunDirection: Three.Vector3; environmentTarget: Three.WebGLRenderTarget | null; update(dt: number): void; dispose(): void };
export function makeSunLight(THREE: typeof Three, options: { scene: Three.Scene; renderer?: Three.WebGLRenderer; direction: Three.Vector3; color?: Three.ColorRepresentation; intensity?: number; distance?: number; castShadow?: boolean; shadowExtent?: number; shadowMapSize?: number }): { sun: Three.DirectionalLight; dispose(): void };
export function relativeLuminance(THREE: typeof Three, color: Three.ColorRepresentation): number;
export function effectiveAmbientLuminance(THREE: typeof Three, color: Three.ColorRepresentation, intensity: number): number;
export function skyVisibilityMargin(cameraHeight: number, cameraDistance: number, fovDeg: number): number;
