import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { lookup } from 'node:dns/promises';

const root = process.cwd();
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const lockPath = resolve(root, 'package-lock.json');
const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : null;
const require = createRequire(import.meta.url);
const required = ['typescript', 'vite', 'react', 'react-dom', 'jspdf', 'jspdf-autotable', 'papaparse', 'xlsx'];
const missing = required.filter((name) => {
  try { require.resolve(`${name}/package.json`); return false; }
  catch {
    try { require.resolve(name); return false; }
    catch { return true; }
  }
});

const rootLock = lock?.packages?.[''];
const metadataConsistent = Boolean(
  lock && lock.name === pkg.name && lock.version === pkg.version &&
  rootLock?.name === pkg.name && rootLock?.version === pkg.version &&
  lock.lockfileVersion >= 2,
);
const dependencyDrift = [];
for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
  const manifest = pkg[section] ?? {};
  const locked = rootLock?.[section] ?? {};
  for (const [name, version] of Object.entries(manifest)) {
    if (locked[name] !== version) dependencyDrift.push(`${section}.${name}`);
  }
  for (const name of Object.keys(locked)) {
    if (!(name in manifest)) dependencyDrift.push(`${section}.${name} (lockfile-only)`);
  }
}

let registryDns = 'not checked';
try {
  await lookup('registry.npmjs.org');
  registryDns = 'reachable (DNS lookup succeeded)';
} catch (error) {
  registryDns = `unavailable (${error.code ?? error.message})`;
}

const lockPackages = lock?.packages ? Object.keys(lock.packages).length : 0;
console.log(`DocBit dependency environment: ${pkg.version}`);
console.log(`Node: ${process.version}`);
console.log(`npm registry DNS: ${registryDns}`);
console.log(`Lockfile: ${lock ? `present (${lockPackages} package entries)` : 'MISSING'}`);
console.log(`Lockfile metadata: ${metadataConsistent ? 'consistent' : 'MISMATCH'}`);
if (dependencyDrift.length) console.log(`Manifest/lockfile dependency drift: ${dependencyDrift.join(', ')}`);
console.log(`Required runtime/build packages: ${required.length - missing.length}/${required.length} resolvable`);
console.log(`Offline core test lane: ${pkg.scripts?.['test:core'] ? 'available (npm run test:core)' : 'not configured'}`);
if (missing.length) console.log(`Missing packages: ${missing.join(', ')}`);
if (!metadataConsistent || dependencyDrift.length || missing.length) process.exitCode = 1;
