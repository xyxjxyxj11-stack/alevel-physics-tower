import { openRoom as manualRoom, type OpenRoom, type PeerWire } from './peer.js';
import { roomPanel, type RoomEvents } from './room-ui.js';

// PeerServer Cloud for discovery + WebRTC signaling only. No SDK, room list,
// analytics, TURN credentials, or game/roster data on the signaling socket.
const endpoint = 'wss://0.peerjs.com/peerjs';
const hostPrefix = 'pt50h-';
const guestPrefix = 'pt50g-';
const channelName = 'ial-coop-v5';
const noService = '无法连接配对服务，请重试或换个网络';
const noRoom = '房间码无效、已过期或房间已满';
const noPath = '设备无法直连，试试同一 Wi-Fi 或改用同屏组队';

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

// One public code, one signaling socket and one independent ordered data
// channel per guest. Peers never negotiate directly with other guests.
type Link = {
  remote: string;
  id: string;
  slot: number;
  rtc: RTCPeerConnection;
  channel?: RTCDataChannel;
  open: boolean;
  candidates: number;
  timeout?: number;
  grace?: number;
};
function online(host: boolean, events: RoomEvents, entered: string, size: number) {
  const links = new Map<string, Link>();
  let closed = false,
    connected = false,
    opened = false,
    attempts = 0,
    code = entered;
  let ws: WebSocket | undefined, timer: number | undefined, heartbeat: number | undefined;
  const deadline = (ms: number, text: string) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fail(text), ms);
  };
  function stopSignal() {
    window.clearInterval(heartbeat);
    window.clearTimeout(timer);
    const socket = ws;
    ws = undefined;
    socket?.close();
  }
  const current = (link: Link) => !closed && links.get(link.remote) === link;
  function discard(link: Link) {
    links.delete(link.remote);
    window.clearTimeout(link.grace);
    window.clearTimeout(link.timeout);
    link.channel?.close();
    link.rtc.close();
  }
  function close() {
    if (closed) return;
    closed = true;
    window.removeEventListener('pagehide', close);
    stopSignal();
    for (const link of links.values()) discard(link);
  }
  function fail(reason: string) {
    if (closed) return;
    close();
    if (connected) wire.lost();
    else events.fail(reason);
  }
  function drop(link: Link) {
    if (!current(link)) return;
    if (!host || connected) return fail(noPath);
    // A guest can leave while waiting. Keep the QR and the other guests.
    discard(link);
    roster();
  }
  function sendPacket(link: Link, data: string) {
    if (!current(link)) return;
    if (link.channel?.readyState !== 'open') return drop(link);
    try {
      link.channel.send(data);
    } catch {
      drop(link);
    }
  }
  const wire: PeerWire = {
    host,
    close,
    lost: () => {},
    receive: () => {},
    send(message, to) {
      if (!connected || closed) return;
      const data = JSON.stringify(message);
      for (const link of links.values())
        if (to === undefined || to === link.slot) sendPacket(link, data);
    },
  };
  function begin() {
    if (closed || connected) return;
    connected = true;
    stopSignal();
    events.ready(wire);
  }
  function roster() {
    if (!host || closed || connected) return;
    const guests = [...links.values()].filter((link) => link.open);
    const count = guests.length + 1;
    if (count === size) {
      begin();
      wire.send({ room: 'start' });
      return;
    }
    events.roster(count, size);
    for (const guest of guests) sendPacket(guest, JSON.stringify({ room: 'wait', count, size }));
  }
  function attach(link: Link, c: RTCDataChannel) {
    if (!current(link) || link.channel || c.label !== channelName || !c.ordered) {
      c.close();
      return;
    }
    link.channel = c;
    c.onmessage = ({ data }) => {
      if (!current(link)) return;
      if (typeof data !== 'string' || data.length > 60000) return drop(link);
      try {
        const packet = JSON.parse(data);
        if (connected) wire.receive(packet, link.slot);
        else if (!host && packet.room === 'start') begin();
        else if (
          !host &&
          packet.room === 'wait' &&
          [2, 3, 4].includes(packet.size) &&
          Number.isInteger(packet.count) &&
          packet.count >= 1 &&
          packet.count < packet.size
        )
          events.roster(packet.count, packet.size);
      } catch {
        drop(link);
      }
    };
    c.onclose = c.onerror = () => drop(link);
    const markOpen = () => {
      if (!current(link) || link.open) return;
      window.clearTimeout(link.timeout);
      link.open = true;
      if (host) roster();
      else {
        stopSignal();
        deadline(305000, '等待超时，请重新加入');
      }
    };
    c.onopen = markOpen;
    if (c.readyState === 'open') markOpen();
  }
  function signal(link: Link, type: string, fields: Record<string, unknown>) {
    if (!current(link) || connected || link.open) return;
    if (ws?.readyState !== WebSocket.OPEN) {
      if (!link.rtc.remoteDescription) return drop(link);
      return;
    }
    ws.send(
      JSON.stringify({
        type,
        dst: link.remote,
        payload: { type: 'data', connectionId: link.id, ...fields },
      }),
    );
  }
  async function negotiate(remote: string, id: string, offer?: RTCSessionDescriptionInit) {
    if (closed || links.has(remote) || links.size >= size - 1) return;
    let slot = 0;
    if (host) {
      slot = 1;
      while ([...links.values()].some((l) => l.slot === slot)) slot++;
    }
    const rtc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const link: Link = { remote, id, slot, rtc, open: false, candidates: 0 };
    links.set(remote, link);
    if (host) link.timeout = window.setTimeout(() => drop(link), 22000);
    else deadline(13000, noRoom);
    const early: RTCIceCandidateInit[] = [];
    let described = false;
    rtc.onicecandidate = ({ candidate }) => {
      if (!candidate || !current(link) || link.open) return;
      if (!described) early.push(candidate.toJSON());
      else signal(link, 'CANDIDATE', { candidate: candidate.toJSON() });
    };
    const monitor = () => {
      if (!current(link)) return;
      if (rtc.connectionState === 'failed' || rtc.iceConnectionState === 'failed')
        return drop(link);
      if (rtc.connectionState === 'disconnected' || rtc.iceConnectionState === 'disconnected') {
        link.grace ??= window.setTimeout(() => drop(link), 8000);
      } else {
        window.clearTimeout(link.grace);
        link.grace = undefined;
      }
    };
    rtc.oniceconnectionstatechange = rtc.onconnectionstatechange = monitor;
    try {
      if (offer) {
        rtc.ondatachannel = ({ channel }) => attach(link, channel);
        await rtc.setRemoteDescription(offer);
      } else attach(link, rtc.createDataChannel(channelName, { ordered: true }));
      if (!current(link)) return;
      const desc = offer ? await rtc.createAnswer() : await rtc.createOffer();
      if (!current(link)) return;
      await rtc.setLocalDescription(desc);
      if (!current(link)) return;
      signal(link, offer ? 'ANSWER' : 'OFFER', {
        label: channelName,
        serialization: 'raw',
        reliable: true,
        sdp: { type: desc.type, sdp: desc.sdp },
      });
      described = true;
      for (const candidate of early) signal(link, 'CANDIDATE', { candidate });
      early.length = 0;
    } catch {
      drop(link);
    }
  }
  async function receive(data: string) {
    if (data.length > 31000) return;
    const { type, payload: p, src } = JSON.parse(data) ?? {};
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
        roster();
        deadline(300000, '房间已过期，请重新建房');
      } else await negotiate(hostPrefix + code, 'dc_' + token());
      return;
    }
    if (!opened) return;
    const link = links.get(src);
    if (type === 'EXPIRE' && !host && !links.get(hostPrefix + code)?.rtc.remoteDescription)
      return fail(noRoom);
    if (type === 'LEAVE' && link && !link.rtc.remoteDescription) return drop(link);
    if (p?.type !== 'data') return;
    if (
      host &&
      type === 'OFFER' &&
      !link &&
      links.size < size - 1 &&
      typeof src === 'string' &&
      src.startsWith(guestPrefix) &&
      /^[a-f0-9]{32}$/.test(src.slice(guestPrefix.length)) &&
      typeof p.connectionId === 'string' &&
      /^dc_[a-f0-9]{32}$/.test(p.connectionId) &&
      p.label === channelName &&
      gameDescription(p.sdp, 'offer')
    ) {
      await negotiate(src, p.connectionId, p.sdp);
      return;
    }
    if (!link || link.id !== p.connectionId || link.open) return;
    if (
      !host &&
      type === 'ANSWER' &&
      !link.rtc.remoteDescription &&
      gameDescription(p.sdp, 'answer')
    ) {
      events.progress('已找到队友，正在连接…');
      deadline(22000, noPath);
      await link.rtc.setRemoteDescription(p.sdp);
    } else if (
      type === 'CANDIDATE' &&
      link.rtc.remoteDescription &&
      ++link.candidates < 96 &&
      typeof p.candidate?.candidate === 'string' &&
      p.candidate.candidate.length <= 2048
    ) {
      await link.rtc.addIceCandidate(p.candidate).catch(() => {});
    }
  }
  function register() {
    if (host) code = roomCode();
    const id = host ? hostPrefix + code : guestPrefix + token();
    const socket = (ws = new WebSocket(endpoint + '?key=peerjs&id=' + id + '&token=' + token()));
    deadline(11000, noService);
    // Install each description before dispatching the corresponding candidates.
    let fifo = Promise.resolve();
    socket.onmessage = ({ data }) => {
      if (typeof data !== 'string') return;
      fifo = fifo
        .then(async () => {
          if (socket === ws && !closed && !connected) await receive(data);
        })
        .catch(() => {
          if (socket === ws) fail(links.size ? noPath : noService);
        });
    };
    socket.onclose = socket.onerror = () => {
      if (socket !== ws || closed || connected) return;
      if (links.size !== size - 1 || [...links.values()].some((l) => !l.rtc.remoteDescription))
        fail(noService);
    };
  }
  if (!window.RTCPeerConnection || !window.WebSocket || !window.crypto?.getRandomValues)
    queueMicrotask(() => fail('请用系统浏览器打开，或改用同屏组队'));
  else {
    register();
    window.addEventListener('pagehide', close);
  }
  return close;
}
export const openQuickRoom: OpenRoom = (host, ready, invite, size = 2) => {
  if (location.protocol === 'file:' || invite?.startsWith('PT2O'))
    return manualRoom(host, ready, invite);
  roomPanel(
    host,
    false,
    ready,
    (events, code) => online(host, events, code, size),
    invite,
    host && size > 2 ? undefined : manualRoom,
  );
};
