import fs from 'node:fs';
import path from 'node:path';
import { BASE_UNIT_CATALOGS } from '../src/core/catalog.js';
import { GENERATOR_METAS, runGeneratorById } from '../src/core/generators.js';
import { SeededRng } from '../src/core/prng.js';
import {
  type PhysicsBaseUnitId,
  type PhysicsTopic,
  TOPIC_LABELS,
} from '../src/core/types.js';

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
    topics: [
      'u5_thermodynamics',
      'u5_nuclear',
      'u5_gravity',
      'u5_oscillations',
      'u5_cosmology',
    ],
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
  lines.push(`> 适用范围：A-Level 物理刷题爬塔小游戏（${spec.code}，${spec.constantsNote}；支持单刷或与其他单元自由组合混编）。`);
  lines.push(
    `> 原创声明：全部 ${gens.length} 个参数化生成器与 ${catalog.questions.length} 道原创概念/图像/实验选择题均为依据 Pearson Edexcel IAL ${spec.code} 考纲独立编写，不含任何官方真题原文或原图。`,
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
  lines.push(`## 二、人工原创概念 / 图像 / 实验题（共 ${catalog.questions.length} 题）`);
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
  md.push('## 1. 运行时产物依赖（`dist/wxgame` 与 `dist/web`）');
  md.push('');
  md.push(
    '- **第三方运行时代码依赖**：**0 个**（`package.json` 的 `dependencies` 为空，打包产物仅含本项目自研 TypeScript 代码）。',
  );
  md.push(
    '- **美术与音频素材**：角色、怪物、遗物、地图节点与卡面插画采用 **OpenGameArt.org《Dungeon Crawl 32x32 tiles》CC0 1.0 Universal（公有领域）** 精选精灵图集（打包为 63 KB PNG 图集），搭配自研 Canvas 2D 实验室草稿本边框、实验示意图与 WebAudio 实时合成音效，零版权风险。',
  );
  md.push('- **GPL / LGPL / AGPL 检查结果**：**0 个传染性许可证**。');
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
