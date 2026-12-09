import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const workersBuild = process.env.WORKERS_CI === '1';
const cli = workersBuild
  ? createRequire(require.resolve('vite/package.json')).resolve('./bin/vite.js')
  : require.resolve('next/dist/bin/next');

console.log(`Building SchoolSoft+ for ${workersBuild ? 'Cloudflare Workers' : 'Next.js'}`);
const result = spawnSync(process.execPath, [cli, 'build', ...process.argv.slice(2)], {
  stdio: 'inherit',
});

if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
