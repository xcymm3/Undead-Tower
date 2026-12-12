/**
 * 启动阶段的事实，只用于排行榜连不上时的诊断。它不是玩法数据，也不参与换票。
 *
 * - `readyReported`：游戏有没有向宿主上报过首帧就绪（`preview.markReady()`）。
 *   宿主通常要等到这个信号才下发身份，所以它决定了「宿主没发」是不是我们自己的责任。
 * - `hostMessages`：收到的父页消息（origin + type）。区分三种完全不同的处境：
 *   一条都没收到 → 宿主没说话；收到了但没有 `runtime-init` → 宿主在说话但不是身份；
 *   收到 `runtime-init` 却没变成 active → SDK 的来源校验把这票丢了。
 * - `targetOrigin`：我们显式交给 platform-service 的宿主地址。空字符串表示没有干预，
 *   由 SDK 自己按 referrer / parent 推导。
 */
export interface HostMessage {
  origin: string;
  type: string;
}

export interface BootStatus {
  readyReported: boolean;
  targetOrigin: string;
  hostMessages: HostMessage[];
  /** 兼容旧调用：有没有收到过任何父页消息。 */
  hostMessage: boolean;
  hostOrigin: string;
  /** 是否真的见到了带身份的那条 `runtime-init`。 */
  identityMessage: boolean;
}

const MAX_MESSAGES = 6;
const messages: HostMessage[] = [];
const status = { readyReported: false, targetOrigin: '', hostOrigin: '' };

export function markPreviewReady() {
  status.readyReported = true;
}

/** 记录本次真正传给 SDK 的宿主地址（空表示交给 SDK 推导）。 */
export function setTargetOrigin(origin: string | undefined) {
  status.targetOrigin = origin || '';
}

export function markHostMessage(origin: string, type = '') {
  if (!status.hostOrigin) status.hostOrigin = origin;
  if (messages.length >= MAX_MESSAGES) return;
  if (messages.some(item => item.origin === origin && item.type === type)) return;
  messages.push({ origin, type });
}

export function bootStatus(): BootStatus {
  return {
    readyReported: status.readyReported,
    targetOrigin: status.targetOrigin,
    hostMessages: messages.map(item => ({ ...item })),
    hostMessage: messages.length > 0,
    hostOrigin: status.hostOrigin,
    identityMessage: messages.some(item => item.type === 'runtime-init'),
  };
}
