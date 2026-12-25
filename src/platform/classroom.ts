import type { OpenRoom, PeerWire } from './peer.js';
import { roomPanel } from './room-ui.js';

// Only enabled by the opt-in classroom server. No public signaling or ICE.
export const openClassroom: OpenRoom = (host, ready, invite, size = 2) => {
  roomPanel(
    host,
    true,
    ready,
    (events, code) => {
      let id = '',
        closed = false,
        connected = false;
      let fifo = Promise.resolve();
      const post = async (name: string, fields: Record<string, unknown> = {}) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), name === 'poll' ? 16000 : 9000);
        try {
          const res = await fetch('/desk/' + name, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, ...fields }),
            keepalive: name === 'leave',
            signal: controller.signal,
            credentials: 'omit',
            cache: 'no-store',
          });
          const result = await res.json();
          if (!res.ok || result.closed) throw Error(result.error || '房间已关闭，请重新建房');
          return result;
        } finally {
          clearTimeout(timeout);
        }
      };
      function close() {
        if (closed) return;
        closed = true;
        window.removeEventListener('pagehide', close);
        if (id) void post('leave').catch(() => {});
      }
      function fail(error: unknown) {
        if (closed) return;
        close();
        if (connected) wire.lost();
        else
          events.fail(
            error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
              ? error.message
              : '无法连接教室，请检查教室网络',
          );
      }
      const wire: PeerWire = {
        host,
        close,
        lost: () => {},
        receive: () => {},
        send(data, to) {
          fifo = fifo
            .then(async () => {
              if (!closed) await post('send', { data, to });
            })
            .catch(fail);
        },
      };
      function begin() {
        if (connected || closed) return;
        connected = true;
        events.ready(wire);
      }
      async function connect() {
        const data = await post(host ? 'create' : 'join', { code, size });
        id = data.id;
        if (closed) {
          void post('leave').catch(() => {});
          return;
        }
        if (host) events.code(data.code);
        if (host) events.roster(1, data.size);
        while (!closed) {
          const packet = await post('poll');
          if (closed) return;
          if (packet.count) events.roster(packet.count, packet.size);
          if (packet.ready) begin();
          if (packet.data && connected) wire.receive(packet.data, packet.from);
        }
      }
      window.addEventListener('pagehide', close);
      void connect().catch(fail);
      return close;
    },
    invite,
  );
};
