/* Points the website of IndustryBridge Ultra at its own Supabase project, after backend/setup.mjs.
 *   node backend/point-site.mjs <project reference> <publishable key>
 * Left as they are: the Jira app (it keeps the backend it was handed in with), and the Sponsor Scout with its pass: it lives
 * on another website and brings its own address, and the files in peers/ are the same as the ones there. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownRef } from './common.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEAVE = [/^jira-app\//, /^backend\//, /^supabase\/migrations\//, /^agents\/passes\.json$/, /^peers\//];

try {
  const [refArg, key] = process.argv.slice(2), ref = ownRef(refArg);
  if (!/^sb_publishable_[\w-]{20,}$/.test(key || '')) throw new Error('Give the publishable key (sb_publishable_…). Never the secret key: this one is visible in the browser.');
  const config = fs.readFileSync(path.join(root, 'supabase-config.js'), 'utf8');
  const oldRef = config.match(/https:\/\/([a-z]{20})\.supabase\.co/)[1], oldKey = config.match(/sb_publishable_[\w-]+/)[0];
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(f => f && !LEAVE.some(r => r.test(f)));
  let n = 0;
  for (const f of files) {
    const at = path.join(root, f), old = fs.readFileSync(at);
    if (old.includes(0)) continue;   // a picture
    const text = old.toString('utf8'), next = text.replaceAll(oldRef, ref).replaceAll(oldKey, key);
    if (next !== text) { fs.writeFileSync(at, next); n++; console.log(f); }
  }
  console.log(`${n} files now use ${ref}. Look at them with git diff, then run the tests.`);
} catch (e) { console.error(e.message); process.exit(1); }
