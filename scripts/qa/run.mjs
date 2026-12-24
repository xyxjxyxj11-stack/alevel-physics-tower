import { classroom } from '../classroom.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';

if (process.env.QA_OUTPUT) mkdirSync(process.env.QA_OUTPUT, { recursive: true });
const server = classroom('127.0.0.1', 0);
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + '/';
async function check(name, args = [], full = false) {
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
}
try {
  const selection = process.argv[2] || 'all';
  if (
    !['all', 'smoke', 'academy', 'room', 'play', 'rules', 'combat', 'expedition'].includes(
      selection,
    )
  )
    throw Error('Invalid QA group');
  if (['all', 'smoke'].includes(selection)) {
    await check('web');
    await check('wx');
  }
  if (['all', 'academy'].includes(selection)) await check('academy');
  if (['all', 'expedition'].includes(selection)) await check('expedition');
  if (['all', 'combat'].includes(selection)) await check('combat');
  if (['all', 'rules'].includes(selection)) await check('mechanics');
  if (['all', 'room'].includes(selection)) {
    await check('desk');
    await check('desk', [], true);
  }
  if (['all', 'play'].includes(selection)) {
    await check('play', ['solo']);
    await check('play', ['duo']);
  }
} finally {
  server.close();
  server.closeAllConnections();
}
