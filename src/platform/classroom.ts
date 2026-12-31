import type { OpenRoom, PeerWire } from './peer.js';
import { roomPanel } from './room-ui.js';

class RoomError extends Error {}
const ticket = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');

// A ticket covers one join attempt, not the student's identity. Acknowledged
// cursors and ordered sends live in memory only. Never replay an action into
// a different session, never consult Internet pairing from the classroom.
export const openClassroom: OpenRoom = (host, ready, invite, size = 2) => {
  roomPanel(
    host,
    true,
    ready,
    (events, code) => {
      let id = '',
        closed = false,
        connected = false,
        reliable = false;
      let fifo = Promise.resolve();
      let sent = 0,
        ack = 0,
        roster = [1, size];
      let notice: HTMLElement | undefined;
      let stalled = 0;
      function teammates() {
        if (!connected || closed || wire.recovering || !stalled) return;
        if (!notice) {
          notice = document.createElement('div');
          notice.id = 'tower-net';
          notice.setAttribute('role', 'status');
          notice.style.cssText =
            'position:fixed;z-index:50;bottom:max(9px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);border-radius:18px;background:#132c43ee;color:#ffe3a8;white-space:nowrap;padding:7px 14px;font:600 13px system-ui;pointer-events:none';
          document.body.append(notice);
        }
        notice.textContent = stalled + ' 位队友正在重连';
      }
      const delayed = new Set<string>();
      const inflight = new Set<AbortController>();
      const wake = new Set<() => void>();
      function network(name: string, down: boolean) {
        if (closed) return;
        if (down) {
          if (!wire.recovering) {
            notice?.remove();
            notice = undefined;
          }
          delayed.add(name);
        } else if (delayed.delete(name) === false) return;
        wire.recovering = delayed.size > 0;
        if (wire.recovering) {
          if (!connected) events.progress('正在重连教室，请保持此页面打开…');
          else if (!notice) {
            notice = document.createElement('div');
            notice.id = 'tower-net';
            notice.setAttribute('role', 'status');
            notice.style.cssText =
              'position:fixed;z-index:50;top:max(9px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);border:1px solid #ffc983;border-radius:18px;background:#132c43;color:#ffe3a8;white-space:nowrap;padding:8px 16px;font:600 14px system-ui;pointer-events:none';
            notice.textContent = '正在重连教室 · 答题计时继续';
            document.body.append(notice);
          }
        } else {
          notice?.remove();
          notice = undefined;
          if (!connected && id) events.roster(roster[0]!, roster[1]!);
          teammates();
        }
      }
      function resume() {
        for (const next of wake) next();
      }
      function offline() {
        network('poll', true);
        for (const req of inflight) req.abort();
      }
      const post = async (name: string, fields: Record<string, unknown> = {}) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), name === 'poll' ? 11000 : 4800);
        inflight.add(controller);
        try {
          const res = await fetch('./desk/' + name, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, ...fields }),
            keepalive: name === 'leave',
            signal: controller.signal,
            credentials: 'omit',
            cache: 'no-store',
          });
          if (!res.ok && res.status < 500) {
            const detail = await res.json().catch(() => ({}));
            throw new RoomError(detail.error || '房间已关闭，请重新建房');
          }
          if (!res.ok) throw Error('教室暂时繁忙');
          const result = await res.json();
          if (result.closed) throw new RoomError(result.error || '房间已关闭，请重新建房');
          return result;
        } finally {
          inflight.delete(controller);
          clearTimeout(timeout);
        }
      };
      async function exchange(name: string, fields: Record<string, unknown>) {
        const started = Date.now();
        for (let retry = 0; !closed; retry++) {
          try {
            const result = await post(
              name,
              name === 'poll' && retry ? { ...fields, retry: true } : fields,
            );
            network(name, false);
            return result;
          } catch (err) {
            if (
              closed ||
              err instanceof RoomError ||
              (id && !reliable) ||
              Date.now() - started > 26500
            )
              throw err;
            network(name, true);
            await new Promise<void>((resolve) => {
              function next() {
                wake.delete(next);
                clearTimeout(timer);
                resolve();
              }
              const timer = setTimeout(
                next,
                Math.min(1600, 240 * 2 ** retry) + Math.random() * 120,
              );
              wake.add(next);
            });
          }
        }
        throw new RoomError();
      }
      function hide(e: PageTransitionEvent) {
        if (!e.persisted) close();
      }
      function close() {
        if (closed) return;
        closed = true;
        notice?.remove();
        window.removeEventListener('pagehide', hide);
        window.removeEventListener('online', resume);
        window.removeEventListener('offline', offline);
        window.removeEventListener('pageshow', resume);
        resume();
        // Let an outstanding membership request complete so it can be released.
        if (id) {
          for (const req of inflight) req.abort();
          void post('leave').catch(() => {});
        }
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
          const seq = ++sent;
          // Capture immutable messages before the next game action.
          const fields = JSON.parse(JSON.stringify({ data, to, seq }));
          fifo = fifo
            .then(async () => {
              if (!closed) await exchange('send', fields);
            })
            .catch(fail);
        },
      };
      async function connect() {
        const data = await exchange(host ? 'create' : 'join', { code, size, ticket: ticket() });
        id = data.id;
        reliable = data.stream === 1;
        if (closed) {
          void post('leave').catch(() => {});
          return;
        }
        if (host) events.code(data.code);
        if (host) events.roster(1, data.size);
        while (!closed) {
          const batch = await exchange('poll', { ack });
          for (const packet of reliable ? (batch.items ?? []) : [batch]) {
            if (closed) return;
            if (reliable) {
              if (packet.seq <= ack) continue;
              if (packet.seq !== ack + 1) throw new RoomError('请重新连接教室');
            }
            if (typeof packet.stalled === 'number') {
              stalled = packet.stalled;
              if (!wire.recovering) {
                notice?.remove();
                notice = undefined;
                teammates();
                if (!connected && stalled) events.progress(stalled + ' 位队友正在重连');
                if (!connected && !stalled) events.roster(roster[0]!, roster[1]!);
              }
            }
            if (packet.count) {
              roster = [packet.count, packet.size];
              events.roster(packet.count, packet.size);
            }
            if (packet.ready && !connected) {
              connected = true;
              events.ready(wire);
              teammates();
            }
            if (packet.data && connected) wire.receive(packet.data, packet.from);
            if (reliable) ack = packet.seq;
          }
        }
      }
      window.addEventListener('pagehide', hide);
      window.addEventListener('online', resume);
      window.addEventListener('offline', offline);
      window.addEventListener('pageshow', resume);
      void connect().catch(fail);
      return close;
    },
    invite,
  );
};
