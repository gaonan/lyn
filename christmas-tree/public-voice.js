const mainOrigin = 'https://lyn.lipopo.org';
const pagesOrigin = 'https://gaonan.github.io';
const bridgePath = '/christmas-tree/voice-bridge.html';
const messageType = 'carnation-public-voice';
const requestTimeout = 10000;
const songId = /^\d{4}-\d{2}$/;
let bridgeReady;

function publicRoute(endpoint) {
  if (endpoint === 'song-counts') return endpoint;
  if (typeof endpoint !== 'string' || !endpoint.startsWith('messages?') || endpoint.length > 200) {
    throw new Error('Unsupported public voice endpoint');
  }
  const params = new URLSearchParams(endpoint.slice('messages?'.length));
  const accepted = new Set(['song', 'sort', 'before']);
  for (const key of params.keys()) {
    if (!accepted.has(key) || params.getAll(key).length !== 1) {
      throw new Error('Unexpected public voice query');
    }
  }
  const song = params.get('song');
  const sort = params.get('sort') ?? 'popular';
  const before = params.get('before');
  if (!songId.test(song ?? '') || !['popular', 'newest', 'oldest'].includes(sort)) {
    throw new Error('Invalid public song query');
  }
  const query = new URLSearchParams({song, sort});
  if (before !== null) {
    const [cursorSong, cursorSort, ...fields] = before.split(':');
    if (cursorSong !== song || cursorSort !== sort || fields.length !== 3 ||
        fields.some(field => !/^\d{1,19}$/.test(field) || BigInt(field) >= 2n**63n)) {
      throw new Error('Invalid public song cursor');
    }
    query.set('before', before);
  }
  return 'messages?' + query;
}

async function readPublicVoice(route, signal) {
  const response = await fetch('/api/voice/' + route, {
    method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error', signal,
  });
  if (!response.ok) throw new Error('Voice HTTP ' + response.status);
  const data = await response.json();
  if (route === 'song-counts') {
    return {counts: Object.fromEntries(
      Object.entries(data.counts ?? data)
        .filter(([song, count]) => songId.test(song) && Number.isSafeInteger(count) && count >= 0)
    )};
  }
  return {
    messages: data.messages
      .filter(take => /^[a-f0-9]{32}$/.test(take?.id ?? ''))
      .map(({id, nickname, likes}) => ({
        id, nickname: typeof nickname === 'string' ? nickname : '',
        likes: Number.isSafeInteger(likes) && likes > 0 ? likes : 0,
      })),
    next: typeof data.next === 'string' ? data.next : null,
  };
}

async function withDeadline(task, signal) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal?.addEventListener('abort', abort, {once: true});
  const timer = setTimeout(() => controller.abort(new DOMException('Public voice request timed out', 'TimeoutError')), requestTimeout);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

function bridgeWindow() {
  bridgeReady ??= new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = '公开录音';
    frame.referrerPolicy = 'no-referrer';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    const timer = setTimeout(() => {
      frame.remove();
      reject(new Error('Public voice bridge did not load'));
    }, requestTimeout);
    frame.addEventListener('load', () => {
      clearTimeout(timer);
      resolve(frame.contentWindow);
    }, {once: true});
    frame.src = mainOrigin + bridgePath + '?v=20261210-voice-bridge';
    document.body.append(frame);
  }).catch(error => {
    bridgeReady = undefined;
    throw error;
  });
  return bridgeReady;
}

function requestBridge(endpoint, signal) {
  return new Promise((resolve, reject) => {
    const {port1, port2} = new MessageChannel();
    function close() {
      signal.removeEventListener('abort', abort);
      port1.close();
    }
    function abort() {
      port1.postMessage('cancel');
      close();
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, {once: true});
    port1.onmessage = ({data}) => {
      close();
      if (data?.ok === true) resolve(data.data);
      else reject(new Error('Public voice bridge could not read recordings'));
    };
    bridgeWindow().then(source => {
      if (signal.aborted) return;
      source.postMessage({type: messageType, endpoint}, mainOrigin, [port2]);
    }).catch(error => {
      close();
      reject(error);
    });
  });
}

export function publicVoiceJson(endpoint, {signal} = {}) {
  return withDeadline(active => {
    const route = publicRoute(endpoint);
    return location.origin === pagesOrigin ? requestBridge(route, active) : readPublicVoice(route, active);
  }, signal);
}

if (location.origin === mainOrigin && location.pathname === bridgePath && window.parent !== window) {
  window.addEventListener('message', async ({origin, source, data, ports}) => {
    if (origin !== pagesOrigin || source !== window.parent || data?.type !== messageType || ports.length !== 1) return;
    const [port] = ports;
    const controller = new AbortController();
    port.onmessage = event => { if (event.data === 'cancel') controller.abort(); };
    try {
      const route = publicRoute(data.endpoint);
      const result = await withDeadline(signal => readPublicVoice(route, signal), controller.signal);
      port.postMessage({ok: true, data: result});
    } catch {
      port.postMessage({ok: false});
    } finally {
      port.close();
    }
  });
}
