// Builds trial/agents.js and phone/agents.js from the agents the server runs, so the pages and the server share one source.
//   npm i --no-save esbuild && node trial/tools/build-agents.mjs
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const dir of ['trial', 'phone']) await build({
  entryPoints: [path.join(root, dir, 'agents.src.ts')], outfile: path.join(root, dir, 'agents.js'),
  bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', legalComments: 'none',
  banner: { js: '/* Built by trial/tools/build-agents.mjs from supabase/functions/_shared (the code the server runs). Do not edit. */' },
});
