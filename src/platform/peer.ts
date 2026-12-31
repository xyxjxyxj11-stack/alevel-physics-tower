// Two devices exchange an offer and an answer manually. No signaling service,
// account, analytics, STUN or TURN. Only a data channel is negotiated.
export interface PeerWire {
  host: boolean;
  recovering?: boolean;
  send(payload: unknown, to?: number): void;
  close(): void;
  receive: (message: any, from?: number) => void;
  lost: () => void;
}
export type OpenRoom = (
  host: boolean,
  onReady: (wire: PeerWire) => void,
  invitation?: string,
  size?: import('../core/team.js').PartySize,
) => void;

export async function packSignal(sdp: string, host: boolean) {
  let bytes = new TextEncoder().encode(sdp);
  const gzip =
    typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
  if (gzip) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const code = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
  return (host ? 'PT2O' : 'PT2A') + (gzip ? 'Z' : 'R') + code;
}

export async function unpackSignal(
  text: string,
  wantOffer: boolean,
): Promise<RTCSessionDescriptionInit> {
  const code = (text.split('#duo=').pop() || '').trim().replace(/\s/g, '');
  if (
    code.length > 10000 ||
    !code.startsWith(wantOffer ? 'PT2O' : 'PT2A') ||
    !/^PT2[OA][ZR][\w-]+$/.test(code)
  )
    throw Error('请检查是否完整复制了对方的' + (wantOffer ? '邀请' : '回执'));
  const bytes = Uint8Array.from(
    atob(code.slice(5).replaceAll('-', '+').replaceAll('_', '/')),
    (x) => x.charCodeAt(0),
  );
  let sdp = '';
  if (code[4] === 'Z') {
    if (typeof DecompressionStream === 'undefined') throw Error('请换用新版浏览器，或选择同屏玩');
    const reader = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'))
      .getReader();
    const decoder = new TextDecoder();
    while (true) {
      const r = await reader.read();
      if (r.done) break;
      sdp += decoder.decode(r.value, { stream: true });
      if (sdp.length > 16000) {
        await reader.cancel();
        throw Error('无效的房间信息');
      }
    }
    sdp += decoder.decode();
  } else sdp = new TextDecoder().decode(bytes);
  if (
    !sdp.startsWith('v=0') ||
    sdp.match(/^m=/gm)?.length !== 1 ||
    !/^m=application .*DTLS\/SCTP webrtc-datachannel/m.test(sdp) ||
    !/^a=fingerprint:sha-256 /im.test(sdp) ||
    !/^a=ice-ufrag:/m.test(sdp) ||
    /^a=candidate:(?!.* typ host(?:\s|$))/m.test(sdp)
  )
    throw Error('只支持本游戏的局域网数据邀请');
  return { type: wantOffer ? 'offer' : 'answer', sdp };
}

async function iceCode(pc: RTCPeerConnection, host: boolean) {
  const desc = host ? await pc.createOffer() : await pc.createAnswer();
  await pc.setLocalDescription(desc);
  if (pc.iceGatheringState !== 'complete')
    await new Promise<void>((ok) => {
      const done = () => {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', check);
        ok();
      };
      const check = () => {
        if (pc.iceGatheringState === 'complete') done();
      };
      const timer = setTimeout(done, 5000);
      pc.addEventListener('icegatheringstatechange', check);
      check();
    });
  const sdp = pc.localDescription?.sdp;
  if (!sdp || !sdp.includes('a=candidate:'))
    throw Error('浏览器未提供局域网地址，请用系统浏览器或同屏玩');
  return packSignal(sdp, host);
}

