'use strict';
// The public matcher handles discovery and WebRTC signaling only. Never put
// answers, room credentials or match frames on its WebSocket.
const ENDPOINT = 'wss://0.peerjs.com/peerjs';
const games = {
  north: ['np35h-', 'np35g-', 'northport-fleet-v1'],
  tower: ['pt50h-', 'pt50g-', 'ial-coop-v5'],
  goose: ['gkal1h-', 'gkal1g-', 'al-goose-team-v1'],
};
const UNREACHABLE = '网络未能直连，请换网络或由另一位同学建房';
const NO_ROOM = '未找到这个房间，请核对房间码或让房主重新邀请';
const NO_SERVICE = '配对未连通，请在系统浏览器重试';
function key(n = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
function roomCode(directOnly = false) {
  const count = directOnly ? 100000 : 800000;
  let x;
  do {
    x = seed();
  } while (x >= Math.floor(4294967296 / count) * count);
  return String((directOnly ? 900000 : 100000) + (x % count));
}
function description(d, type) {
  if (d?.type !== type || typeof d.sdp !== 'string' || d.sdp.length > 16384) return false;
  const s = d.sdp;
  return (
    s.startsWith('v=0') &&
    s.match(/^m=/gm)?.length === 1 &&
    /^m=application \d+ (?:UDP\/)?DTLS\/SCTP webrtc-datachannel\r?$/m.test(s) &&
    /^a=fingerprint:sha-256 /im.test(s) &&
    /^a=ice-ufrag:/m.test(s)
  );
}
// A single host keeps a single discovery socket so a dropped guest can
// reclaim its seat. Temporary signal loss does not end any established link.
function direct({ game, host, code, registered, channel, failed, progress }) {
  const [HOST, GUEST, LABEL] = games[game];
  const raw = game === 'tower';
  const links = new Map();
  let closed = false,
    opened = false,
    ws,
    heartbeat,
    deadline;
  const live = (l) => !closed && links.get(l.remote) === l;
  function stopSignal() {
    clearInterval(heartbeat);
    clearTimeout(deadline);
    const old = ws;
    ws = null;
    try {
      old?.close();
    } catch {}
  }
  function discard(l) {
    if (!links.delete(l.remote)) return;
    clearTimeout(l.timer);
    clearTimeout(l.grace);
    try {
      l.dc?.close();
    } catch {}
    try {
      l.pc.close();
    } catch {}
    if (l.close) l.close();
  }
  function stop() {
    if (closed) return;
    closed = true;
    stopSignal();
    for (const l of links.values()) discard(l);
  }
  function fail(msg) {
    if (closed) return;
    stopSignal();
    if (!host) {
      stop();
      failed(msg);
      return;
    }
    // Preserve existing data channels while the host re-registers.
    failed(msg);
  }
  function drop(l) {
    if (!live(l)) return;
    const had = l.open;
    discard(l);
    if (!host && !had) fail(UNREACHABLE);
  }
  function relay(l, type, data) {
    if (!live(l) || l.open || ws?.readyState !== 1) return;
    ws.send(
      JSON.stringify({ type, dst: l.remote, payload: { type: 'data', connectionId: l.id, ...data } }),
    );
  }
  function attach(l, dc) {
    if (!live(l) || l.dc || dc.label !== LABEL || !dc.ordered) {
      dc.close();
      return;
    }
    l.dc = dc;
    dc.onclose = dc.onerror = () => drop(l);
    dc.onopen = () => {
      if (!live(l) || l.open) return;
      clearTimeout(l.timer);
      l.open = true;
      const wire = {
        send(text) {
          if (dc.readyState !== 'open' || dc.bufferedAmount > 512 * 1024) {
            drop(l);
            return;
          }
          if (raw) {
            if (text.length > 60000) return drop(l);
            dc.send(text);
            return;
          }
          // Limit each ordered SCTP record, even in long classic games.
          for (let pos = 0; pos < text.length; ) {
            let end = Math.min(text.length, pos + 12000);
            if (end < text.length && /[\ud800-\udbff]/.test(text.charAt(end - 1))) end--;
            dc.send((end < text.length ? '+' : '=') + text.slice(pos, end));
            pos = end;
          }
        },
        close: () => discard(l),
        bind(receive, lost) {
          l.close = lost;
          let chunks = '';
          dc.onmessage = ({ data }) => {
            if (raw) {
              if (typeof data !== 'string' || data.length > 60000) return drop(l);
              receive(data);
              return;
            }
            if (typeof data !== 'string' || data.length > 12001 || !['+', '='].includes(data[0]))
              return drop(l);
            chunks += data.slice(1);
            if (chunks.length > (host ? 4096 : 512 * 1024)) return drop(l);
            if (data[0] === '=') {
              const packet = chunks;
              chunks = '';
              receive(packet);
            }
          };
        },
      };
      if (!host) stopSignal();
      channel(wire);
    };
  }
  async function negotiate(remote, id, offer) {
    if (closed || links.has(remote) || links.size >= 5) return;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const l = { remote, id, pc, open: false, ice: 0 };
    links.set(remote, l);
    l.timer = setTimeout(() => drop(l), 18000);
    let sent = false;
    const early = [];
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || !live(l) || l.open) return;
      const c = candidate.toJSON();
      if (!sent) early.push(c);
      else relay(l, 'CANDIDATE', { candidate: c });
    };
    pc.onconnectionstatechange = pc.oniceconnectionstatechange = () => {
      if (!live(l)) return;
      if (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed') return drop(l);
      if (pc.connectionState === 'disconnected' || pc.iceConnectionState === 'disconnected') {
        l.grace ??= setTimeout(() => drop(l), 6500);
      } else {
        clearTimeout(l.grace);
        l.grace = null;
      }
    };
    try {
      if (offer) {
        pc.ondatachannel = ({ channel }) => attach(l, channel);
        await pc.setRemoteDescription(offer);
      } else attach(l, pc.createDataChannel(LABEL, { ordered: true }));
      const desc = offer ? await pc.createAnswer() : await pc.createOffer();
      if (!live(l)) return;
      await pc.setLocalDescription(desc);
      // PeerServer accepts data channel options only on OFFER. Sending them
      // on ANSWER closes the socket before the other player sees the reply.
      const sdp = { type: desc.type, sdp: desc.sdp };
      if (offer) relay(l, 'ANSWER', { sdp });
      else relay(l, 'OFFER', { label: LABEL, reliable: true, serialization: 'raw', sdp });
      sent = true;
      for (const candidate of early) relay(l, 'CANDIDATE', { candidate });
    } catch {
      drop(l);
    }
  }
  async function receive(message) {
    if (message.length > 31000) return;
    const { type, src, payload: p } = JSON.parse(message) || {};
    if (type === 'ID-TAKEN') return fail('occupied');
    if (type === 'ERROR' || type === 'INVALID-KEY') return fail(NO_SERVICE);
    if (type === 'OPEN' && !opened) {
      clearTimeout(deadline);
      opened = true;
      heartbeat = setInterval(() => {
        if (ws?.readyState === 1) ws.send('{"type":"HEARTBEAT"}');
      }, 5000);
      if (host) registered();
      else await negotiate(HOST + code, 'dc_' + key());
      return;
    }
    if (!opened) return;
    const l = links.get(src);
    if (!host && type === 'EXPIRE' && !links.get(HOST + code)?.pc.remoteDescription)
      return fail(NO_ROOM);
    if (type === 'LEAVE' && l && !l.pc.remoteDescription) return drop(l);
    if (p?.type !== 'data' || typeof src !== 'string') return;
    if (
      host &&
      !l &&
      type === 'OFFER' &&
      src.startsWith(GUEST) &&
      /^[a-f0-9]{32}$/.test(src.slice(GUEST.length)) &&
      typeof p.connectionId === 'string' &&
      /^dc_[a-f0-9]{32}$/.test(p.connectionId) &&
      p.label === LABEL &&
      description(p.sdp, 'offer')
    ) {
      await negotiate(src, p.connectionId, p.sdp);
      return;
    }
    if (!l || l.id !== p.connectionId || l.open) return;
    if (!host && type === 'ANSWER' && !l.pc.remoteDescription && description(p.sdp, 'answer')) {
      progress?.('已找到房间，正在连接房主…');
      await l.pc.setRemoteDescription(p.sdp);
    } else if (
      type === 'CANDIDATE' &&
      l.pc.remoteDescription &&
      ++l.ice <= 96 &&
      typeof p.candidate?.candidate === 'string' &&
      p.candidate.candidate.length < 2048
    ) {
      await l.pc.addIceCandidate(p.candidate).catch(() => {});
    }
  }
  function register() {
    if (closed || ws) return;
    opened = false;
    const id = host ? HOST + code : GUEST + key();
    const socket = (ws = new WebSocket(ENDPOINT + '?key=peerjs&id=' + id + '&token=' + key()));
    deadline = setTimeout(() => fail(NO_SERVICE), 8500);
    let fifo = Promise.resolve();
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      fifo = fifo
        .then(async () => {
          if (socket === ws && !closed) await receive(data);
        })
        .catch(() => {
          if (socket === ws && !host) fail(UNREACHABLE);
        });
    };
    socket.onerror = socket.onclose = () => {
      if (closed || ws !== socket) return;
      if (!host && links.get(HOST + code)?.pc.remoteDescription) {
        stopSignal();
        return;
      }
      fail(NO_SERVICE);
    };
  }
  function start() {
    if (closed || ws) return;
    if (!globalThis.RTCPeerConnection || !globalThis.WebSocket) return failed(NO_SERVICE);
    try {
      register();
    } catch {
      fail(NO_SERVICE);
    }
  }
  return { start, stop };
}

