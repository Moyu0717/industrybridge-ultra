/* Sets up a Supabase project of our own for IndustryBridge Ultra: tables, demo data, settings, secrets, functions.
 *   SUPABASE_ACCESS_TOKEN=… node backend/setup.mjs <project reference> [--dry-run]
 * Safe to run again: each SQL file is applied once. See backend/README.md. */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SHARED, SITE, ownRef } from './common.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sql = s => `'${String(s).replace(/'/g, "''")}'`;

/** Function secrets that are copied from the shell when they are there. A missing key only switches off what needs it. */
export const SECRETS = ['NEBIUS_API_KEY', 'NEBIUS_PRIMARY', 'NEBIUS_ZDR', 'NEBIUS_ONLY', 'TAVILY_API_KEY', 'GROQ_API_KEY', 'GEMINI_API_KEY',
  'CF_API_TOKEN', 'CF_ACCOUNT_ID', 'MISTRAL_API_KEY', 'OPENROUTER_API_KEY', 'ILMU_API_KEY', 'OPENALEX_API_KEY', 'BREVO_API_KEY',
  'BREVO_SENDER_EMAIL', 'DEMO_INBOX', 'DEMO_PHONES', 'TWILIO_AUTH_TOKEN', 'TWILIO_ACCOUNT_SID', 'TWILIO_NUMBER', 'VOICE_LANGUAGE'];
/** They check x-worker-secret, or only take an id and read the rest themselves; the others are in supabase/config.toml. */
const NO_JWT = ['jobs-worker', 'llm-ping', 'notify'];
/** jira-bridge belongs to the Jira app, which keeps the backend it was handed in with. */
const LEFT_OUT = ['_shared', 'tests', 'jira-bridge'];

/** Runs first. The daily jobs in the migrations are only made when pg_cron is already there. */
export const FIRST = `create extension if not exists pg_cron;
create extension if not exists pg_net;`;
export const LEDGER = `create schema if not exists ib_setup;
revoke all on schema ib_setup from public;
create table if not exists ib_setup.applied (name text primary key, at timestamptz not null default now());`;

/** Every SQL file in order, with our own address where a file names the frozen backend. */
export function sqlFiles(ref) {
  ownRef(ref);
  const dir = path.join(root, 'supabase');
  const read = f => fs.readFileSync(path.join(dir, f), 'utf8').replaceAll(SHARED, ref);
  const files = fs.readdirSync(path.join(dir, 'migrations')).filter(f => f.endsWith('.sql')).sort().map(f => ({ name: f, sql: read(`migrations/${f}`) }));
  files.push({ name: 'settings', sql: settings(ref) }, { name: 'seed.sql', sql: read('seed/seed.sql') });
  return files;
}

/** The addresses that the database and the mails use. */
export function settings(ref) {
  const rows = { functions_url: `https://${ownRef(ref)}.supabase.co/functions/v1`, site_url: SITE, jira_site_url: SITE };
  return `insert into public.app_settings (key, value) values ${Object.entries(rows).map(([k, v]) => `(${sql(k)}, ${sql(v)})`).join(', ')}
  on conflict (key) do update set value = excluded.value, updated_at = now();`;
}

export function workerJob(ref) {
  return `select cron.schedule('jobs-worker', '* * * * *', $cron$
  select net.http_post(
    url := 'https://${ownRef(ref)}.supabase.co/functions/v1/jobs-worker',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-worker-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'worker_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 55000);
$cron$);`;
}

export const functionNames = () => fs.readdirSync(path.join(root, 'supabase/functions'))
  .filter(f => !LEFT_OUT.includes(f) && fs.existsSync(path.join(root, 'supabase/functions', f, 'index.ts'))).sort();

async function main() {
  const args = process.argv.slice(2), dry = args.includes('--dry-run'), ref = ownRef(args.find(a => !a.startsWith('--')));
  const files = sqlFiles(ref), names = functionNames(), secrets = SECRETS.filter(k => process.env[k]);
  if (dry) {
    console.log(`Project ${ref}\n${files.length} SQL files: ${files[0].name} … ${files.at(-1).name}\nFunctions: ${names.join(', ')}\nSecrets in this shell: ${secrets.join(', ') || 'none'}\nNothing was changed.`);
    return;
  }
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) throw new Error('SUPABASE_ACCESS_TOKEN is missing. Make one at supabase.com/dashboard/account/tokens');
  const api = async (method, where, body) => {
    const r = await fetch(`https://api.supabase.com/v1/projects/${ref}${where}`, { method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${where}: HTTP ${r.status} ${text.slice(0, 600)}`);
    return text ? JSON.parse(text) : null;
  };
  const q = query => api('POST', '/database/query', { query });

  const [state] = await q("select to_regclass('public.programs') is not null as used, to_regclass('ib_setup.applied') is not null as ours");
  if (state.used && !state.ours) throw new Error('This project already has IndustryBridge tables that this script did not make. Use a new, empty project.');
  await q(FIRST); await q(LEDGER);
  const done = new Set((await q('select name from ib_setup.applied')).map(r => r.name));
  for (const f of files) {
    if (done.has(f.name)) continue;
    process.stdout.write(`apply ${f.name}\n`);
    await q(f.sql);
    await q(`insert into ib_setup.applied (name) values (${sql(f.name)})`);
  }

  let [row] = await q("select decrypted_secret as s from vault.decrypted_secrets where name = 'worker_secret'");
  if (!row) {
    row = { s: randomBytes(32).toString('hex') };
    await q(`select vault.create_secret(${sql(row.s)}, 'worker_secret')`);
  }
  // DEMO_MODE stays on: mails and calls only reach our own inbox and phones.
  await api('POST', '/secrets', [{ name: 'WORKER_SECRET', value: row.s }, { name: 'DEMO_MODE', value: 'true' }, ...secrets.map(name => ({ name, value: process.env[name] }))]);
  console.log(`secrets: WORKER_SECRET, DEMO_MODE${secrets.map(s => ', ' + s).join('')}`);
  // a token without write access to the project settings cannot do this one; the rest does not depend on it
  let signIn = '';
  await api('PATCH', '/config/auth', { site_url: SITE, uri_allow_list: `${SITE}**` }).catch(e => {
    if (!/HTTP 403/.test(e.message)) throw e;
    signIn = `\nBy hand, or signing in leads to the wrong page: supabase.com/dashboard/project/${ref}/auth/url-configuration\n  Site URL: ${SITE}\n  Redirect URLs: ${SITE}**`;
  });

  const cli = (...more) => new Promise(ok => {
    const p = spawn('npx', ['--yes', 'supabase@2', ...more], { cwd: root, shell: process.platform === 'win32' });
    let out = ''; for (const o of [p.stdout, p.stderr]) o.on('data', d => { out += d; });
    p.on('error', e => ok([1, e.message])); p.on('close', code => ok([code, out]));
  });
  await cli('--version');   // fetched once, before four of them start
  const waiting = [...names], failed = [];
  await Promise.all([1, 2, 3, 4].map(async () => {
    for (let f; (f = waiting.shift());) {
      const [code, out] = await cli('functions', 'deploy', f, '--use-api', '--project-ref', ref, ...(NO_JWT.includes(f) ? ['--no-verify-jwt'] : []));
      console.log(code ? `FAILED ${f}\n${out.slice(-1500)}` : `deployed ${f}`);
      if (code) failed.push(f);
    }
  }));
  if (failed.length) throw new Error(`Not deployed: ${failed.join(', ')}. Run this script again.`);
  await q(workerJob(ref));   // last: the worker is there now

  const key = (await api('GET', '/api-keys')).map(k => k.api_key).find(k => /^sb_publishable_/.test(k || ''));
  console.log(`\nThe backend is ready. Point the website at it:\n  node backend/point-site.mjs ${ref} ${key || '<the publishable key, from Project Settings, API keys>'}${signIn}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch(e => { console.error(e.message); process.exit(1); });
