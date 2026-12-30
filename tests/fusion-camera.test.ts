import { describe, it, expect, vi, afterEach } from 'vitest';
import { makeTeam, teamStep, type Seat } from '../src/core/team.js';
import { sound } from '../src/platform/sound.js';
import {
  bossCamera,
  moveBattleTargets,
  FUSION_CONTACT,
  IMPACT_LIFE,
} from '../src/ui/fusion-camera.js';
import { VfxManager } from '../src/ui/vfx.js';
import { CardFlames } from '../src/ui/card-flames.js';
import { PartyMotion } from '../src/ui/party-motion.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup(seat: Seat, power: 1 | 6 | 12, boss: boolean) {
  const game = makeTeam({
    unitId: 'U1',
    rank: 'study',
    size: 4,
    simultaneous: true,
    seed: 'CAMERA-1024',
    fusion: true,
  });
  expect(teamStep(game, 0, { type: 'route', index: 0 })).toBe(true);
  const f = game.fusion!;
  if (power !== 1) {
    f.multiplier = power;
    f.phase = 'active';
  }
  const fx = new VfxManager(),
    motion = new PartyMotion(fx, new CardFlames());
  const run = game.players[seat]!,
    board = run.battle!,
    foe = board.enemies[0]!;
  foe.tier = boss ? 'boss' : 'normal';
  foe.hp = foe.maxHp = 1000;
  foe.buffer = 0;
  board.hand = [{ uid: 'A', defId: 'card_vector_strike', upgraded: false }];
  const go = { type: 'play', uid: 'A', charge: false } as const;
  const observe = motion.observe(game, seat, go, seat, 0);
  expect(teamStep(game, seat, go)).toBe(true);
  observe?.(true);
  return { fx, game, board, foe };
}

describe('合体武器的打击停顿与镜头震颤', () => {
  it.each([6, 12] as const)(
    '四席 ×%i 的音效、扣血与镜头都在命中帧出现，冻结期间仍在震动',
    (power) => {
      const cue = vi.spyOn(sound, 'playFusionImpact').mockImplementation(() => {});
      for (const seat of [0, 1, 2, 3] as const) {
        cue.mockClear();
        const { fx, foe, board, game } = setup(seat, power, true);
        const persisted = JSON.stringify(game);
        const at = FUSION_CONTACT[seat],
          clip = fx.clip!,
          hold = power === 12 ? 0.096 : 0.075;
        expect(clip.beats[0]!.at).toBeCloseTo(at);
        fx.update(at - 0.001);
        expect(fx.bossImpact).toBeUndefined();
        expect(fx.enemies(board.enemies)[0]!.hp).toBe(1000);
        expect(cue).not.toHaveBeenCalled();
        // First frame straddles contact. No double grading or replay.
        fx.update(0.017);
        expect(clip.age).toBeCloseTo(at);
        expect(fx.enemies(board.enemies)[0]!.hp).toBe(foe.hp);
        expect(foe.hp).toBeLessThan(1000);
        expect(fx.bossImpact).toMatchObject({ seat, multiplier: power });
        expect(cue).toHaveBeenCalledWith(seat, power, true);
        const pose = bossCamera(fx.bossImpact!, 840);
        fx.update(0.034);
        expect(clip.age).toBeCloseTo(at);
        expect(bossCamera(fx.bossImpact!, 840)).not.toEqual(pose);
        fx.update(hold - 0.05 + 0.005);
        expect(clip.age).toBeCloseTo(at + 0.005);
        fx.update(IMPACT_LIFE);
        expect(fx.bossImpact).toBeUndefined();
        expect(cue).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(game)).toBe(persisted);
        fx.update(2);
        expect(fx.clip).toBeUndefined();
      }
    },
  );
  it('小怪、普通牌和减弱动态均不会震动整屏，减动仍然结算', () => {
    for (const [power, boss] of [
      [6, false],
      [12, false],
      [1, true],
    ] as const) {
      const { fx } = setup(0, power, boss);
      fx.update(fx.clip!.beats[0]!.at);
      expect(fx.bossImpact).toBeUndefined();
    }
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const { fx, board, foe } = setup(3, 12, true);
    const at = fx.clip!.beats[0]!.at;
    fx.update(at + 0.01);
    expect(fx.bossImpact).toBeUndefined();
    expect(fx.clip!.age).toBeCloseTo(at + 0.01);
    expect(fx.enemies(board.enemies)[0]!.hp).toBe(foe.hp);
  });
  it('每个画幅和武器方向都能覆盖四边，热区和画面使用同一变换且自动回稳', () => {
    for (const multiplier of [6, 12] as const)
      for (let seat = 0; seat < 4; seat++)
        for (const h of [722, 840, 934]) {
          const env = { age: 0, seat, multiplier };
          for (let frame = 0; frame < 44; frame++) {
            env.age = frame / 125;
            const pose = bossCamera(env, h)!;
            expect(pose.x).toBeLessThanOrEqual(0);
            expect(12 * pose.zoom + pose.x).toBeGreaterThanOrEqual(0);
            expect(418 * pose.zoom + pose.x).toBeLessThanOrEqual(430);
            expect(17 * pose.zoom + pose.y).toBeGreaterThanOrEqual(0);
            expect((h - 17) * pose.zoom + pose.y).toBeLessThanOrEqual(h);
            expect(pose.y).toBeLessThanOrEqual(0);
            expect(430 * pose.zoom + pose.x).toBeGreaterThanOrEqual(430);
            expect(h * pose.zoom + pose.y).toBeGreaterThanOrEqual(h);
            const zone = {
              label: '攻',
              rect: { x: 340, y: h - 60, w: 60, h: 32 },
              onClick: () => {},
            };
            moveBattleTargets([zone], pose);
            expect(zone.rect.x + zone.rect.w / 2).toBeCloseTo(370 * pose.zoom + pose.x);
            expect(zone.rect.y + zone.rect.h / 2).toBeCloseTo((h - 44) * pose.zoom + pose.y);
          }
          expect(bossCamera({ ...env, age: IMPACT_LIFE }, h)).toBeUndefined();
        }
  });
  it('快速切换场景不会把上一个 Boss 的镜头带到新战场', () => {
    const { fx } = setup(1, 12, true);
    fx.update(FUSION_CONTACT[1]);
    expect(fx.bossImpact).toBeDefined();
    fx.clearAll();
    expect(fx.bossImpact).toBeUndefined();
    expect(fx.clip).toBeUndefined();
  });
});