function wechat() {
  return (
    typeof navigator !== 'undefined' &&
    (/micromessenger|miniprogram/i.test(navigator.userAgent) ||
      globalThis.__wxjs_environment === 'miniprogram')
  );
}
// On a web-view share, the shell receives the current H5 URL. Publish only a
// short public code. Keep the user's initial path locally and restore at exit.
let previous = '';
function present(code) {
  if (!wechat() || typeof history === 'undefined' || !/^https?:$/.test(location.protocol)) return;
  try {
    if (!code) {
      if (previous && new URLSearchParams(location.search).has('alRoom')) {
        const state = { ...history.state };
        delete state.alOwner;
        history.replaceState(state, '', previous);
      }
      previous = '';
      return;
    }
    if (!/^[1-9]\d{5}$/.test(code)) return;
    if (!previous) previous = location.pathname + location.search + location.hash;
    history.replaceState({ ...history.state, alOwner: code }, '', location.pathname + '?alRoom=' + code);
  } catch {}
}
function invitation() {
  if (typeof location === 'undefined') return '';
  const code = new URLSearchParams(location.search).get('alRoom') || '';
  return /^[1-9]\d{5}$/.test(code) && history.state?.alOwner !== code ? code : '';
}
function consume() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has('alRoom')) return;
    u.searchParams.delete('alRoom');
    const state = { ...history.state };
    delete state.alOwner;
    history.replaceState(state, '', u.pathname + u.search + u.hash);
  } catch {}
}
const API = 'https://al-study-rooms-xyxj.beautifullapis2.chatgpt.site/v1/room';

