import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
const distDir = path.join(__dirname, 'dist');
const webSrcDist = path.resolve(__dirname, '../web/dist');
const webTargetDist = path.join(distDir, 'web');
const rootLicense = path.resolve(__dirname, '../../LICENSE');
const cliLicense = path.join(__dirname, 'LICENSE');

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
  define: {
    __CLI_VERSION__: JSON.stringify(pkg.version),
  },
  banner: {
    js: '#!/usr/bin/env node\n',
  },
});

if (process.platform !== 'win32') {
  fs.chmodSync(path.join(distDir, 'index.mjs'), 0o755);
}

if (!fs.existsSync(path.join(webSrcDist, 'index.html'))) {
  throw new Error(`Web dist not found at ${webSrcDist}. Build @ai-token-wrapped/web first.`);
}

copyDirRecursive(webSrcDist, webTargetDist);
if (fs.existsSync(rootLicense)) {
  fs.copyFileSync(rootLicense, cliLicense);
}
console.log(`✓ Built packages/cli/dist/index.mjs (v${pkg.version}) and bundled dist/web`);
