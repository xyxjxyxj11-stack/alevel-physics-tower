// Optional, transient pairing for a teacher-controlled local network. Run by
// hand only. The public Pages build also works without this process.
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const lan = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/;
function chooseLan() {
  const list = Object.entries(networkInterfaces()).flatMap(([name, rows]) =>
    (rows ?? [])
      .filter(
        (row) =>
          row.family === 'IPv4' &&
          !row.internal &&
          lan.test(row.address) &&
          /^(?:en\d+|eth\d+|wl\w+|Wi-Fi|Ethernet)$/i.test(name),
      )
      .map((row) => row.address),
  );
  if (!list.length) throw Error('没有可用的教室局域网，请先连接校园 Wi-Fi。');
  return list[0];
}
const key = () => randomBytes(24).toString('hex');
// Static files can be revalidated. All room traffic below remains no-store.
function asset(value, type) {
  const raw = Buffer.from(value);
  const zip = gzipSync(raw, { level: 5 });
  const tag = 'W/"' + createHash('sha256').update(raw).digest('hex').slice(0, 24) + '"';
  return (req, res) => {
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('ETag', tag);
    res.setHeader('Cache-Control', 'private, no-cache');
    if (req.headers['if-none-match'] === tag) return res.writeHead(304).end();
    const gz = /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] || '');
    const body = gz ? zip : raw;
    if (gz) res.setHeader('Content-Encoding', 'gzip');
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Content-Length': body.length });
    res.end(body);
  };
}

