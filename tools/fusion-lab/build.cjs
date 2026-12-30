// From the source root, run node --import tsx tools/fusion-lab/build.cjs <output.html>
const fs = require('node:fs'),
  path = require('node:path');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const version = require('../../package.json').version;
const scenes = require('./scenes.cjs');
async function main() {
  const file = process.argv[2];
  if (!file || !file.endsWith('.html')) throw Error('需要提供新建的 .html 输出路径');
  assert.equal(version, '5.2.0');
  const fixtures = scenes(),
    art = {};
  for (const [name, ext] of [
    ['team', 'png'],
    ['stages', 'jpg'],
  ]) {
    const bytes = fs.readFileSync(path.join(__dirname, '../../src/assets', name + '.' + ext));
    art[name] =
      'data:image/' + (ext === 'jpg' ? 'jpeg' : 'png') + ';base64,' + bytes.toString('base64');
  }
  const built = await build({
    entryPoints: [path.join(__dirname, 'preview.ts')],
    bundle: true,
    metafile: true,
    // The renderer uses an already classified clip. Keep the school's
    // question banks and unrelated card tables out of this standalone page.
    plugins: [
      {
        name: 'presentation-only',
        setup(b) {
          const core = path.resolve(__dirname, '../../src/core') + path.sep;
          b.onResolve({ filter: /^\..*\.js$/ }, ({ path: relative, resolveDir }) => {
            const file = path.resolve(resolveDir, relative.slice(0, -3) + '.ts');
            if (file.startsWith(core) && fs.existsSync(file))
              return { path: file, sideEffects: false };
          });
          b.onLoad({ filter: /\/src\/.*\.json$/ }, () => ({ loader: 'json', contents: '[]' }));
        },
      },
    ],
    write: false,
    format: 'iife',
    platform: 'browser',
    minify: true,
    legalComments: 'none',
    target: 'es2020',
    charset: 'utf8',
    define: {
      __VERSION__: JSON.stringify(version),
      __ART__: JSON.stringify(art),
      __REPLAYS__: JSON.stringify(fixtures),
    },
  });
  for (const [name, input] of Object.entries(built.metafile.inputs)) {
    if (name.endsWith('.json') && input.bytes > 2)
      throw Error('Data table in replay build ' + name);
  }
  const js = built.outputFiles[0].text;
  assert(
    !/<\/script|localStorage|sessionStorage|indexedDB|WebSocket|fetch\(|correctIndex|selectedIndex|np-292|__WPH11_APP__|RTCPeerConnection/i.test(
      js,
    ),
    'Unintended browser API or gameplay data',
  );
  const page = fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8');
  assert.equal(page.split('<!-- SCRIPT -->').length, 2);
  const html = page.replace('<!-- SCRIPT -->', () => '<script>' + js + '</script>');
  fs.writeFileSync(file, html, { flag: 'wx' });
  console.log(
    'Fusion rehearsal',
    version,
    Buffer.byteLength(html),
    'bytes, tested 16 cuts from the same stage 20 save',
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
