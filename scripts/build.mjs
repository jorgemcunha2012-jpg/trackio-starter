import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const viteCli=fileURLToPath(new URL('../node_modules/vite/bin/vite.js',import.meta.url));
execFileSync(process.execPath,[viteCli,'build','--outDir','dist/client'],{stdio:'inherit'});
await mkdir('dist/server',{recursive:true});
await build({entryPoints:['server/worker.ts'],outfile:'dist/server/index.js',bundle:true,format:'esm',target:'es2022',platform:'browser'});
