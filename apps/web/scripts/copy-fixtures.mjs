// fixtures/sample-arm → public/fixtures/sample-arm (gitignored). 없으면 생성기를 먼저 돌린다.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, '../../../fixtures/sample-arm');
const dst = path.resolve(here, '../public/fixtures/sample-arm');
if (!existsSync(path.join(src, 'low.glb'))) {
  execSync('pnpm --filter @robolens/fixtures generate', { stdio: 'inherit', cwd: path.resolve(here, '../../..') });
}
rmSync(dst, { recursive: true, force: true });
mkdirSync(path.dirname(dst), { recursive: true });
cpSync(src, dst, { recursive: true });
console.log(`fixtures copied → ${path.relative(process.cwd(), dst)}`);