export const openRoom: OpenRoom = (host, ready, invitation) => {
  const dialog = document.createElement('dialog');
  dialog.id = 'duo-room';
  dialog.setAttribute('aria-labelledby', 'duo-title');
  // No remote strings are interpreted as HTML.
  dialog.innerHTML = `<style>
#duo-room{margin:auto;width:min(92vw,428px);max-height:90dvh;overflow:auto;color:#f1f1e9;background:#101f36;
 border-radius:20px;border:1px solid #456079;padding:23px;touch-action:auto;line-height:1.5;font-size:14px}
#duo-room::backdrop{background:#020912cd}
#duo-room *{font-family:inherit} #duo-room h2{font-size:21px;letter-spacing:1px}
#duo-room small{display:block;font-size:12px;color:#8fe6dc;letter-spacing:2px}
#duo-room textarea{display:block;resize:none;width:100%;height:64px;color:#d7ebf5;border:1px solid #47647c;
 background:#081529;border-radius:9px;padding:10px;font:13px/20px monospace;user-select:text;-webkit-user-select:text;touch-action:auto}
#duo-room label,#duo-room p{display:block;margin:12px 0 6px;color:#dce6f5}
#duo-room button{background:#ffc873;font-weight:700;border:0;border-radius:11px;
 color:#12243a;width:100%;padding:12px 8px;margin-top:8px;font-size:15px;cursor:pointer}
#duo-room button:disabled{opacity:.4} #duo-room #room-cancel{background:#263c56;color:#e4edf4}
#duo-room #room-info{font-size:13px;color:#89e3db;min-height:20px}
#duo-room #room-note{font-size:12px;color:#aabdd2}
</style>
<small>PHYSICS TOWER　/　CO-OP</small><h2 id="duo-title"></h2><p id="room-help"></p>
<div id="room-local"><label for="room-code"></label><textarea id="room-code" readonly spellcheck="false"></textarea><button id="room-copy">复制</button></div>
<div id="room-remote"><label for="room-input"></label><textarea id="room-input" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="11000"></textarea><button id="room-connect"></button></div>
<p id="room-info" role="status" aria-live="polite"></p><p id="room-note">只与信任的同学交换连接信息。双方可看到彼此的局域网连接信息和本局操作。校园网隔离设备时可返回同屏组队。</p>
<button id="room-cancel">返回组队</button>`;
  const find = <T extends HTMLElement>(id: string) => dialog.querySelector<T>('#' + id)!;
  const input = find<HTMLTextAreaElement>('room-input'),
    code = find<HTMLTextAreaElement>('room-code');
  const copy = find<HTMLButtonElement>('room-copy'),
    connect = find<HTMLButtonElement>('room-connect');
  const status = find('room-info'),
    help = find('room-help');
  const local = find('room-local'),
    remote = find('room-remote');
  find('duo-title').textContent = host ? '创建双人房间' : '加入双人房间';
  help.textContent = host
    ? '连接同一 Wi-Fi。把邀请发给队友，保持本页打开，再粘贴队友发回的回执。'
    : '和房主连接同一 Wi-Fi。粘贴邀请，生成回执并发回房主，保持本页打开。';
  if (!host) remote.after(local);
  local.querySelector('label')!.textContent = host ? '1　发给队友的邀请' : '2　发给房主的回执';
  remote.querySelector('label')!.textContent = host ? '2　粘贴队友回执' : '1　粘贴房主邀请';
  connect.textContent = host ? '确认连接' : '生成回执';
  copy.textContent = host ? '复制邀请' : '复制回执';
  input.placeholder = host ? 'PT2A…' : '邀请链接或 PT2O…';
  input.value = invitation ?? '';
  local.hidden = !host;
  copy.disabled = true;
  connect.disabled = host;
  document.body.appendChild(dialog);
  dialog.showModal();
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.value);
      status.textContent = '已复制，发给队友后请留在本页';
    } catch {
      code.focus();
      code.select();
      code.setSelectionRange(0, code.value.length);
      status.textContent = '已选中，请长按或按 ⌘C 复制';
    }
  };
  let pc: RTCPeerConnection | undefined,
    connected = false,
    stopped = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timeout);
    pc?.close();
    dialog.remove();
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  find('room-cancel').onclick = close;
  function failure(error: unknown) {
    if (stopped) return;
    status.textContent =
      error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
        ? error.message
        : '连接未建立。检查回执是否属于本次邀请，或重新建房。';
    if (!pc?.remoteDescription) connect.disabled = false;
  }
  function attach(channel: RTCDataChannel) {
    if (channel.label !== 'ial-coop-v2' || connected) {
      channel.close();
      return;
    }
    const wire: PeerWire = {
      host,
      send(payload) {
        if (channel.readyState === 'open') channel.send(JSON.stringify(payload));
      },
      close,
      receive: () => {},
      lost: () => {},
    };
    channel.onopen = () => {
      if (stopped || connected) return;
      connected = true;
      clearTimeout(timeout);
      dialog.close();
      dialog.remove();
      ready(wire);
    };
    channel.onmessage = ({ data }) => {
      if (typeof data !== 'string' || data.length > 60000 || !connected || stopped) return;
      try {
        wire.receive(JSON.parse(data));
      } catch {
        lose();
      }
    };
    const lose = () => {
      if (stopped) return;
      if (connected) {
        close();
        wire.lost();
      } else failure(Error('未能直连，请检查两端 Wi-Fi 或返回同屏组队'));
    };
    channel.onclose = lose;
    channel.onerror = lose;
    pc!.onconnectionstatechange = () => {
      if (pc?.connectionState === 'failed') lose();
      if (pc?.connectionState === 'disconnected') {
        setTimeout(() => {
          if (pc?.connectionState === 'disconnected') lose();
        }, 1800);
      }
    };
  }
  async function setup() {
    if (!window.RTCPeerConnection) throw Error('当前浏览器不支持直连，请用系统浏览器或同屏玩');
    pc = new RTCPeerConnection({ iceServers: [] });
    if (host) {
      status.textContent = '正在生成邀请…';
      attach(pc.createDataChannel('ial-coop-v2', { ordered: true }));
      const token = await iceCode(pc, true);
      code.value =
        location.protocol === 'https:'
          ? location.origin + location.pathname + '#duo=' + token
          : token;
      copy.disabled = false;
      connect.disabled = false;
      status.textContent = '邀请已就绪';
    } else pc.ondatachannel = (event) => attach(event.channel);
  }
  setup().catch(failure);
  connect.onclick = async () => {
    if (!pc || connected) return;
    connect.disabled = true;
    status.textContent = '正在核对本次连接…';
    try {
      const remoteSignal = await unpackSignal(input.value, !host);
      if (stopped) return;
      await pc.setRemoteDescription(remoteSignal);
      if (!host) {
        code.value = await iceCode(pc, false);
        local.hidden = false;
        copy.disabled = false;
        status.textContent = '请把回执发给房主，连上后自动开局';
      } else status.textContent = '正在与队友建立直连…';
      timeout = setTimeout(() => {
        if (!connected) status.textContent = '仍未连接。请确认房主已填回执，两端网络允许设备互访。';
      }, 20000);
    } catch (error) {
      failure(error);
    }
  };
};
