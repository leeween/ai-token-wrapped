import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const webSrcDist = path.resolve(__dirname, '../web/dist');
const webTargetDist = path.join(distDir, 'web');

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(__dirname, 'src/index.ts')],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: path.join(distDir, 'index.mjs'),
  banner: {
    js: '#!/usr/bin/env node\n',
  },
});

if (!fs.existsSync(path.join(webSrcDist, 'index.html'))) {
  throw new Error(`Web dist not found at ${webSrcDist}. Build @ai-token-wrapped/web first.`);
}

copyDirRecursive(webSrcDist, webTargetDist);
console.log('✓ Built packages/cli/dist/index.mjs and bundled dist/web');
