import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const rootEnv = resolve(import.meta.dirname, '../../../.env');
if (!process.env.DATABASE_URL && existsSync(rootEnv) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnv);
}

const args = process.argv.slice(2);
if (!process.env.DATABASE_URL && (args[0] === 'validate' || args[0] === 'generate')) {
  process.env.DATABASE_URL = 'postgresql://fitledger:fitledger@localhost:5432/fitledger?schema=public';
}

const require = createRequire(import.meta.url);
const prismaCli = require.resolve('prisma/build/index.js');

execFileSync(process.execPath, [prismaCli, ...args], {
  stdio: 'inherit',
});
