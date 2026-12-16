import type { OpenRoom, PeerWire } from './peer.js';

// Only enabled by the opt-in classroom server. All URLs are same-origin.
export const openClassroom: OpenRoom = (host, ready) => {
  const el = document.createElement('dialog');
  el.id = 'classroom';
  el.style.cssText =
    'background:#102039;border:1px solid #547a9c;border-radius:18px;margin:auto;width:min(400px,90vw);padding:26px;color:#e1ebf7;font:15px/1.7 sans-serif';
  el.innerHTML = `<style>#classroom::backdrop{background:#020b20dc}
#classroom button{border-radius:10px;padding:12px;background:#70e2ce;color:#0c1930;width:100%;font-size:16px;border:0;margin-top:15px;cursor:pointer}
#classroom input,#classroom output{box-sizing:border-box;width:100%;background:#081327;color:#ffcc75;display:block;font-weight:700;font-size:32px;text-align:center;letter-spacing:6px;border:1px solid #41698a;border-radius:10px;padding:12px;margin:16px auto 8px;-webkit-user-select:text;user-select:text}
#classroom #leaveDesk{background:#253c55;color:#efefef}
</style><h2>双人教室</h2><p></p><div></div><small role="status"></small><button id="leaveDesk">返回组队</button>`;
  const div = el.querySelector('div')!,
    info = el.querySelector('small')!;
  el.querySelector('p')!.textContent = host
    ? '把六位房间码告诉同一教室里的队友。'
    : '输入队友给你的六位房间码。';
  info.textContent = '仅供可信局域网使用，房间信息只保存在教师电脑的内存中。';
  div.innerHTML = host
    ? '<output>······</output>'
    : '<input type="text" inputmode="numeric" autocomplete="off" aria-label="六位房间码" maxlength="6"><button>加入房间</button>';
  document.body.append(el);
  el.showModal();
  let id = '',
    closed = false,
    connected = false;
  let fifo = Promise.resolve();
  const post = async (name: string, fields: Record<string, unknown> = {}) => {
    const res = await fetch('/desk/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...fields }),
      keepalive: name === 'leave',
      credentials: 'omit',
      cache: 'no-store',
    });
    const result = await res.json();
    if (!res.ok || result.closed) throw Error(result.error || '房间已关闭，请重新建房');
    return result;
  };
  function close() {
    if (closed) return;
    closed = true;
    el.remove();
    window.removeEventListener('pagehide', close);
    if (id) void post('leave').catch(() => {});
  }
  function fail() {
    if (closed) return;
    if (connected) {
      close();
      wire.lost();
    } else info.textContent = '教室已关闭或无法访问，请返回后重试。';
  }
  const wire: PeerWire = {
    host,
    close,
    lost: () => {},
    receive: () => {},
    send(data) {
      fifo = fifo
        .then(async () => {
          if (!closed) await post('send', { data });
        })
        .catch(fail);
    },
  };
  function begin() {
    if (connected || closed) return;
    connected = true;
    el.close();
    el.remove();
    ready(wire);
  }
  async function poll() {
    try {
      while (!closed) {
        const packet = await post('poll');
        if (closed) return;
        if (packet.ready) begin();
        if (packet.data && connected) wire.receive(packet.data);
      }
    } catch {
      fail();
    }
  }
  async function join(code?: string) {
    const btn = div.querySelector('button');
    if (btn) btn.disabled = true;
    try {
      const data = await post(host ? 'create' : 'join', { code });
      id = data.id;
      if (closed) {
        void post('leave').catch(() => {});
        return;
      }
      if (host) div.querySelector('output')!.value = data.code;
      else begin();
      void poll();
    } catch (e) {
      info.textContent = e instanceof Error ? e.message : '教室连接失败';
      if (btn) btn.disabled = false;
    }
  }
  el.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  el.querySelector<HTMLButtonElement>('#leaveDesk')!.onclick = close;
  window.addEventListener('pagehide', close);
  if (host) void join();
  else {
    const input = div.querySelector('input')!,
      btn = div.querySelector('button')!;
    input.focus();
    btn.onclick = () => {
      if (!/^\d{6}$/.test(input.value)) {
        info.textContent = '请输入六位数字';
        return;
      }
      void join(input.value);
    };
    input.onkeydown = (e) => {
      if (e.key === 'Enter') btn.click();
    };
  }
};
