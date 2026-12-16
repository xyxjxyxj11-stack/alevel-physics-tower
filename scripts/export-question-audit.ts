import fs from 'node:fs';
import path from 'node:path';
import { BASE_UNIT_CATALOGS } from '../src/core/catalog.js';
import { GENERATOR_METAS, runGeneratorById } from '../src/core/generators.js';
import { SeededRng } from '../src/core/prng.js';
import { type PhysicsBaseUnitId, type PhysicsTopic, TOPIC_LABELS } from '../src/core/types.js';

const ROOT = process.cwd();

interface UnitAuditSpec {
  unitId: PhysicsBaseUnitId;
  code: string;
  fullTitle: string;
  constantsNote: string;
  topics: PhysicsTopic[];
}

const UNIT_SPECS: UnitAuditSpec[] = [
  {
    unitId: 'U1',
    code: 'WPH11',
    fullTitle: 'Edexcel IAL Physics Unit 1 (WPH11) 力学与材料',
    constantsNote: '统一取 `g = 9.81 m s⁻²`',
    topics: [
      'quantities_vectors',
      'kinematics',
      'forces_newton',
      'momentum',
      'work_energy_power',
      'fluids',
      'materials',
    ],
  },
  {
    unitId: 'U4',
    code: 'WPH14',
    fullTitle: 'Edexcel IAL Physics Unit 4 (WPH14) 进阶力学、场与粒子',
    constantsNote: '统一取 `1/(4πε₀) = 8.99 × 10⁹ N m² C⁻²`、`e = 1.60 × 10⁻¹⁹ C`',
    topics: [
      'u4_further_mech',
      'u4_electric_fields',
      'u4_capacitance',
      'u4_magnetic_induction',
      'u4_particle_physics',
    ],
  },
  {
    unitId: 'U5',
    code: 'WPH15',
    fullTitle: 'Edexcel IAL Physics Unit 5 (WPH15) 热力学、核物理、简谐振动与宇宙学',
    constantsNote: '统一取 `0 °C = 273 K`、`1 u = 931.5 MeV/c²`、`c = 3.00 × 10⁵ km s⁻¹`',
    topics: ['u5_thermodynamics', 'u5_nuclear', 'u5_gravity', 'u5_oscillations', 'u5_cosmology'],
  },
];

