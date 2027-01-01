import { describe, expect, it, vi } from 'vitest';
import { inviteGrid } from '../src/platform/invite-qr.js';
import { readRoomCode } from '../src/platform/room-ui.js';
import { roomCode } from '../src/platform/room-link.cjs';
import { gameDescription } from '../src/platform/online.js';
import type { PeerWire } from '../src/platform/peer.js';
import { TeamController } from '../src/ui/team-controller.js';
import { makeTeam } from '../src/core/team.js';

describe('邀请和联机', () => {
  it('识别小程序网页的邀请参数，教室码不串房', () => {
    const link = 'https://school.example/games/tower/?alRoom=284289&src=share';
    expect(readRoomCode(link, false)).toBe('284289');
    expect(readRoomCode(link, true)).toBe('');
    expect(readRoomCode('?alRoom=2842891', false)).toBe('');
    for(let i=0;i<64;i++){
      expect(roomCode()).toMatch(/^[1-8]\d{5}$/);
      expect(roomCode(true)).toMatch(/^9\d{5}$/);
    }
  });
  it('允许输入、粘贴和全角数字，隔离教室邀请', () => {
    expect(readRoomCode(' １２３ ４５６ ', false)).toBe('123456');
    expect(readRoomCode('123-456', false)).toBe('123456');
    expect(readRoomCode('https://site.test/#duo=123456', false)).toBe('123456');
    expect(readRoomCode('https://site.test/#desk=123456', false)).toBe('');
    expect(readRoomCode('#duo=123456', true)).toBe('');
    expect(readRoomCode('#desk=123456', true)).toBe('123456');
    expect(readRoomCode('1234567', true)).not.toMatch(/^\d{6}$/);
    expect(readRoomCode('javascript:123456', false)).toBe('');
  });
  it('生成完整的扫码矩阵，过长时只提供链接和房间码', () => {
    for (const [length, n] of [
      [62, 33],
      [63, 37],
      [84, 37],
      [85, 41],
      [106, 41],
      [134, 41],
    ] as const) {
      const grid = inviteGrid('X'.repeat(length))!;
      expect(grid.length).toBe(n);
      expect(grid.every((row) => row.length === n && row.every((v) => v === 0 || v === 1))).toBe(true);
      expect(grid[0]!.slice(0, 8).join('')).toBe('11111110');
      expect(grid[1]!.slice(0, 8).join('')).toBe('10000010');
      expect(grid[2]!.slice(0, 8).join('')).toBe('10111010');
    }
    expect(inviteGrid('X'.repeat(135))).toBeNull();
  });
  it('只接受一条 WebRTC 游戏数据通道', () => {
    const sdp =
      'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 AB:CD\r\na=ice-ufrag:test\r\n';
    expect(gameDescription({ type: 'offer', sdp }, 'offer')).toBe(true);
    expect(gameDescription({ type: 'answer', sdp }, 'offer')).toBe(false);
    for (const bad of [
      sdp + 'm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n',
      sdp.repeat(2),
      sdp + 'a'.repeat(17000),
      sdp.replace('application', 'video'),
    ])
      expect(gameDescription({ type: 'offer', sdp: bad }, 'offer')).toBe(false);
  });
  it.each([true, false])('握手中断不会覆盖原始存档或锁死菜单 %s', (host) => {
    const ctrl = new TeamController();
    const old = makeTeam({ unitId: 'U5', rank: 'study', seed: 'saved' }).save;
    ctrl.saved = old;
    const wire: PeerWire = { host, send: vi.fn(), close: vi.fn(), receive: () => {}, lost: () => {} };
    ctrl.openRoom = (_, ready) => ready(wire);
    ctrl.connect(host, { ...old.config, seed: 'another' });
    expect(ctrl.saved).toBe(old);
    wire.lost();
    expect(ctrl.saved).toBe(old);
    expect(ctrl.wire).toBeNull();
    expect(ctrl.session).toBeNull();
    expect(ctrl.seat).toBeNull();
    expect(wire.close).toHaveBeenCalledOnce();
  });
});
