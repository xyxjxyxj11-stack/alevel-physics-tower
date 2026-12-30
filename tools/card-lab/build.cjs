// Run from the game source directory at v5.1.0 with its existing dependencies.
// node --import tsx tools/card-lab/build.cjs /path/to/preview.html
const fs = require('node:fs'),
  path = require('node:path');
const root = process.cwd();
const local = require('node:module').createRequire(path.resolve('package.json'));
const version = local('./package.json').version;
if (version !== '5.1.0') throw Error('Use the v5.1.0 game checkout');
const esbuild = local('esbuild'),
  scenes = local('./scripts/qa/impact-fixtures.cjs');
const input = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const output = process.argv[2];
if (!output) throw Error('请传入输出网页路径');
(async () => {
  const f = await scenes(),
    art = {};
  for (const file of ['stages.jpg', 'team.png', 'cards.jpg']) {
    const [stem, ext] = file.split('.');
    art[stem] =
      'data:image/' +
      (ext === 'png' ? 'png' : 'jpeg') +
      ';base64,' +
      fs.readFileSync(path.join(root, 'src/assets', file)).toString('base64');
  }
  const starting = { U1: f.dual.r, U4: f.second.r, U5: f.burn.r };
  const bosses = {
    U1: f.boss1.r.battle.enemies[0],
    U4: f.boss2.r.battle.enemies[0],
    U5: f.boss3.r.battle.enemies[0],
  };
  const built = await esbuild.build({
    stdin: {
      contents: input('preview.ts'),
      sourcefile: 'preview.ts',
      resolveDir: path.resolve(root, 'tools/card-lab'),
      loader: 'ts',
    },
    write: false,
    platform: 'browser',
    target: ['es2020'],
    bundle: true,
    format: 'iife',
    minify: true,
    define: {
      __BOSSES__: JSON.stringify(bosses),
      __ART__: JSON.stringify(art),
      __START__: JSON.stringify(starting),
      __VERSION__: JSON.stringify(version),
    },
  });
  const js = built.outputFiles[0].text;
  if (/<\/script/i.test(js)) throw Error('Unescaped end tag');
  const html = input('page.html').replace('<!-- SCRIPT -->', () => '<script>' + js + '</script>');
  fs.writeFileSync(output, html, { flag: 'wx' });
  console.log('Standalone rehearsal', version, Buffer.byteLength(html));
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
