import type { ConfigEntry, ControlMetadata } from '../platform/config.mjs';
export interface ProjectManifest { version: string; root: string; configs: string; projectRoot: string; cdnBase?: string; cli?: 'cli.mjs' | 'tooling/cli.mjs' }
export function projectPath(root: string, path: string): string;
export function readProjectManifest(root: string): Promise<ProjectManifest>;
export function verifyRuntime(root: string): Promise<{ manifest: ProjectManifest; release: { version: string; files: Record<string, string> } }>;
export function readProjectConfigs(root: string): Promise<{manifest: ProjectManifest; configs: Array<{name: string; path: string; metadataPath: string; data: object; metadata: Record<string, ControlMetadata>}>; snapshotPath: string; snapshot: ConfigEntry[]}>;
export function exportProjectConfig(root: string, options?: {check?: boolean; onWarn?: (message: string) => void}): Promise<{entries: ConfigEntry[]; warnings: string[]; changed: boolean}>;
export function resolvedProjectConfigs(root: string): Promise<Awaited<ReturnType<typeof readProjectConfigs>> & {resolved: Map<string, object>}>;
