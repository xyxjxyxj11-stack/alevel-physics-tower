// Optional, transient pairing for a teacher-controlled local network. Run by
// hand only. The public Pages build also works without this process.
import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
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
export function classroom(host = '127.0.0.1', port = 48755) {
  if (host !== '127.0.0.1' && !lan.test(host)) throw Error('只允许局域网');
  const html = readFileSync(new URL('../dist/web/index.html', import.meta.url), 'utf8').replace(
    '<head>',
    '<head><meta name="physics-classroom" content="2">',
  );
  const js = readFileSync(new URL('../dist/web/app.js', import.meta.url));
  const rooms = new Map(),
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
      if (member.pending) reply(member.pending, { closed: true });
      member.pending = null;
      member.mail.length = 0;
    }
  }
  function enqueue(room, index, obj) {
    const target = room.members[index];
    if (!target) return;
    if (target.pending) {
      reply(target.pending, obj);
      target.pending = null;
    } else if (target.mail.length < 256) target.mail.push(obj);
    else finish(room);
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
    room.members.splice(i, 1);
    room.members.forEach((m, seat) => {
      keys.get(m.id).seat = seat;
    });
    reportRoster(room);
  }
  function add(room) {
    const seat = room.members.length;
    const member = { id: key(), mail: [], pending: null, seen: Date.now() };
    room.members.push(member);
    keys.set(member.id, { room, member, seat });
    return member.id;
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    const authority = host + ':' + server.address().port;
    const ip = req.socket.remoteAddress;
    if (req.headers.host !== authority || !(ip === '127.0.0.1' || lan.test(ip)))
      return reply(res, {}, 403);
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && ['/', '/index.html', '/app.js'].includes(path)) {
      const script = path === '/app.js';
      res.writeHead(200, {
        'Content-Type': script ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
      });
      res.end(script ? js : html);
      return;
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
          return reply(res, { code, size, id: add(room) });
        }
        const room = rooms.get(msg.code);
        if (!room || room.members.length >= room.size)
          return reply(res, { error: '房间不存在或已满' }, 404);
        const id = add(room);
        reportRoster(room);
        return reply(res, { id, size: room.size });
      }
      const auth = keys.get(msg.id);
      if (!auth) return reply(res, { closed: true }, 410);
      const { room, member, seat } = auth;
      member.seen = Date.now();
      if (path === '/desk/send') {
        if (!msg.data || room.members.length !== room.size) return reply(res, {}, 400);
        if (seat !== 0) {
          if (msg.to !== undefined) return reply(res, {}, 400);
          enqueue(room, 0, { from: seat, data: msg.data });
        } else if (msg.to !== undefined) {
          if (!Number.isInteger(msg.to) || msg.to < 1 || msg.to >= room.size)
            return reply(res, {}, 400);
          enqueue(room, msg.to, { from: 0, data: msg.data });
        } else for (let i = 1; i < room.size; i++) enqueue(room, i, { from: 0, data: msg.data });
        return reply(res, { ok: true });
      }
      if (path === '/desk/poll') {
        if (member.pending) return reply(res, {}, 409);
        if (member.mail.length) return reply(res, member.mail.shift());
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
      const expired = r.members.find((m) => Date.now() - m.seen > 32000);
      if (expired) depart(r, expired);
    }
    for (const [ip, times] of attempts) if (times.at(-1) < Date.now() - 30000) attempts.delete(ip);
  }, 3000);
  sweep.unref();
  server.on('close', () => clearInterval(sweep));
  return server.listen(port, host);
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
