// backend/setup.mjs on an empty database: everything loads, and nothing points at the frozen backend.
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHARED, SITE, ownRef } from '../../backend/common.mjs';
import { LEDGER, functionNames, sqlFiles, workerJob } from '../../backend/setup.mjs';
import { freshDb, reporter } from './_setup.mjs';

const { check, done } = reporter(), ref = 'abcdefghijklmnopqrst';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const refused = f => { try { f(); return false; } catch { return true; } };
check('the frozen backend is refused', refused(() => ownRef(SHARED)) && refused(() => sqlFiles(SHARED)) && refused(() => workerJob(SHARED)));
for (const f of ['setup.mjs', 'point-site.mjs'])
  check(`${f} stops before it does anything there`, spawnSync(process.execPath, [path.join(root, 'backend', f), SHARED, 'sb_publishable_aaaaaaaaaaaaaaaaaaaaaaaa'], { env: { PATH: process.env.PATH, SUPABASE_ACCESS_TOKEN: 'x' } }).status === 1);
check('a dry run works without a token', /Nothing was changed/.test(execFileSync(process.execPath, [path.join(root, 'backend/setup.mjs'), ref, '--dry-run'], { env: { PATH: process.env.PATH }, encoding: 'utf8' })));

const db = await freshDb('', { migrate: false });
// stand-ins for pg_cron and pg_net, which write down what they are asked to do
await db.exec(`create schema cron; create table cron.job (jobid serial, jobname text, schedule text, command text);
  create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (a, b, c) returning jobid::bigint $$;
  create function cron.unschedule(a bigint) returns boolean language sql as $$ delete from cron.job where jobid = a returning true $$;
  create schema net; create table net.calls (url text);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language sql as $$ insert into net.calls values (url) returning 1::bigint $$;`);
await db.exec(LEDGER);
const files = sqlFiles(ref);
check('no SQL names the frozen backend', files.every(f => !f.sql.includes(SHARED)));
let bad = '';
for (const f of files) try { await db.exec(f.sql); } catch (e) { bad = `${f.name}: ${e.message}`; break; }
check(`all ${files.length} files load ${bad}`, !bad);
await db.exec(workerJob(ref));
const set = Object.fromEntries((await db.query('select key, value from app_settings')).rows.map(r => [r.key, r.value]));
check('functions, mails and links use our own addresses', set.functions_url === `https://${ref}.supabase.co/functions/v1` && set.site_url === SITE && set.jira_site_url === SITE);
check('the demo data is there', Number((await db.query('select count(*) n from experts')).rows[0].n) > 90);
const calls = (await db.query('select distinct url from net.calls')).rows.map(r => r.url);
check(`calls while loading only go to our own project (${calls.length})`, calls.every(u => u.startsWith(`https://${ref}.supabase.co/`)));
check('visitors cannot read the list of applied files', !(await db.query("select has_schema_privilege('anon', 'ib_setup', 'usage') as x")).rows[0].x);
check('the Jira function is left out, the phone and the photo are in', !functionNames().includes('jira-bridge') && ['voice', 'photo-brief', 'agent-llm', 'jobs-worker'].every(f => functionNames().includes(f)));
done();
