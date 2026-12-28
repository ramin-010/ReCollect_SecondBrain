// Lists every installed package's licence and names any outside the allowed families
// (MIT, Apache, BSD, ISC, OFL and the like; MPL and EPL are allowed by the owner's rule; no GPL, AGPL or paid).
// Run: node scripts/licences.mjs [--all]
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', 'node_modules');
const ALLOWED = /^(MIT|MIT-0|ISC|0BSD|BSD|BSD-2-Clause|BSD-3-Clause|Apache-2\.0|OFL-1\.1|CC0-1\.0|CC-BY-4\.0|CC-BY-3\.0|Unlicense|BlueOak-1\.0\.0|Python-2\.0|MPL-2\.0|EPL-2\.0|Zlib|WTFPL|Unicode-3\.0|Unicode-DFS-2016)$/i;

function* packages(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    const full = path.join(dir, name);
    if (name.startsWith('@')) {
      for (const sub of fs.readdirSync(full)) yield* one(path.join(full, sub));
    } else yield* one(full);
  }
}
function* one(full) {
  const file = path.join(full, 'package.json');
  if (!fs.existsSync(file)) return;
  try {
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
    yield { name: pkg.name, version: pkg.version, licence: typeof pkg.license === 'string' ? pkg.license : pkg.license?.type ?? (Array.isArray(pkg.licenses) ? pkg.licenses.map((l) => l.type).join(' OR ') : 'none stated') };
  } catch {
    // Not a package.
  }
  const nested = path.join(full, 'node_modules');
  if (fs.existsSync(nested)) yield* packages(nested);
}

// A choice (OR) is fine when one side is allowed; a combination (AND) needs every part.
const ok = (expr) =>
  expr
    .replace(/[()]/g, '')
    .split(/\s+OR\s+/i)
    .some((side) => side.split(/\s+AND\s+/i).every((part) => ALLOWED.test(part.trim())));

const counts = new Map();
const outside = [];
let total = 0;
for (const p of packages(root)) {
  total += 1;
  counts.set(p.licence, (counts.get(p.licence) ?? 0) + 1);
  if (!ok(p.licence)) outside.push(p);
}
console.log(`${total} packages`);
for (const [licence, n] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${licence}`);
console.log(outside.length ? `\nOutside the allowed list (${outside.length}):` : '\nNothing outside the allowed list.');
for (const p of outside) console.log(`  ${p.name}@${p.version}: ${p.licence}`);
