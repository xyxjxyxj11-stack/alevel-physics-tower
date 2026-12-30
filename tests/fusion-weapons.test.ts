import { describe, expect, it } from 'vitest';
import { FUSION_CONTACT } from '../src/ui/fusion-camera.js';
import { fusionJoints, fusionPose } from '../src/ui/fusion-robot.js';
import {
  drawFusionWeapon,
  fusionWeaponFrame,
  weaponMotion,
  weaponStep,
} from '../src/ui/fusion-weapons.js';
import { Paint } from '../src/ui/paint.js';

const roles = [0, 1, 2, 3] as const;
function frame(
  owner: number,
  phase: number,
  size = 181,
  reduced = false,
  pair = false,
  power: 6 | 12 = 12,
) {
  const at = FUSION_CONTACT[owner]!,
    age = phase * at;
  const { swing, wind } = weaponMotion(age, at, at, reduced);
  const pose = fusionPose(wind, swing, 0, 0, false, undefined, owner);
  const { grip, socket } = fusionJoints(pose, size);
  const x = pair ? 85 : 104,
    top = 59,
    base = top + size + 64;
  const target = { x: pair ? 215 : 324, y: base - 41 };
  const origin = x + weaponStep(owner, target.x - x, size) * swing;
  return fusionWeaponFrame({
    owner,
    power,
    age,
    at,
    end: at,
    size,
    top,
    base,
    target,
    reduced,
    grip: { x: origin + grip.x, y: base + grip.y },
    chest: { x: origin + socket.x, y: base + socket.y },
  });
}

describe('Four fusion weapons', () => {
  it.each(roles)('keeps seat %i on its glove and meets the target on its own beat', (owner) => {
    for (const size of [105, 138, 181])
      for (const pair of [true, false]) {
        const impact = frame(owner, 1, size, false, pair);
        expect(impact.tip.x).toBeCloseTo(impact.target.x, 6);
        expect(impact.tip.y).toBeCloseTo(impact.target.y, 6);
        expect(impact.swing).toBe(1);
        for (let i = 0; i <= 50; i++) {
          const f = frame(owner, i / 45, size, false, pair);
          expect(f.tip.x).toBeCloseTo(f.grip.x + Math.cos(f.angle) * f.length);
          expect(f.tip.y).toBeCloseTo(f.grip.y + Math.sin(f.angle) * f.length);
          expect(f.tip.y).toBeGreaterThanOrEqual(f.top + 66.99);
          expect(f.tip.y).toBeLessThanOrEqual(f.base - 9.99);
        }
        const back = frame(owner, 2, size, false, pair);
        const idle = frame(owner, 0, size, false, pair);
        expect(back.grip).toEqual(idle.grip);
        expect(back.tip.x).toBeCloseTo(idle.tip.x);
        expect(back.tip.y).toBeCloseTo(idle.tip.y);
      }
  });

  it('chops, extends, rises and spins along four distinct paths', () => {
    expect(frame(0, 0.52).angle).toBeLessThan(-Math.PI / 2);
    expect(frame(1, 1).length).toBeGreaterThan(frame(1, 0.52).length * 1.5);
    expect(frame(2, 0.52).angle).toBeGreaterThan(0);
    expect(frame(2, 1.25).angle).toBeLessThan(frame(2, 1).angle);
    expect(frame(3, 0.52).angle - frame(3, 0).angle).toBeGreaterThan(Math.PI * 2);
  });

  it('retains the idle weapon throughout reduced motion', () => {
    for (const owner of roles) {
      const idle = frame(owner, 0, 137, true);
      for (const phase of [0.25, 0.55, 1, 1.25]) {
        const f = frame(owner, phase, 137, true);
        expect(f.tip).toEqual(idle.tip);
        expect(f.grip).toEqual(idle.grip);
        expect(f.wind + f.swing).toBe(0);
      }
    }
  });

  it('balances each canvas transform and never draws an invalid radius', () => {
    let depth = 0,
      smallest = 0;
    const context = new Proxy(
      {
        globalAlpha: 1,
        save() {
          depth++;
        },
        restore() {
          smallest = Math.min(smallest, --depth);
        },
        createRadialGradient() {
          return { addColorStop() {} };
        },
        arcTo(...args: number[]) {
          if (!(args[4]! >= 0)) throw Error('negative radius');
        },
      },
      {
        get(target, key) {
          return (
            Reflect.get(target, key) ??
            ((...args: number[]) => {
              if (!args.every(Number.isFinite)) throw Error('invalid geometry');
            })
          );
        },
      },
    ) as unknown as CanvasRenderingContext2D;
    const p = new Paint(context, 840, 10, 1, []);
    for (const owner of roles)
      for (const power of [6, 12] as const)
        for (const phase of [0, 0.22, 0.52, 0.9, 1, 1.5]) {
          drawFusionWeapon(p, frame(owner, phase, 120, false, true, power));
          expect({ depth, smallest }).toEqual({ depth: 0, smallest: 0 });
          expect(p.targets).toHaveLength(0);
        }
  });
});
