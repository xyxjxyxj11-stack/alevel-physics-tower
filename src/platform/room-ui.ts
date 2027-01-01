import { wechat } from './room-link.cjs';
import { paintInvite } from './invite-qr.js';
import type { PeerWire, OpenRoom } from './peer.js';

export type RoomEvents = {
  code: (code: string) => void;
  progress: (text: string) => void;
  roster: (count: number, size: number) => void;
  fail: (text: string) => void;
  ready: (wire: PeerWire) => void;
};
type Start = (events: RoomEvents, code: string) => () => void;

export function readRoomCode(text: string, classroom: boolean) {
  const clean = text
    .trim()
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!classroom) {
    const shared = /[?&]alRoom=([1-9]\d{5})(?:[&#]|$)/.exec(clean);
    if (shared) return shared[1]!;
  }
  const fragment = classroom ? '#desk=' : '#duo=';
  if (clean.includes(fragment)) {
    const code = clean.slice(clean.lastIndexOf(fragment) + fragment.length);
    return /^\d{6}$/.test(code) ? code : '';
  }
  return /^[\d\s-]*$/.test(clean) ? clean.replace(/[\s-]/g, '').slice(0, 7) : '';
}

// Both transports use the same controls. The classroom server never invokes
// the Internet transport, including on failure, retry, or a mismatched link.
export function roomPanel(
  host: boolean,
  classroom: boolean,
  ready: (wire: PeerWire) => void,
  start: Start,
  invite?: string,
  manual?: OpenRoom,
) {
  const el = document.createElement('dialog');
  el.className = 'tower-room';
  el.id = classroom ? 'classroom' : 'quick-room';
  el.setAttribute('aria-labelledby', 'invite-title');
  const cancelId = classroom ? 'leaveDesk' : 'room-cancel';
  el.innerHTML =
    `<style>
.tower-room{color-scheme:dark;color:#f1f6fa;box-sizing:border-box;background:linear-gradient(156deg,#192e46,#101e33 60%);
 border:1px solid #476580;border-radius:21px;width:min(92vw,384px);max-width:96vw;padding:22px;margin:auto;overflow:auto;
 max-height:94vh;max-height:94dvh;touch-action:auto;overscroll-behavior:contain;box-shadow:0 18px 70px #0007;
 font:15px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft Yahei",sans-serif;text-align:center}
.tower-room::backdrop{background:#020918d9}
.tower-room *{box-sizing:border-box;font-family:inherit;margin:0;touch-action:auto}
.tower-room [hidden]{display:none!important}
.tower-room header,.tower-room footer,.tower-room section{display:flex;align-items:center;justify-content:space-between;gap:9px}
.tower-room header{margin-bottom:12px}
.tower-room header span{color:#86e5d6;letter-spacing:1px;line-height:23px;font-size:12px;padding:1px 8px;border-radius:7px;background:#183b47}
.tower-room h2{font-weight:750;font-size:21px;letter-spacing:1px}
.tower-room canvas{display:block;position:static;margin:0 auto 3px;max-width:100%;max-height:min(38vh,238px);
 max-height:min(38dvh,238px);height:auto;aspect-ratio:1;object-fit:contain;image-rendering:pixelated;border-radius:9px}
.tower-room output,.tower-room input{display:block;margin:8px auto;color:#ffd181;letter-spacing:.17em;text-indent:.17em;
 font:700 clamp(30px,9vw,38px)/1.22 ui-monospace,monospace;letter-spacing:.15em;text-align:center;
 user-select:text;-webkit-user-select:text;width:100%}
.tower-room output{margin:6px auto}
.tower-room input{background:#0b172b;border-radius:12px;border:1px solid #6686a5;padding:12px 2px;margin:19px auto 6px}
.tower-room input::placeholder{color:#71859d}
.tower-room input:focus{outline:2px solid #72dac7;outline-offset:2px}
.tower-room input[readonly]{opacity:.8}
.tower-room input.share-link{font:14px/1.5 monospace;color:#deedfa;letter-spacing:0;text-indent:0;padding:8px}
.tower-room button{border-radius:11px;cursor:pointer;color:#102037;font-weight:700;background:#ffc46e;border:0;
 padding:12px 6px;flex:1;font-size:16px;min-height:45px;width:100%}
.tower-room button:disabled{opacity:.5;cursor:default}
.tower-room button:focus-visible{outline:2px solid #fff;outline-offset:2px}
.tower-room small{display:block;font-size:14px;color:#8de4d7;line-height:20px;margin:8px 0 14px;min-height:20px}
.tower-room small[data-error]{color:#ffaf9f}
.tower-room .share{background:#73e2cc}
.tower-room footer{margin-top:8px}
.tower-room footer button{color:#cfdeec;background:#263b54;font-size:14px}
.tower-room footer .manual{background:transparent;color:#aac4da;font-weight:500}
.tower-room details,.tower-room .privacy{color:#a9bdcf;font-size:12px;margin-top:13px}
.tower-room summary{cursor:pointer}
.tower-room details p{text-align:left;padding-top:8px}
@media(max-height:630px){.tower-room{padding:14px 17px}.tower-room header{margin-bottom:8px}
 .tower-room canvas{max-width: min(36vh,100%)}.tower-room output{font-size:31px;margin:3px auto}
 .tower-room small{margin:5px 0 8px}.tower-room details,.tower-room .privacy{margin-top:7px}}
</style><header><h2 id="invite-title"></h2><span></span></header>
<div class="ticket" hidden><canvas role="img" aria-label="扫码加入房间"></canvas><output aria-label="六位房间码"></output></div>
<div class="entry" hidden><input autocomplete="off" autocapitalize="off" inputmode="numeric" enterkeyhint="go"
 spellcheck="false" aria-label="六位房间码" placeholder="······" maxlength="512"></div>
<small role="status" aria-live="polite"></small>
<section hidden><button class="copy">复制邀请链接</button><button class="share">分享给队友</button></section>
<input class="share-link" aria-label="邀请链接" readonly hidden>
<div class="confirm"><button id="room-submit"></button></div>
<footer><button class="manual">双人直连</button><button id="${cancelId}">返回组队</button></footer>
` +
    (classroom
      ? '<p class="privacy">同一教室网络 · 仅连接教师电脑</p>'
      : '<details><summary>仅邀请认识的队友 · 联机说明</summary><p>同一 Wi-Fi 或不同网络都能组队。房间服务临时转发加密消息，能直连时自动提速。备用直连用 PeerJS 配对，队友可能看到网络地址。请保留游戏在前台。</p></details>');
  const find = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
  const input = find<HTMLInputElement>('.entry input'),
    link = find<HTMLInputElement>('.share-link');
  const status = find('small'),
    ticket = find('.ticket'),
    buttons = find('section');
  const confirm = find<HTMLButtonElement>('#room-submit');
  const share = find<HTMLButtonElement>('.share');
  const manualButton = find<HTMLButtonElement>('.manual');
  let active = true,
    busy = false,
    attempt = 0,
    stop = () => {};
  find('h2').textContent = host ? '邀请队友' : '输入房间码';
  find('header span').textContent = classroom ? '教室组队' : '组队挑战';
  find('.entry').hidden = host;
  confirm.textContent = '加入房间';
  confirm.hidden = host;
  confirm.disabled = true;
  manualButton.hidden = !manual;
  const mini = !classroom && wechat();
  const copy = find<HTMLButtonElement>('.copy');
  if (mini) copy.textContent = '复制房间码';
  share.hidden = mini || typeof navigator.share !== 'function';
  status.textContent = host ? '正在建房…' : '输入六位数字或粘贴邀请链接';
  function detach() {
    active = false;
    window.removeEventListener('pagehide', close);
    el.close();
    el.remove();
  }
  function close() {
    if (!active) return;
    detach();
    stop();
  }
  function launch(code = '') {
    if (!active || busy) return;
    if (!host && !/^\d{6}$/.test(code)) {
      status.textContent = '请输入六位数字';
      return;
    }
    const token = ++attempt;
    const current = () => active && attempt === token;
    busy = true;
    input.readOnly = true;
    input.blur();
    confirm.disabled = true;
    confirm.hidden = host;
    delete status.dataset.error;
    status.textContent = host ? '正在建房…' : '正在寻找房间…';
    const fail = (text: string) => {
      if (!current()) return;
      ++attempt;
      busy = false;
      stop();
      input.readOnly = false;
      confirm.disabled = false;
      confirm.hidden = false;
      confirm.textContent = host ? '重新建房' : '重新加入';
      ticket.hidden = buttons.hidden = link.hidden = true;
      status.dataset.error = '';
      status.textContent = text;
      if (!host) input.select();
    };
    try {
      stop = start(
        {
          code(digits) {
            if (!current()) return;
            const url =
              location.origin + location.pathname + (classroom ? '#desk=' : '#duo=') + digits;
            const canvas = find<HTMLCanvasElement>('canvas');
            link.value = url;
            find<HTMLOutputElement>('output').value = digits;
            canvas.hidden = !paintInvite(canvas, url);
            ticket.hidden = buttons.hidden = false;
            status.textContent = canvas.hidden
              ? '把房间码告诉队友'
              : '队友扫码或输入房间码即可加入';
          },
          roster(count, size) {
            if (!current()) return;
            find('header span').textContent =
              (classroom ? '教室 ' : '已到 ') + count + ' / ' + size + ' 人';
            status.textContent = host
              ? '队友扫码或输入房间码 · 还差 ' + (size - count) + ' 人'
              : '已加入，等待另外 ' + (size - count) + ' 人';
          },
          progress(text) {
            if (!current()) return;
            status.textContent = text;
          },
          fail,
          ready(wire) {
            if (!current()) {
              wire.close();
              return;
            }
            detach();
            ready(wire);
          },
        },
        code,
      );
    } catch {
      fail('连接未建立，请换用系统浏览器重试');
    }
  }
  el.oncancel = (e) => {
    e.preventDefault();
    close();
  };
  find('#' + cancelId).onclick = close;
  manualButton.onclick = () => {
    close();
    manual?.(host, ready);
  };
  find('.copy').onclick = async () => {
    const value = mini ? find<HTMLOutputElement>('output').value : link.value;
    try {
      await navigator.clipboard.writeText(value);
      if (!buttons.hidden) status.textContent = mini ? '房间码已复制' : '邀请链接已复制';
    } catch {
      if (buttons.hidden) return;
      link.value = value;
      link.hidden = false;
      link.focus();
      link.select();
      link.setSelectionRange(0, link.value.length);
      status.textContent = '已选中，长按复制';
    }
  };
  share.onclick = async () => {
    try {
      await navigator.share({ title: '星轨全科塔 · 邀请组队', url: link.value });
    } catch (err) {
      if (!buttons.hidden && (err as Error)?.name !== 'AbortError')
        status.textContent = '请改用复制链接';
    }
  };
  input.oninput = () => {
    if (busy) return;
    const value = readRoomCode(input.value, classroom);
    const invalid = value.length > 6 || (!value && !!input.value);
    input.value = invalid ? '' : value;
    delete status.dataset.error;
    status.textContent = invalid ? '请输入六位数字' : '输入六位数字或粘贴邀请链接';
    confirm.textContent = '加入房间';
    confirm.disabled = input.value.length !== 6;
    if (!confirm.disabled) launch(input.value);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      launch(input.value);
    }
  };
  confirm.onclick = () => launch(input.value);
  document.body.append(el);
  el.showModal();
  window.addEventListener('pagehide', close);
  if (host) launch();
  else if (invite && /^\d{6}$/.test(invite)) {
    input.value = invite;
    launch(invite);
  } else input.focus();
}
