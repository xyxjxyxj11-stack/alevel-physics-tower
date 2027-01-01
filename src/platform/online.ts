import { openRoom as manualRoom, type OpenRoom, type PeerWire } from './peer.js';
import { roomPanel, type RoomEvents } from './room-ui.js';
import {
  NO_SERVICE,
  description,
  present,
  roomCode,
  signal,
  type Matcher,
  type Wire,
} from './room-link.cjs';

export function gameDescription(
  value: unknown,
  type: 'offer' | 'answer',
): value is RTCSessionDescriptionInit {
  return description(value, type);
}

// Only the host assigns seats. Keep a room open while the team assembles,
// then hand the very same ordered links to TeamController.
function online(host: boolean, events: RoomEvents, entered: string, size: number) {
  const links = new Map<Wire, number>();
  let matcher: Matcher,
    closed = false,
    started = false,
    tries = 0;
  let timer = 0,
    heartbeat = 0;
  const seen = new Map<Wire, number>();
  function close() {
    if (closed) return;
    closed = true;
    if (host) present('');
    window.clearTimeout(timer);
    window.clearInterval(heartbeat);
    seen.clear();
    window.removeEventListener('pagehide', close);
    links.clear();
    matcher?.stop();
  }
  function fail(reason: string) {
    if (closed) return;
    close();
    if (started) team.lost();
    else events.fail(reason);
  }
  const team: PeerWire = {
    host,
    close,
    lost() {},
    receive() {},
    send(value, to) {
      if (!started || closed) return;
      const packet = JSON.stringify(value);
      for (const [link, seat] of links) if (to === undefined || to === seat) link.send(packet);
    },
  };
  function begin() {
    if (closed || started) return;
    started = true;
    window.clearTimeout(timer);
    if (host) present('');
    // During play a vanished tab needs a bounded grace period. An idle
    // classroom lobby can still wait for its full transport lease.
    let lastCheck = Date.now();
    for (const link of links.keys()) seen.set(link, lastCheck);
    heartbeat = window.setInterval(() => {
      const now = Date.now();
      for (const link of links.keys()) {
        if (now - lastCheck > 5200) seen.set(link, now); // resumed from the background
        if (now - (seen.get(link) ?? now) > 11000) return fail('队友已离线');
        link.send('{"room":"ping"}');
      }
      lastCheck = now;
    }, 2400);
    events.ready(team);
  }
  function roster() {
    if (!host || closed || started) return;
    const count = links.size + 1;
    if (count === size) {
      begin();
      team.send({ room: 'start' });
    } else {
      events.roster(count, size);
      for (const link of links.keys()) link.send(JSON.stringify({ room: 'wait', count, size }));
    }
  }
  function attach(link: Wire) {
    if (closed || started || links.size >= (host ? size - 1 : 1)) {
      link.close();
      return;
    }
    let seat = host ? 1 : 0;
    while ([...links.values()].includes(seat)) seat++;
    links.set(link, seat);
    link.bind(
      (text) => {
        if (closed || !links.has(link)) return;
        try {
          if (text.length > 60000) return link.close();
          const packet = JSON.parse(text);
          seen.set(link, Date.now());
          if (packet?.room === 'ping') return;
          if (started) team.receive(packet, seat);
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
          link.close();
        }
      },
      () => {
        seen.delete(link);
        if (!links.delete(link) || closed) return;
        if (!host || started) fail('连接已断开，请重新加入');
        else roster();
      },
    );
    if (host) roster();
    else timer = window.setTimeout(() => fail('等待超时，请重新加入'), 305000);
  }
  function register() {
    matcher = signal({
      game: 'tower',
      host,
      code: host ? roomCode() : entered,
      cap: size,
      registered(code) {
        if (closed) return;
        events.code(code);
        present(code);
        roster();
      },
      channel: attach,
      progress(text) {
        if (!started) events.progress(text);
      },
      recovery(down) {
        team.recovering = down;
        if (!down && !started) {
          if (host) roster();
          else events.progress('连接已恢复，等待队友');
        }
      },
      failed(reason) {
        if (closed) return;
        if (host && !started && !links.size && reason === 'occupied' && ++tries < 4) {
          matcher.stop();
          register();
        } else if (!started || reason !== NO_SERVICE) {
          fail(reason === 'occupied' ? '请重新建房' : reason);
        }
      },
    });
    matcher.start();
  }
  window.addEventListener('pagehide', close);
  register();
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
