import { openRoom as manualRoom, type OpenRoom, type PeerWire } from './peer.js';
import { roomPanel, type RoomEvents } from './room-ui.js';

// PeerServer Cloud for discovery + WebRTC signaling only. No SDK, room list,
// analytics, TURN credentials, or game/roster data on the signaling socket.
const endpoint = 'wss://0.peerjs.com/peerjs';
const hostPrefix = 'pt22h-';
const guestPrefix = 'pt22g-';
const channelName = 'ial-coop-v2';
const noService = '无法连接配对服务，请重试或换个网络';
const noRoom = '房间码无效、已过期或房间已满';
const noPath = '两台设备无法直连，试试同一 Wi-Fi 或改用同屏组队';

function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
function roomCode() {
  let x = 0;
  do {
    x = crypto.getRandomValues(new Uint32Array(1))[0]!;
  } while (x >= Math.floor(2 ** 32 / 900000) * 900000);
  return String(100000 + (x % 900000));
}
export function gameDescription(
  value: unknown,
  type: 'offer' | 'answer',
): value is RTCSessionDescriptionInit {
  const d = value as RTCSessionDescriptionInit;
  const sdp = d?.sdp;
  return (
    d?.type === type &&
    typeof sdp === 'string' &&
    sdp.length <= 16384 &&
    sdp.startsWith('v=0') &&
    sdp.match(/^m=/gm)?.length === 1 &&
    /^m=application \d+ (?:UDP\/)?DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp) &&
    /^a=fingerprint:sha-256 /im.test(sdp) &&
    /^a=ice-ufrag:/m.test(sdp)
  );
}

