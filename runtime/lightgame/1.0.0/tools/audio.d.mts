export interface AudioTrackOptions { loop?: boolean; gain?: number; rate?: number; fadeSeconds?: number; onEnded?: () => void }
export interface AudioTrack {
  readonly source: AudioBufferSourceNode | null;
  readonly gain: GainNode;
  readonly state: 'paused' | 'playing' | 'stopped';
  pause(): boolean; resume(): boolean; stop(options?: { fadeSeconds?: number }): void; dispose(): void;
}
export interface AudioSettings { master: number; bgm: number; sfx: number; muted: boolean }
export interface AudioController {
  readonly nodes: { master: GainNode; bgm: GainNode; sfx: GainNode };
  unlock(): Promise<void>;
  playBgm(buffer: AudioBuffer, options?: AudioTrackOptions): AudioTrack;
  stopBgm(options?: { fadeSeconds?: number }): void;
  getBgm(): AudioTrack | null;
  playSfx(buffer: AudioBuffer, options?: AudioTrackOptions & { key?: unknown; throttleMs?: number; maxConcurrent?: number; volumeDb?: number }): AudioTrack | null;
  stopSfx(key: unknown): void; stopAllSfx(): void; countSfx(key?: unknown): number;
  setVolume(channel: 'master' | 'bgm' | 'sfx', value: number): void;
  setMuted(value: boolean): void; saveSettings(): AudioSettings; loadSettings(values: Partial<AudioSettings>): void; dispose(): void;
}
export function createAudioController(context: AudioContext, options?: { destination?: AudioNode; maxSfx?: number; now?: () => number }): AudioController;