// The classroom launcher can dispatch requests on a shared port without
// opening extra interfaces. The standalone command retains its own listener.
export function classroom(host = '127.0.0.1', port = 48755, mounted = false) {
  if (host !== '127.0.0.1' && !lan.test(host)) throw Error('只允许局域网');
  const html = readFileSync(new URL('../dist/web/index.html', import.meta.url), 'utf8').replace(
    '<head>',
    '<head><meta name="physics-classroom" content="2">',
  );
  const js = readFileSync(new URL('../dist/web/app.js', import.meta.url));
  const page = asset(html, 'text/html');
  const script = asset(js, 'text/javascript');
  const rooms = new Map(),
    joins = new Map(),
    keys = new Map(),
    attempts = new Map();
  function reply(res, obj, code = 200) {
    if (!res || res.writableEnded || res.destroyed) return;
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
  }
  function finish(room) {
    if (rooms.get(room.code) !== room) return;
    rooms.delete(room.code);
    for (const member of room.members) {
      keys.delete(member.id);
      joins.delete(member.ticket);
      if (member.pending) reply(member.pending, { closed: true });
      member.pending = null;
      member.mail.length = 0;
    }
  }
  // Each new client confirms a contiguous receive cursor. Keep packets until
  // acknowledgement, even after a successful HTTP write (Wi-Fi can drop it).
  function deliver(member, res) {
    if (!member.ticket) return reply(res, member.mail.shift());
    const items = member.mail.slice(0, 16);
    member.offered = Math.max(member.offered, items.at(-1).seq);
    reply(res, { items });
  }
  function enqueue(room, index, obj) {
    const target = room.members[index];
    if (!target || !keys.has(target.id)) return;
    if (target.mail.length >= 256) return finish(room);
    target.mail.push(target.ticket ? { ...obj, seq: ++target.next } : obj);
    if (target.pending) {
      deliver(target, target.pending);
      target.pending = null;
    }
  }
  function reportRoster(room) {
    const count = room.members.length;
    room.members.forEach((_, seat) =>
      enqueue(room, seat, count === room.size ? { ready: true } : { count, size: room.size }),
    );
  }
  function depart(room, member) {
    // Only an unfilled lobby can swap guests. Never reuse a seat during play.
    const i = room.members.indexOf(member);
    if (i <= 0 || room.members.length === room.size) return finish(room);
    keys.delete(member.id);
    if (member.pending) reply(member.pending, { closed: true });
    joins.delete(member.ticket);
    room.members.splice(i, 1);
    room.members.forEach((m, seat) => {
      keys.get(m.id).seat = seat;
    });
    reportRoster(room);
  }
  function add(room, ticket, ip, host) {
    const seat = room.members.length;
    const member = {
      id: key(),
      mail: [],
      pending: null,
      seen: Date.now(),
      ticket,
      sent: 0,
      next: 0,
      ack: 0,
      offered: 0,
    };
    room.members.push(member);
    keys.set(member.id, { room, member, seat });
    const result = {
      id: member.id,
      size: room.size,
      ...(host && { code: room.code }),
      ...(ticket && { stream: 1 }),
    };
    if (ticket) joins.set(ticket, { ip, host, room, member, result });
    return result;
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    const authority = host + ':' + (mounted ? port : server.address().port);
    const ip = req.socket.remoteAddress;
    if (req.headers.host !== authority || !(ip === '127.0.0.1' || lan.test(ip)))
      return reply(res, {}, 403);
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && ['/', '/index.html', '/app.js'].includes(path)) {
      return (path === '/app.js' ? script : page)(req, res);
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== 'http://' + authority ||
      req.headers['content-type'] !== 'application/json'
    )
      return reply(res, {}, 403);
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const part of req) {
        body += part;
        if (body.length > 32000) return reply(res, {}, 413);
      }
      const msg = JSON.parse(body);
      if (path === '/desk/create' || path === '/desk/join') {
        const ticket =
          typeof msg.ticket === 'string' && /^[a-f0-9]{32}$/.test(msg.ticket) ? msg.ticket : '';
        const prior = ticket && joins.get(ticket);
        if (prior) {
          if (
            prior.ip !== ip ||
            prior.host !== (path === '/desk/create') ||
            (prior.host ? prior.room.size !== msg.size : prior.room.code !== msg.code)
          )
            return reply(res, {}, 409);
          prior.member.seen = Date.now();
          return reply(res, prior.result);
        }
        const recent = (attempts.get(ip) ?? []).filter((time) => Date.now() - time < 30000);
        if (recent.length >= 12) return reply(res, { error: '尝试过于频繁，请稍后再试' }, 429);
        recent.push(Date.now());
        attempts.set(ip, recent);
        if (path === '/desk/create') {
          if (rooms.size >= 40) return reply(res, { error: '教室已满，请稍后再试' }, 503);
          let code;
          do {
            code = String(randomInt(100000, 1000000));
          } while (rooms.has(code));
          const size = msg.size === undefined ? 2 : msg.size;
          if (![2, 3, 4].includes(size)) return reply(res, { error: '请选择 2 至 4 人' }, 400);
          const room = { code, size, members: [] };
          rooms.set(code, room);
          return reply(res, add(room, ticket, ip, true));
        }
        const room = rooms.get(msg.code);
        if (!room || room.members.length >= room.size)
          return reply(res, { error: '房间不存在或已满' }, 404);
        const result = add(room, ticket, ip, false);
        reportRoster(room);
        return reply(res, result);
      }
      const auth = keys.get(msg.id);
      if (!auth) return reply(res, { closed: true }, 410);
      const { room, member, seat } = auth;
      member.seen = Date.now();
      if (path === '/desk/send') {
        if (!msg.data || room.members.length !== room.size) return reply(res, {}, 400);
        if (member.ticket) {
          if (!Number.isSafeInteger(msg.seq) || msg.seq < 1 || msg.seq > member.sent + 1)
            return reply(res, {}, 409);
          if (msg.seq <= member.sent) return reply(res, { ok: true });
        }
        if (seat !== 0) {
          if (msg.to !== undefined) return reply(res, {}, 400);
          enqueue(room, 0, { from: seat, data: msg.data });
        } else if (msg.to !== undefined) {
          if (!Number.isInteger(msg.to) || msg.to < 1 || msg.to >= room.size)
            return reply(res, {}, 400);
          enqueue(room, msg.to, { from: 0, data: msg.data });
        } else for (let i = 1; i < room.size; i++) enqueue(room, i, { from: 0, data: msg.data });
        if (member.ticket) member.sent = msg.seq;
        return reply(res, { ok: true });
      }
      if (path === '/desk/poll') {
        if (member.ticket) {
          if (!Number.isSafeInteger(msg.ack) || msg.ack < 0 || msg.ack > member.offered)
            return reply(res, {}, 409);
          if (msg.ack < member.ack) return reply(res, {});
          if (member.pending) {
            reply(member.pending, {});
            member.pending = null;
          }
          member.mail.splice(0, msg.ack - member.ack);
          member.ack = msg.ack;
        } else if (member.pending) return reply(res, {}, 409);
        if (member.mail.length) return deliver(member, res);
        if (member.ticket && msg.retry) return reply(res, {});
        member.pending = res;
        const timer = setTimeout(() => {
          if (member.pending === res) {
            member.pending = null;
            reply(res, {});
          }
        }, 8000);
        res.once('close', () => {
          clearTimeout(timer);
          if (member.pending === res) {
            member.pending = null;
            if (member.ticket) return; // allow the full grace period for retries
            const stamp = member.seen;
            setTimeout(() => {
              if (keys.has(member.id) && member.seen === stamp && !member.pending)
                depart(room, member);
            }, 1600).unref();
          }
        });
        return;
      }
      if (path === '/desk/leave') {
        depart(room, member);
        return reply(res, { ok: true });
      }
      reply(res, {}, 404);
    } catch {
      reply(res, {}, 400);
    }
  });
  const sweep = setInterval(() => {
    for (const r of rooms.values()) {
      const expired = r.members.find((m) => Date.now() - m.seen > (m.ticket ? 40000 : 32000));
      if (expired) {
        depart(r, expired);
        continue;
      }
      // Warn only on transitions. Do not reveal seat tokens or touch game clocks.
      const missing = r.members.filter((m) => Date.now() - m.seen >= 13000);
      const stalled = missing.length;
      if ((r.stalled || 0) !== stalled) {
        r.stalled = stalled;
        r.members.forEach((m, i) => {
          if (m.ticket) enqueue(r, i, { stalled: stalled - Number(missing.includes(m)) });
        });
      }
    }
    for (const [ip, times] of attempts) if (times.at(-1) < Date.now() - 30000) attempts.delete(ip);
  }, 3000);
  sweep.unref();
  server.classrooms = () =>
    Array.from(rooms.values(), (r) => ({
      code: r.code,
      size: r.size,
      count: r.members.length,
      online: r.members.filter((m) => Date.now() - m.seen < 13000).length,
      playing: r.members.length === r.size,
    }));
  server.on('close', () => {
    clearInterval(sweep);
    for (const room of rooms.values()) finish(room);
  });
  return mounted ? server : server.listen(port, host);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ip = process.argv.includes('--lan') ? chooseLan() : '127.0.0.1';
  const server = classroom(ip);
  server.on('listening', () => {
    console.log(
      '星轨全科塔 · 2–4 人教室\n同一 Wi-Fi 的同学请用浏览器打开 http://' +
        ip +
        ':48755/\n房主选人数建房，队友扫码或输入六位房间码。仅用于可信局域网，结束后按 Control+C 关闭。',
    );
  });
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? '教室端口已被占用，请检查是否重复启动。' : e.message);
    process.exitCode = 1;
  });
}
