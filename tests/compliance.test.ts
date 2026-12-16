import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BASE_UNIT_CATALOGS, DEFAULT_CATALOG, getCatalogForUnit } from '../src/core/catalog.js';
import { GENERATOR_METAS } from '../src/core/generators.js';
import { CARD_SPRITES, ENEMY_SPRITES, RELIC_SPRITES } from '../src/ui/sprite-map.js';

const ROOT = process.cwd();

function collectFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function getDirBytes(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += getDirBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

describe('MVP Content Volume, WeChat Package Size, License & Originality Compliance (§1, §3.6, §5)', () => {
  it('meets all multi-unit content volume counts (U1, U4, U5 & combo merges) and sprite coverage', () => {
    // U1 (WPH11)
    expect(DEFAULT_CATALOG.cards.length).toBeGreaterThanOrEqual(30);
    expect(DEFAULT_CATALOG.relics.length).toBe(10);
    expect(DEFAULT_CATALOG.enemies.filter((e) => e.tier === 'normal').length).toBe(8);
    expect(DEFAULT_CATALOG.enemies.filter((e) => e.tier === 'elite').length).toBe(2);
    expect(DEFAULT_CATALOG.enemies.filter((e) => e.tier === 'boss').length).toBe(1);
    expect(DEFAULT_CATALOG.events.length).toBe(6);
    expect(DEFAULT_CATALOG.questions.length).toBeGreaterThanOrEqual(120);

    // U4 (WPH14) & U5 (WPH15)
    for (const u of ['U4', 'U5'] as const) {
      const cat = BASE_UNIT_CATALOGS[u];
      expect(cat.cards.length).toBe(30);
      expect(cat.relics.length).toBe(10);
      expect(cat.enemies.filter((e) => e.tier === 'normal').length).toBe(8);
      expect(cat.enemies.filter((e) => e.tier === 'elite').length).toBe(2);
      expect(cat.enemies.filter((e) => e.tier === 'boss').length).toBe(1);
      expect(cat.events.length).toBe(4);
      expect(cat.questions.length).toBe(60);
    }

    // Combo modes merge cleanly with unique IDs and 100% CC0 sprite mappings
    const u45 = getCatalogForUnit('U4+U5');
    expect(u45.cards.length).toBe(60);
    expect(u45.relics.length).toBe(20);
    expect(u45.questions.length).toBe(120);

    const all = getCatalogForUnit('U1+U4+U5');
    expect(all.cards.length).toBe(96);
    expect(all.relics.length).toBe(30);
    expect(all.enemies.length).toBe(33);
    expect(all.events.length).toBe(14);
    expect(new Set(all.cards.map((c) => c.id)).size).toBe(all.cards.length);
    expect(new Set(all.relics.map((r) => r.id)).size).toBe(all.relics.length);
    expect(new Set(all.enemies.map((e) => e.id)).size).toBe(all.enemies.length);
    expect(new Set(all.questions.map((q) => q.id)).size).toBe(all.questions.length);

    for (const c of all.cards) expect(CARD_SPRITES[c.id], `Missing card sprite: ${c.id}`).toBeDefined();
    for (const r of all.relics) expect(RELIC_SPRITES[r.id], `Missing relic sprite: ${r.id}`).toBeDefined();
    for (const e of all.enemies) expect(ENEMY_SPRITES[e.id], `Missing enemy sprite: ${e.id}`).toBeDefined();

    expect(GENERATOR_METAS.length).toBe(33);
  });

  it('contains zero third-party game names, verbatim past paper strings, or secrets in src/', () => {
    const forbiddenTerms = [
      '杀戮尖塔',
      'Slay the Spire',
      'Ironclad',
      'The Silent',
      'The Defect',
      '铁甲战士',
      '静默猎手',
      '故障机器人',
      '涅奥',
      'Neow',
      'Total for Question',
      'Write your name here',
      'Pearson Education Ltd',
      'AppSecret',
      'sk-live-',
    ];

    const srcFiles = collectFiles(path.join(ROOT, 'src'), ['.ts', '.json']);
    expect(srcFiles.length).toBeGreaterThan(10);

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const term of forbiddenTerms) {
        expect(content.includes(term), `Forbidden term "${term}" found in ${file}`).toBe(false);
      }
    }
  });

  it('verifies WeChat Mini Game package (dist/wxgame) exists and fits well under 4 MB main package limit', () => {
    const wxDir = path.join(ROOT, 'dist', 'wxgame');
    expect(fs.existsSync(path.join(wxDir, 'game.js'))).toBe(true);
    expect(fs.existsSync(path.join(wxDir, 'game.json'))).toBe(true);
    expect(fs.existsSync(path.join(wxDir, 'project.config.json'))).toBe(true);
    expect(fs.existsSync(path.join(wxDir, 'openDataContext', 'index.js'))).toBe(true);

    const bytes = getDirBytes(wxDir);
    const FOUR_MB = 4 * 1024 * 1024;
    expect(bytes).toBeGreaterThan(10_000);
    expect(bytes).toBeLessThan(FOUR_MB);
  });

  it('verifies zero runtime dependencies and zero GPL/AGPL/LGPL packages in node_modules', () => {
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(Object.keys(rootPkg.dependencies ?? {})).toHaveLength(0);

    const nmDir = path.join(ROOT, 'node_modules');
    const pkgFiles = collectFiles(nmDir, ['package.json']);
    for (const pf of pkgFiles) {
      // Skip nested test fixtures inside packages if any
      const raw = fs.readFileSync(pf, 'utf8');
      let parsed: { name?: string; license?: unknown };
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      if (!parsed.name || !parsed.license) continue;
      const licStr =
        typeof parsed.license === 'string' ? parsed.license : JSON.stringify(parsed.license);
      // Allow dual-licensed expressions like "(MIT OR GPL-3.0)" if MIT/BSD/Apache is present, reject pure GPL/AGPL/LGPL
      const isPermissiveOption = /MIT|Apache|BSD|ISC|0BSD|CC0|Unlicense|Python-2\.0|BlueOak/i.test(
        licStr,
      );
      if (!isPermissiveOption) {
        expect(/GPL/i.test(licStr), `Disallowed GPL license in ${parsed.name}: ${licStr}`).toBe(
          false,
        );
      }
    }
  });
});
