/** 原创离线合成 PCM，不依赖网络或外部音频素材。 */
export function synthesizeDeath(sampleRate: number, variant: number) {
  const duration = 0.62 + variant * 0.055;
  const samples = new Float32Array(Math.ceil(sampleRate * duration));
  let phase = 0, seed = 1729 + variant * 733;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate, progress = t / duration;
    const pitch = (135 + variant * 14) * (1 - 0.48 * progress) + Math.sin(t * 37) * 5;
    phase += pitch / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 0xffffffff * 2 - 1;
    // 声带谐波加轻微气声与颤动，音高随死亡叫声下降。
    const voice = Math.sin(phase * Math.PI * 2) * 0.48 + Math.sin(phase * Math.PI * 4) * 0.22 + Math.sin(phase * Math.PI * 8) * 0.12;
    const breath = noise * 0.09 * (0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
    const envelope = Math.min(1, t / 0.035) * Math.pow(1 - progress, 1.2) * (0.85 + 0.15 * Math.sin(t * 64));
    samples[i] = (voice + breath) * envelope;
  }
  return samples;
}

/**
 * BGM 兜底合成：夜战围城的低频压迫感，而不是原来明亮的大三和弦循环。
 * 小调根音 + 小三度 + 三全音泛音 + 每 1.2 秒一次心跳；首尾淡入淡出保证循环无声接缝。
 */
export function synthesizeMusic(sampleRate: number) {
  const beat = 0.6, duration = beat * 16;
  const samples = new Float32Array(Math.round(sampleRate * duration));
  const roots = [55, 51.91, 49, 43.65]; // A1 / G#1 / G1 / F1，小调下行
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    const bar = t % (beat * 4), root = roots[Math.floor(t / (beat * 4))];
    const swell = Math.min(1, bar / 0.55, (beat * 4 - bar) / 0.65);
    // 低频嗡鸣：根音、低八度、小三度、三全音，构成不解决的紧张和声。
    let value = Math.sin(t * root * Math.PI * 2) * 0.052
      + Math.sin(t * root * 0.5 * Math.PI * 2) * 0.038
      + Math.sin(t * root * 1.1892 * Math.PI * 2) * 0.022 * swell
      + Math.sin(t * root * 1.4142 * Math.PI * 2) * 0.014 * swell;
    // 远处传来的高音警兆，缓慢漂移，避免出现明快旋律。
    value += Math.sin(t * root * 8 * Math.PI * 2 + Math.sin(t * 0.7) * 1.4) * 0.012 * swell;
    // 心跳：每两拍一次的低频冲击，慢衰减。
    const pulse = t % (beat * 2);
    value += Math.sin(pulse * 46 * Math.PI * 2) * Math.exp(-pulse * 11) * 0.055;
    samples[i] = value * Math.min(1, t / 0.04, (duration - t) / 0.04);
  }
  return samples;
}