function exportUnitAudit(spec: UnitAuditSpec): void {
  const docsDir = path.join(ROOT, 'docs');
  fs.mkdirSync(docsDir, { recursive: true });

  const catalog = BASE_UNIT_CATALOGS[spec.unitId];
  const gens = GENERATOR_METAS.filter((g) => g.unitId === spec.unitId);

  const lines: string[] = [];
  lines.push(`# ${spec.fullTitle} 题库审核清单`);
  lines.push('');
  lines.push(
    `> 星轨物理塔 2.0 · ${spec.code}。本单元可单独复习或与其他单元混编。数值题${spec.constantsNote}，遇到不同近似值时以题干为准。`,
  );
  lines.push(
    `> 收录 ${gens.length} 个数值模板和 ${catalog.questions.length} 道自编选择题，供教师审核。清单按题库原顺序显示选项，游戏中会重新排列。题库未获 Pearson 背书。`,
  );
  lines.push('');
  lines.push(
    `## 一、参数化数值题生成器（共 ${gens.length} 个，游戏内允许 ±2% 数值误差，物理单位单独判分）`,
  );
  lines.push('');

  const sampleRng = new SeededRng(`${spec.code}-TEACHER-AUDIT-SAMPLES`);
  gens.forEach((g, idx) => {
    lines.push(`### ${idx + 1}. ${g.name} (\`${g.id}\`)`);
    lines.push(`- **考点**：${TOPIC_LABELS[g.topic]} | **基准难度**：${'★'.repeat(g.difficulty)}`);
    lines.push(
      `- **核心公式**：\`${g.formula}\` | **标准单位**：\`${g.correctUnit}\`（备选单位：${g.unitChoices.map((u) => `\`${u}\``).join(' / ')}）`,
    );
    for (let s = 1; s <= 2; s++) {
      const { question } = runGeneratorById(g.id, sampleRng, s);
      lines.push(`  - **抽样示例 ${s}**：${question.prompt}`);
      lines.push(
        `    - 标准答案：\`${question.numericAnswer} ${question.correctUnit}\` | 解析：${question.explanation}`,
      );
    }
    lines.push('');
  });

  lines.push('---');
  lines.push('');
  lines.push(`## 二、自编概念、图像与实验题（共 ${catalog.questions.length} 题）`);
  lines.push('');

  for (const topic of spec.topics) {
    const qs = catalog.questions.filter((q) => q.topic === topic);
    lines.push(`### 专题：${TOPIC_LABELS[topic]}（共 ${qs.length} 题）`);
    lines.push('');
    for (const q of qs) {
      const ansLetter = String.fromCharCode(65 + q.correctIndex);
      lines.push(`#### ${q.id}（难度 ${'★'.repeat(q.difficulty)}）`);
      lines.push(`${q.prompt}`);
      q.options.forEach((opt, oi) => {
        const letter = String.fromCharCode(65 + oi);
        const mark = oi === q.correctIndex ? ' **【正确答案】**' : '';
        lines.push(`- ${letter}. ${opt}${mark}`);
      });
      lines.push(`- **答案**：${ansLetter} | **解析**：${q.explanation}`);
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('');
  lines.push('## 三、物理教师审核签字栏');
  lines.push('');
  lines.push(`- [ ] ${gens.length} 个参数化生成器公式、有效数字范围及 SI 单位审核通过`);
  lines.push(`- [ ] ${catalog.questions.length} 道原创选择题物理严谨性、考纲契合度审核通过`);
  lines.push('- 审核人签字 / 日期：____________________');
  lines.push('');

  const outAudit = path.join(docsDir, `${spec.code}-题库审核清单.md`);
  fs.writeFileSync(outAudit, lines.join('\n'), 'utf8');
  console.log('Exported question audit doc ->', outAudit);
}

function exportLicenseInventory(): void {
  const nmDir = path.join(ROOT, 'node_modules');
  const rows: { name: string; version: string; license: string }[] = [];

  function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        const pkgPath = path.join(full, 'package.json');
        if (fs.existsSync(pkgPath)) {
          try {
            const p = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
            if (p.name && p.version) {
              rows.push({
                name: String(p.name),
                version: String(p.version),
                license:
                  typeof p.license === 'string' ? p.license : JSON.stringify(p.license ?? 'UNKNOWN'),
              });
            }
          } catch {
            // ignore
          }
        }
        if (ent.name.startsWith('@') || ent.name === 'node_modules') {
          walk(full);
        }
      }
    }
  }
  walk(nmDir);
  rows.sort((a, b) => a.name.localeCompare(b.name));

  const md: string[] = [];
  md.push('# 第三方依赖与素材许可证清单 (Third-Party Licenses)');
  md.push('');
  md.push('## 1. 发布包与素材记录（`dist/wxgame` 与 `dist/web`）');
  md.push('');
  md.push('- 游戏以 TypeScript 编写，使用 Canvas 2D 与 Web Audio。package.json 未引入第三方运行时包。');
  md.push(
    '- 封面、机器人、三位首领、战斗背景和卡牌图标在本次改版中使用图像生成工具制作。原始图集与 Pixelorama 工程存于私有库 art 目录。',
  );
  md.push(
    '- 旧版保留的部分敌人、地图和遗物图块取自 src/assets/cc0-atlas.ts。按该文件原有来源记录，素材为 OpenGameArt 的 Dungeon Crawl 32x32 tiles，许可标注为 CC0 1.0。',
  );
  md.push(
    '- Pixelorama、FFmpeg、pngquant 和 macOS 自带图像工具仅用于素材准备。各工具的程序文件不随游戏分发。',
  );
  md.push('');
  md.push(
    `## 2. 开发与测试工具链依赖（\`devDependencies\` 及其子依赖，共 ${rows.length} 个包，不进入发布包）`,
  );
  md.push('');
  md.push('| 包名 | 版本 | SPDX 许可证 |');
  md.push('| :--- | :--- | :--- |');
  for (const r of rows) {
    md.push(`| \`${r.name}\` | \`${r.version}\` | \`${r.license}\` |`);
  }
  md.push('');

  const outLic = path.join(ROOT, 'THIRD_PARTY_LICENSES.md');
  fs.writeFileSync(outLic, md.join('\n'), 'utf8');
  console.log('Exported license inventory ->', outLic);
}

for (const spec of UNIT_SPECS) {
  exportUnitAudit(spec);
}
exportLicenseInventory();
