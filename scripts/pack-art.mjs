// Create editable Pixelorama projects from the original atlases on macOS.
// Usage: node scripts/pack-art.mjs cards [output.pxo] | crew [output.pxo]
// Existing projects are never overwritten. Requires FFmpeg, sips and zip/unzip.
import { execFileSync as exec } from 'node:child_process';
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const atlases = {
  crew: {
    src: 'team',
    cols: 3,
    rows: 2,
    names: ['动量 · 赤红', '电场 · 薄荷', '星轨 · 琥珀', 'U1 · 飞轮', 'U4 · 磁极', 'U5 · 星核'],
  },
  cards: {
    src: 'cards',
    cols: 4,
    rows: 4,
    names: [
      '运动学',
      '材料',
      '动量',
      '力与能量',
      '电容',
      '磁场',
      '粒子',
      '静电场',
      '热学',
      '核物理',
      '引力',
      '振动',
      '流体',
      '测量',
      '宇宙',
      '能量核心',
    ],
  },
};
const id = process.argv[2];
if (!Object.hasOwn(atlases, id)) throw Error('Choose cards or crew.');
const { src, cols, rows, names } = atlases[id];
const source = resolve('art/original/' + src + '.png');
const out = resolve(process.argv[3] || 'art/physics-' + id + '.pxo');
if (existsSync(out)) throw Error('已保留现有工程，请指定新文件名。');
const stage = mkdtempSync(join(tmpdir(), 'physics-pxo-'));
try {
  const dims = exec('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', source], { encoding: 'utf8' });
  const width = Number(dims.match(/pixelWidth: (\d+)/)[1]);
  const height = Number(dims.match(/pixelHeight: (\d+)/)[1]);
  const full = exec(
    'ffmpeg',
    ['-loglevel', 'error', '-i', source, '-frames:v', '1', '-pix_fmt', 'rgba', '-f', 'rawvideo', '-'],
    { maxBuffer: 24e6 },
  );
  if (full.length !== width * height * 4) throw Error('Unexpected source dimensions.');
  const frameDir = 'image_data/frames/1';
  mkdirSync(join(stage, frameDir), { recursive: true });
  const layers = [...names, '特效与标记'].map((name) => ({
    name,
    type: 0,
    opacity: 1,
    visible: true,
    locked: false,
    parent: -1,
  }));
  const X = (i) => Math.round((i * width) / cols);
  const Y = (i) => Math.round((i * height) / rows);
  const cels = layers.map((_, i) => {
    const empty = i === names.length;
    const col = i % cols,
      row = Math.floor(i / cols);
    const x = empty ? 0 : X(col),
      y = empty ? 0 : Y(row);
    const w = empty ? 1 : X(col + 1) - x,
      h = empty ? 1 : Y(row + 1) - y;
    const pixels = Buffer.alloc(w * h * 4);
    for (let j = 0; !empty && j < h; j++) {
      const begin = ((y + j) * width + x) * 4;
      full.copy(pixels, j * w * 4, begin, begin + w * 4);
    }
    writeFileSync(join(stage, frameDir, 'layer_' + (i + 1)), pixels);
    return {
      opacity: 1,
      z_index: 0,
      image_size: 'Vector2i(' + w + ', ' + h + ')',
      offset: '(' + x + ', ' + y + ')',
    };
  });
  const guides = [];
  for (let i = 1; i < cols; i++) guides.push({ type: 1, pos: X(i) });
  for (let j = 1; j < rows; j++) guides.push({ type: 0, pos: Y(j) });
  const data = {
    pixelorama_version: 'v1.2.4',
    pxo_version: 8,
    size_x: width,
    size_y: height,
    color_mode: 5,
    layers,
    current_layer: names.length,
    current_frame: 0,
    fps: 12,
    frames: [{ cels, duration: 1 }],
    tags: [],
    guides,
    brushes: [],
    include_blended_images: false,
    tilesets: [],
    reference_images: [],
  };
  writeFileSync(join(stage, 'data.json'), JSON.stringify(data));
  writeFileSync(join(stage, 'mimetype'), 'application/x-pixelorama');
  exec('sips', ['-Z', '256', source, '--out', join(stage, 'preview.png')]);
  const archive = join(stage, 'verified.pxo');
  exec('zip', ['-qr', archive, 'mimetype', 'data.json', 'preview.png', 'image_data'], { cwd: stage });
  exec('unzip', ['-tq', archive]);
  const composed = Buffer.alloc(full.length);
  const meta = JSON.parse(exec('unzip', ['-p', archive, 'data.json']));
  for (let i = 0; i < names.length; i++) {
    const raw = exec('unzip', ['-p', archive, frameDir + '/layer_' + (i + 1)], { maxBuffer: 24e6 });
    const cel = meta.frames[0].cels[i];
    const [x, y] = cel.offset.match(/\d+/g).map(Number);
    const [w, h] = cel.image_size.match(/\d+/g).slice(-2).map(Number);
    if (raw.length !== w * h * 4) throw Error('Bad layer size.');
    for (let j = 0; j < h; j++) raw.copy(composed, ((j + y) * width + x) * 4, j * w * 4, (j + 1) * w * 4);
  }
  if (!full.equals(composed)) throw Error('Pixel mismatch.');
  copyFileSync(archive, out, constants.COPYFILE_EXCL);
  console.log('Verified ' + width * height + ' RGBA pixels in ' + layers.length + ' layers. ' + out);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
