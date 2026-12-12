// The parent owns presentation only after acknowledging this runtime instance.
export function createLogHost({ win, preview, targetOrigin, bridge, onHosted }) {
  const instanceId = win.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  let session;
  let timer;
  let disposed = false;
  const enabled = preview && win.parent !== win;
  const validId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128;

  function counts() {
    const result = { log: 0, warn: 0, error: 0 };
    for (const entry of bridge.getLogs()) {
      result[entry.level === 'warn' || entry.level === 'error' ? entry.level : 'log']++;
    }
    return result;
  }

  function post(type, data) {
    if (!disposed && session) win.parent.postMessage({
      type, data: { version: 1, sessionId: session.id, instanceId, ...data },
    }, session.origin);
  }

  function sendState() {
    win.clearTimeout(timer);
    timer = undefined;
    post('preview-log-state', { counts: counts() });
  }

  function release() {
    win.clearTimeout(timer);
    timer = undefined;
    session = undefined;
    onHosted(false);
  }

  function receive(event) {
    if (disposed || event.source !== win.parent || !event.origin || event.origin === 'null' ||
        (targetOrigin !== '*' && event.origin !== targetOrigin) ||
        (session && event.origin !== session.origin)) return;
    const { type, data } = event.data ?? {};
    if (!data || data.version !== 1 || !validId(data.sessionId)) return;
    if (type === 'preview-log-host' && data.action === 'connect') {
      if (data.instanceId && data.instanceId !== instanceId) return;
      if (session?.id !== data.sessionId) {
        release();
        session = { id: data.sessionId, origin: event.origin, hosted: false };
      }
      sendState();
      return;
    }
    if (!session || data.sessionId !== session.id || data.instanceId !== instanceId) return;
    if (type === 'preview-log-host') {
      if (data.action === 'ack' && !session.hosted) {
        session.hosted = true;
        onHosted(true);
        sendState();
      } else if (data.action === 'release') release();
      return;
    }
    if (type !== 'preview-log-request' || !session.hosted || !validId(data.requestId) ||
        !['export', 'clear'].includes(data.action)) return;
    const response = { requestId: data.requestId, action: data.action };
    try {
      if (data.action === 'clear') bridge.clearLogs();
      post('preview-log-response', {
        ...response, ok: true, counts: counts(),
        ...(data.action === 'export' ? { message: bridge.exportLogs(), count: bridge.getLogs().length } : {}),
      });
      if (data.action === 'clear') sendState();
    } catch {
      post('preview-log-response', { ...response, ok: false, error: '运行日志操作失败，请重试' });
    }
  }

  if (enabled) {
    win.addEventListener('message', receive);
    win.parent.postMessage({ type: 'preview-log-ready', data: { version: 1, instanceId } }, targetOrigin);
  }
  return {
    get hosted() { return session?.hosted === true; },
    changed() {
      if (!disposed && session?.hosted && timer === undefined) timer = win.setTimeout(sendState, 250);
    },
    dispose() {
      disposed = true;
      if (enabled) win.removeEventListener('message', receive);
      release();
    },
  };
}
