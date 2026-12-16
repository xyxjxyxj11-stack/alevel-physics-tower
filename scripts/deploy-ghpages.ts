import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_WEB = path.join(ROOT, 'dist', 'web');
const REPO = 'xyxjxyxj11-stack/wph11-physics-tower';

function deployGhPages(): void {
  if (!fs.existsSync(path.join(DIST_WEB, 'index.html'))) {
    throw new Error('dist/web/index.html missing — run npm run build first');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wph11-ghpages-'));
  try {
    fs.copyFileSync(path.join(DIST_WEB, 'index.html'), path.join(tmpDir, 'index.html'));
    fs.copyFileSync(path.join(DIST_WEB, 'app.js'), path.join(tmpDir, 'app.js'));
    fs.writeFileSync(path.join(tmpDir, '.nojekyll'), '', 'utf8');

    execSync('git init -b main', { cwd: tmpDir, stdio: 'inherit' });
    execSync('git config user.name "xyxjxyxj11-stack"', { cwd: tmpDir, stdio: 'inherit' });
    execSync('git config user.email "xyxjxyxj11-stack@users.noreply.github.com"', {
      cwd: tmpDir,
      stdio: 'inherit',
    });
    execSync('git add index.html app.js .nojekyll', { cwd: tmpDir, stdio: 'inherit' });
    execSync(`git commit -m "Deploy WPH11 Physics Tower (${new Date().toISOString()})"`, {
      cwd: tmpDir,
      stdio: 'inherit',
    });
    execSync(`git remote add origin https://github.com/${REPO}.git`, {
      cwd: tmpDir,
      stdio: 'inherit',
    });
    execSync('git push -u origin main --force', { cwd: tmpDir, stdio: 'inherit' });
    console.log(`\nLive URL updated: https://xyxjxyxj11-stack.github.io/wph11-physics-tower/`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

deployGhPages();