// A short-lived capability, the room and the encrypted envelope always go in
// the POST body. Never use query parameters, cookies or a student identifier.
const bytes = (text) => new TextEncoder().encode(text);
function b64(a) {
  let s = '';
  for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192));
  return btoa(s);
}
const un64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
async function roomPair() {
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  const pair = await crypto.subtle.generateKey(alg, false, ['deriveKey']);
  const pub = b64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  return {
    pub,
    async link(raw) {
      const remote = await crypto.subtle.importKey('raw', un64(raw), alg, false, []);
      return crypto.subtle.deriveKey(
        { name: 'ECDH', public: remote },
        pair.privateKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      );
    },
  };
}
async function seal(secret, context, plain) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bytes(context) },
    secret,
    plain,
  );
  const out = new Uint8Array(12 + data.byteLength);
  out.set(iv);
  out.set(new Uint8Array(data), 12);
  return b64(out);
}
async function unseal(secret, context, payload) {
  const data = un64(payload);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, 12), additionalData: bytes(context) },
    secret,
    data.subarray(12),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
// Try a direct local channel in the background. No STUN requests, audio,
// video or other permissions. Gameplay starts on the encrypted route without
// waiting for ICE. A single delivery sequence covers both routes.
function accelerate(host, send, drop) {
  const label = 'al-lan-v1';
  const held = new Map(),
    waiting = new Map(),
    early = [];
  let pc,
    dc,
    ended = false,
    offered = false,
    signaled = false,
    received = 0,
    seq = 0,
    notify,
    ice = 0,
    limit,
    watch;
  function fast() {
    return !!(dc && dc.readyState === 'open' && !ended);
  }
  function fallback() {
    if (ended) return;
    ended = true;
    clearTimeout(limit);
    clearInterval(watch);
    try {
      dc?.close();
    } catch {}
    try {
      pc?.close();
    } catch {}
    for (const [n, item] of held) send([n, item.text]);
    held.clear();
  }
  function deliver(n, text) {
    if (
      !Number.isSafeInteger(n) ||
      n <= 0 ||
      n > received + 288 ||
      typeof text !== 'string' ||
      text.length > 150000
    )
      return drop();
    if (n <= received) return;
    waiting.set(n, text);
    while (waiting.has(received + 1)) {
      const body = waiting.get(++received);
      waiting.delete(received);
      notify?.(body);
    }
  }
  function attach(channel) {
    if (dc || ended || channel.label !== label || !channel.ordered) {
      channel.close();
      return;
    }
    dc = channel;
    dc.onopen = () => {
      clearTimeout(limit);
      watch = setInterval(() => {
        if (held.size && Date.now() - held.values().next().value.at > 1900) fallback();
      }, 600);
    };
    dc.onmessage = ({ data }) => {
      if (ended) return;
      try {
        if (typeof data !== 'string' || data.length > 60000) return fallback();
        const item = JSON.parse(data);
        if (!Array.isArray(item)) return fallback();
        const [n, text] = item;
        if (n === 0) {
          if (Number.isSafeInteger(text)) held.delete(text);
          return;
        }
        deliver(n, text);
        if (fast()) dc.send(JSON.stringify([0, n]));
      } catch {
        fallback();
      }
    };
    dc.onclose = dc.onerror = fallback;
  }
  function init() {
    pc = new RTCPeerConnection({ iceServers: [] });
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || ended || fast()) return;
      const data = candidate.toJSON();
      if (signaled) send(['ice', data]);
      else early.push(data);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') fallback();
    };
    pc.ondatachannel = (e) => attach(e.channel);
    limit = setTimeout(fallback, 8500);
  }
  async function describe(desc) {
    await pc.setLocalDescription(desc);
    if (ended) return;
    send([desc.type, { sdp: desc.sdp, type: desc.type }]);
    signaled = true;
    for (const c of early) send(['ice', c]);
    early.length = 0;
  }
  async function begin() {
    if (!host || ended || !globalThis.RTCPeerConnection) return;
    try {
      init();
      attach(pc.createDataChannel(label, { ordered: true }));
      await describe(await pc.createOffer());
    } catch {
      fallback();
    }
  }
  async function input(packet) {
    if (!Array.isArray(packet) || packet.length !== 2) return drop();
    const [kind, data] = packet;
    if (typeof kind === 'number') {
      deliver(kind, data);
      return;
    }
    if (ended || fast() || !globalThis.RTCPeerConnection) return;
    try {
      if (kind === 'offer' && !host && !pc && description(data, 'offer')) {
        init();
        await pc.setRemoteDescription(data);
        await describe(await pc.createAnswer());
      } else if (kind === 'answer' && host && pc && !offered && description(data, 'answer')) {
        offered = true;
        await pc.setRemoteDescription(data);
      } else if (
        kind === 'ice' &&
        pc?.remoteDescription &&
        ++ice <= 32 &&
        typeof data?.candidate === 'string' &&
        data.candidate.length < 2048
      ) {
        await pc.addIceCandidate(data).catch(() => {});
      }
    } catch {
      fallback();
    }
  }
  return {
    begin,
    input,
    fast,
    bind(fn) {
      notify = fn;
    },
    send(text) {
      if (typeof text !== 'string' || text.length > 150000) return drop();
      const n = ++seq;
      if (fast() && dc.bufferedAmount < 196608 && held.size < 144 && text.length <= 12000) {
        const data = JSON.stringify([n, text]);
        if (bytes(data).length <= 56000) {
          try {
            dc.send(data);
            held.set(n, { text, at: Date.now() });
            return;
          } catch {
            fallback();
          }
        }
      }
      send([n, text]);
    },
    close() {
      held.clear();
      waiting.clear();
      notify = null;
      fallback();
    },
  };
}

