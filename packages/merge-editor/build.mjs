import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const entry = resolve(__dirname, 'src/index.ts');
const outfile = resolve(__dirname, '../../renderer/vendor/merge-editor.js');

mkdirSync(dirname(outfile), { recursive: true });

await esbuild.build({
  entryPoints: [entry],
  outfile,
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome120'],
  legalComments: 'none',
  logLevel: 'info'
});

const st = statSync(outfile);
console.log(`Built ${outfile} (${(st.size / 1024).toFixed(1)} KB)`);
