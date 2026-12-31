import { classroom } from '../classroom.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';

if (process.env.QA_OUTPUT) mkdirSync(process.env.QA_OUTPUT, { recursive: true });
async function check(name, args = [], full = false) {
  // Fresh rooms also isolate per-client join rate limits between suites.
  const server = classroom('127.0.0.1', 0);
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  try {
    const child = spawn(
      process.execPath,
      ['--import', 'tsx', 'scripts/qa/' + name + '.cjs', ...args],
      {
        env: { ...process.env, GAME_URL: url, QA_FULL: full ? 'yes' : '' },
        stdio: 'inherit',
      },
    );
    const [exitCode] = await once(child, 'exit');
    if (exitCode !== 0) throw Error('Browser test failed ' + name + ' ' + args.join(' '));
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
const selection = process.argv[2] || 'all';
if (
  ![
    'all',
    'smoke',
    'academy',
    'room',
    'play',
    'rules',
    'combat',
    'expedition',
    'fusion',
    'recovery',
  ].includes(selection)
)
  throw Error('Invalid QA group');
if (['all', 'smoke'].includes(selection)) {
  await check('web');
  await check('wx');
}
if (['all', 'academy'].includes(selection)) {
  await check('academy');
  await check('further');
}
if (['all', 'expedition'].includes(selection)) await check('expedition');
if (['all', 'combat'].includes(selection)) await check('combat');
if (['all', 'rules'].includes(selection)) await check('mechanics');
if (['all', 'room'].includes(selection)) {
  await check('party');
  await check('desk');
  await check('desk', [], true);
}
if (['all', 'recovery'].includes(selection)) await check('lan-recovery');
if (['all', 'fusion'].includes(selection)) await check('party', ['fusion']);
if (['all', 'play'].includes(selection)) {
  await check('play', ['solo']);
  await check('play', ['duo']);
}