function tunnel(opts) {
  const { host, game, code, registered, channel, failed, progress } = opts;
  const cap = opts.cap || { tower: 4, north: 3, goose: 3 }[game];
  const base = { game, code, token: key(24) },
    peers = new Map(),
    drop = new Set();
  let keys,
    id = '',
    ended = false,
    active = false,
    request,
    timer,
    wake = 0,
    lastData = 0,
    down = 0,
    retry = 0,
    ready = false;
  const context = (a, b, n) => [game, code, a, b, n].join('/');
  const current = (rec) => !ended && peers.get(rec.id) === rec;
  function schedule(delay = 0) {
    if (ended) return;
    if (active) {
      wake = 1;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(tick, delay);
  }
  function leave() {
    if (!id) return;
    fetch(API, {
      method: 'POST',
      body: JSON.stringify({ ...base, op: 'exit', id }),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      redirect: 'error',
      keepalive: true,
    }).catch(() => {});
  }
  function stop() {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    window.removeEventListener('online', resume);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('pagehide', hide);
    if (id) {
      request?.abort();
      leave();
    }
    for (const rec of peers.values()) rec.stream.close();
    peers.clear();
  }
  function hide(e) {
    if (!e.persisted) stop();
  }
  function resume() {
    if (!document.hidden) schedule();
  }
  function fail(reason) {
    if (ended) return;
    const lost = [...peers.values()].map((r) => r.lost);
    stop();
    failed(reason);
    for (const fn of lost) fn?.();
  }
  function remove(rec, local = false) {
    if (!current(rec)) return;
    peers.delete(rec.id);
    rec.stream.close();
    if (!host) {
      stop();
      rec.lost?.();
      return;
    }
    if (local) {
      drop.add(rec.id);
      schedule();
    }
    rec.lost?.();
  }
  async function add(item) {
    if (drop.has(item.id) || ended) return;
    const rec = { id: item.id, received: 0, next: 0, frames: [], saving: 0 };
    try {
      rec.secret = await keys.link(item.pub);
    } catch {
      if (!host) return fail('房间信息不完整，请重新加入');
      drop.add(item.id);
      schedule();
      return;
    }
    if (ended) return;
    const stream = (rec.stream = accelerate(
      host,
      (packet) => {
        if (!current(rec)) return;
        const part = JSON.stringify(packet);
        rec.saving += part.length;
        if (rec.saving > 1024 * 1024 || rec.frames.length >= 384) return remove(rec, true);
        rec.frames.push(part);
        lastData = Date.now();
        if (!active) schedule(8);
        else wake = 1;
      },
      () => remove(rec, true),
    ));
    peers.set(rec.id, rec);
    channel({
      get fast() {
        return stream.fast();
      },
      send(text) {
        if (current(rec)) stream.send(text);
      },
      close() {
        remove(rec, true);
      },
      bind(fn, lost) {
        stream.bind(fn);
        rec.lost = lost;
      },
    });
    if (current(rec)) stream.begin();
  }
  async function pack(rec) {
    if (rec.sent || !rec.frames.length) return;
    const parts = [];
    let length = 0;
    while (rec.frames.length) {
      const first = rec.frames[0],
        size = bytes(first).length;
      if (size > 210000) return remove(rec, true);
      if (length && size + length > 92000) break;
      length += size + 1;
      parts.push(rec.frames.shift());
      rec.saving -= first.length;
    }
    const n = ++rec.next;
    rec.sent = [
      rec.id,
      n,
      await seal(rec.secret, context(id, rec.id, n), bytes('[' + parts.join(',') + ']')),
    ];
  }
  async function message() {
    if (!id) {
      keys ??= await roomPair();
      return { ...base, op: host ? 'open' : 'join', pub: keys.pub, cap };
    }
    const out = [],
      ack = [];
    let size = 0;
    for (const rec of peers.values()) {
      await pack(rec);
      if (!current(rec)) continue;
      ack.push([rec.id, rec.received]);
      if (rec.sent && size + rec.sent[2].length < 352000) {
        size += rec.sent[2].length;
        out.push(rec.sent);
      }
    }
    return { ...base, op: 'sync', id, ack, out, drop: [...drop].slice(0, 5) };
  }
  async function handle(data, msg) {
    if (data.error) {
      const reasons = {
        full: '房间已满，请向同学确认',
        missing: host ? '房间已过期，请重新建房' : NO_ROOM,
        session: '房间已关闭，请重新加入',
        occupied: 'occupied',
      };
      return fail(reasons[data.error] || '房间异常，请重新进入');
    }
    if (!Array.isArray(data.peers) || !Array.isArray(data.inbox) || !data.id || (id && data.id !== id))
      throw Error('room');
    if (!id) {
      id = data.id;
      if (ended) {
        leave();
        return;
      }
    }
    if (ended) return;
    for (const name of msg.drop || []) drop.delete(name);
    if (!ready) {
      ready = true;
      if (host) registered(code);
      else progress?.('正在同步房间…');
    }
    if (ended) return;
    for (const rec of peers.values()) if (!data.peers.some((p) => p.id === rec.id)) remove(rec);
    for (const item of data.peers) {
      if (!peers.has(item.id)) await add(item);
      const rec = peers.get(item.id);
      if (rec?.sent && item.ack >= rec.sent[1]) {
        rec.sent = null;
        lastData = Date.now();
      }
    }
    for (const [from, n, box] of data.inbox) {
      const rec = peers.get(from);
      if (!rec || n <= rec.received) continue;
      if (n !== rec.received + 1) {
        remove(rec, true);
        continue;
      }
      try {
        const packets = await unseal(rec.secret, context(from, id, n), box);
        if (!Array.isArray(packets) || packets.length > 384) throw Error('frame');
        rec.received = n;
        lastData = Date.now();
        for (const p of packets) if (current(rec)) await rec.stream.input(p);
      } catch {
        remove(rec, true);
      }
    }
  }
  async function tick() {
    if (active || ended) return;
    active = true;
    wake = 0;
    let limit, delay;
    try {
      const msg = await message();
      if (ended) return;
      request = new AbortController();
      limit = setTimeout(() => request.abort(), id ? 5000 : 3500);
      const r = await fetch(API, {
        method: 'POST',
        credentials: 'omit',
        signal: request.signal,
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        body: JSON.stringify(msg),
      });
      if (!r.ok) throw Error('unavailable');
      const data = await r.json();
      if (data.v !== 1) throw Error('protocol');
      await handle(data, msg);
      if (ended) return;
      if (down) {
        down = 0;
        retry = 0;
        opts.recovery?.(false);
      }
      const links = [...peers.values()],
        hot = Date.now() - lastData < 5000;
      delay = links.some((x) => x.frames.length || x.sent)
        ? 35
        : !links.length
          ? 560
          : links.every((x) => x.stream.fast())
            ? 2600
            : game === 'north' && hot
              ? 45
              : hot
                ? 130
                : 420;
    } catch {
      if (ended) return;
      down ||= Date.now();
      if (!id && retry >= 1) return fail('unavailable');
      if (Date.now() - down > 23000) return fail('连接中断，请重新进入房间');
      if (id) {
        progress?.('正在恢复连接…');
        opts.recovery?.(true);
      }
      delay = Math.min(1800, 320 * 2 ** retry++) + Math.floor(Math.random() * 140);
      wake = 0;
    } finally {
      active = false;
      clearTimeout(limit);
      if (!ended) schedule(wake ? 8 : delay);
    }
  }
  return {
    start() {
      if (ended) return;
      window.addEventListener('online', resume);
      window.addEventListener('pagehide', hide);
      document.addEventListener('visibilitychange', resume);
      schedule();
    },
    stop,
  };
}
// A 9-prefix is reserved for a fallback PeerJS room. Discovery is never
// mixed across providers, and credentials never appear in invitations.
function signal(options) {
  const opts = { game: 'north', ...options };
  let running,
    closed = false;
  function fallback(code) {
    if (closed) return;
    opts.mode?.('direct');
    running = direct({ ...opts, code, registered: () => opts.registered?.(code) });
    running.start();
  }
  function start() {
    if (closed) return;
    if (running) {
      running.start();
      return;
    }
    if (opts.code.startsWith('9') || typeof window === 'undefined') return fallback(opts.code);
    const unavailable = () => {
      if (opts.host && globalThis.RTCPeerConnection && globalThis.WebSocket) {
        opts.progress?.('正在切换为直连…');
        fallback(roomCode(true));
      } else opts.failed('联机服务未连通，请检查网络后重试');
    };
    if (!globalThis.crypto?.subtle || !globalThis.fetch || !globalThis.AbortController)
      return unavailable();
    opts.mode?.('server');
    running = tunnel({
      ...opts,
      failed: (reason) => {
        if (closed) return;
        if (reason === 'unavailable') unavailable();
        else opts.failed(reason);
      },
    });
    running.start();
  }
  return {
    start,
    stop() {
      closed = true;
      running?.stop();
    },
  };
}
module.exports = {
  signal,
  roomCode,
  key,
  seed,
  description,
  NO_SERVICE,
  NO_ROOM,
  invitation,
  present,
  consume,
  wechat,
};