function online(host: boolean, events: RoomEvents, entered: string) {
  let closed = false,
    connected = false,
    opened = false,
    attempts = 0,
    hasDescription = false;
  let ws: WebSocket | undefined, pc: RTCPeerConnection | undefined;
  let code = entered,
    other = host ? '' : hostPrefix + code,
    connectionId = host ? '' : 'dc_' + token();
  let timer: number | undefined, heartbeat: number | undefined, grace: number | undefined;
  const pending: RTCIceCandidateInit[] = [];
  let candidates = 0;
  const deadline = (ms: number, text: string) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fail(text), ms);
  };
  const stopSignal = () => {
    window.clearInterval(heartbeat);
    window.clearTimeout(timer);
    const socket = ws;
    ws = undefined;
    socket?.close();
  };
  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('pagehide', close);
    stopSignal();
    window.clearTimeout(grace);
    pc?.close();
  };
  function fail(reason: string) {
    if (closed) return;
    close();
    if (connected) wire.lost();
    else events.fail(reason);
  }
  let channel: RTCDataChannel | undefined;
  const wire: PeerWire = {
    host,
    close,
    lost: () => {},
    receive: () => {},
    send(packet) {
      if (closed || !connected) return;
      if (!channel || channel.readyState !== 'open') return fail(noPath);
      try {
        channel.send(JSON.stringify(packet));
      } catch {
        fail(noPath);
      }
    },
  };
  const attach = (c: RTCDataChannel) => {
    if (closed || channel || c.label !== channelName || !c.ordered) {
      c.close();
      return;
    }
    channel = c;
    const begin = () => {
      if (connected || closed) return;
      connected = true;
      stopSignal();
      events.ready(wire);
    };
    c.onopen = begin;
    c.onmessage = ({ data }) => {
      if (closed || !connected) return;
      if (typeof data !== 'string' || data.length > 60000) return fail(noPath);
      try {
        wire.receive(JSON.parse(data));
      } catch {
        fail(noPath);
      }
    };
    c.onerror = c.onclose = () => fail(noPath);
    if (c.readyState === 'open') begin();
  };
  function send(type: string, fields: Record<string, unknown>) {
    if (connected || closed) return;
    if (ws?.readyState !== WebSocket.OPEN) return fail(noService);
    ws.send(JSON.stringify({ type, dst: other, payload: { type: 'data', connectionId, ...fields } }));
  }
  // Serialize inbound descriptions and candidates. The remote SDP must be
  // installed first. Trickle local candidates only after sending our SDP.
  async function negotiate(offer?: RTCSessionDescriptionInit) {
    if (pc || closed) return;
    events.progress(host ? '队友已到，正在连接…' : '正在寻找房间…');
    deadline(host ? 22000 : 13000, host ? noPath : noRoom);
    const rtc = (pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }));
    rtc.onicecandidate = ({ candidate }) => {
      if (!candidate || connected || closed) return;
      if (!hasDescription) pending.push(candidate.toJSON());
      else send('CANDIDATE', { candidate: candidate.toJSON() });
    };
    const monitor = () => {
      if (closed) return;
      if (rtc.connectionState === 'failed' || rtc.iceConnectionState === 'failed') return fail(noPath);
      if (rtc.connectionState === 'disconnected' || rtc.iceConnectionState === 'disconnected') {
        if (!grace) grace = window.setTimeout(() => fail(noPath), 8000);
      } else {
        window.clearTimeout(grace);
        grace = undefined;
      }
    };
    rtc.oniceconnectionstatechange = rtc.onconnectionstatechange = monitor;
    if (offer) {
      rtc.ondatachannel = ({ channel }) => attach(channel);
      await rtc.setRemoteDescription(offer);
    } else attach(rtc.createDataChannel(channelName, { ordered: true }));
    if (closed) return;
    const desc = offer ? await rtc.createAnswer() : await rtc.createOffer();
    if (closed) return;
    await rtc.setLocalDescription(desc);
    if (closed) return;
    send(offer ? 'ANSWER' : 'OFFER', {
      label: channelName,
      serialization: 'raw',
      reliable: true,
      sdp: { type: desc.type, sdp: desc.sdp },
    });
    hasDescription = true;
    for (const candidate of pending) send('CANDIDATE', { candidate });
    pending.length = 0;
  }
  async function receive(data: string) {
    if (data.length > 31000) return;
    const msg = JSON.parse(data);
    const { type, payload: p, src } = msg ?? {};
    if (type === 'ID-TAKEN' && !opened) {
      if (++attempts > 4) return fail(noService);
      stopSignal();
      register();
      return;
    }
    if (type === 'ERROR' || type === 'INVALID-KEY') return fail(noService);
    if (type === 'OPEN' && !opened) {
      opened = true;
      heartbeat = window.setInterval(() => {
        if (ws?.readyState === WebSocket.OPEN) ws.send('{"type":"HEARTBEAT"}');
      }, 5000);
      if (host) {
        events.code(code);
        deadline(300000, '房间已过期，请重新建房');
      } else await negotiate();
      return;
    }
    if (!opened) return;
    if (type === 'EXPIRE' && !host && !pc?.remoteDescription) return fail(noRoom);
    if (type === 'LEAVE' && src === other && !pc?.remoteDescription)
      return fail('队友已离开，请重新组队');
    if (p?.type !== 'data') return;
    if (
      host &&
      type === 'OFFER' &&
      !other &&
      typeof src === 'string' &&
      src.startsWith(guestPrefix) &&
      /^[a-f0-9]{32}$/.test(src.slice(guestPrefix.length)) &&
      typeof p.connectionId === 'string' &&
      /^dc_[a-f0-9]{32}$/.test(p.connectionId) &&
      p.label === channelName &&
      gameDescription(p.sdp, 'offer')
    ) {
      other = src;
      connectionId = p.connectionId;
      await negotiate(p.sdp);
      return;
    }
    if (!pc || src !== other || connectionId !== p.connectionId) return;
    if (!host && type === 'ANSWER' && !pc.remoteDescription && gameDescription(p.sdp, 'answer')) {
      events.progress('已找到队友，正在连接…');
      deadline(22000, noPath);
      await pc.setRemoteDescription(p.sdp);
    } else if (
      type === 'CANDIDATE' &&
      pc.remoteDescription &&
      ++candidates < 96 &&
      typeof p.candidate?.candidate === 'string' &&
      p.candidate.candidate.length <= 2048
    ) {
      await pc.addIceCandidate(p.candidate).catch(() => {});
    }
  }
  function register() {
    if (host) code = roomCode();
    const id = host ? hostPrefix + code : guestPrefix + token();
    const socket = (ws = new WebSocket(endpoint + '?key=peerjs&id=' + id + '&token=' + token()));
    deadline(11000, noService);
    let fifo = Promise.resolve();
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      fifo = fifo
        .then(async () => {
          if (socket === ws && !closed && !connected) await receive(data);
        })
        .catch(() => {
          if (socket === ws) fail(pc ? noPath : noService);
        });
    };
    socket.onclose = socket.onerror = () => {
      // ICE may already be exchanging checks. Let those finish even if the
      // other browser has opened its channel and left PeerServer first.
      if (socket === ws && !closed && !connected && !pc?.remoteDescription) fail(noService);
    };
  }
  if (!window.RTCPeerConnection || !window.WebSocket || !window.crypto?.getRandomValues) {
    queueMicrotask(() => fail('请用系统浏览器打开，或改用同屏组队'));
  } else {
    register();
    window.addEventListener('pagehide', close);
  }
  return close;
}

export const openQuickRoom: OpenRoom = (host, ready, invite) => {
  if (location.protocol === 'file:' || invite?.startsWith('PT2O'))
    return manualRoom(host, ready, invite);
  roomPanel(host, false, ready, (events, code) => online(host, events, code), invite, manualRoom);
};
