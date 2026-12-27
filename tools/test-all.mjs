// test-all.mjs — 跑 test/ 下的每一个测试文件（2026-12-05）
// 为什么需要它：npm test 原来只链了 5 个文件，而 test/ 下有 121 个；
// 0.58.0 加了 memory_text（0.66.0 并入 memory_admin action=text）之后 tool-contract 一直红着，没人发现，就是因为它不在默认链里。
// 用法：node tools/test-all.mjs（或 npm run test:all）。任一文件失败则退出码 1。
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const files = readdirSync(join(root, 'test')).filter((f) => f.endsWith('.mjs')).sort();
const failed = [];
// 2026-12-27：每个测试文件本应自己隔离；再加一层兜底——没设 DSH_MEMORY_DIR 的测试也碰不到真实记忆。
const sandbox = mkdtempSync(join(tmpdir(), 'dsh-puppet-testall-'));
const env = { ...process.env, DSH_MEMORY_DIR: join(sandbox, 'memory'), DSH_HOME: join(sandbox, 'home') };
try {
  for (const f of files) {
    const r = spawnSync(process.execPath, ['--test', join(root, 'test', f)], { stdio: 'pipe', encoding: 'utf8', env });
    if (r.status !== 0) failed.push(f);
  }
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
console.log(`\n${files.length - failed.length}/${files.length} 个测试文件通过`);
if (failed.length) {
  console.log('失败：' + failed.join(' '));
  process.exit(1);
}
