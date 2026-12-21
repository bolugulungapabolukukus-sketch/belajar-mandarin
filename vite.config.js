import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Membuat dist/sw.js: precache semua berkas hasil build (termasuk data goresan) agar app jalan offline.
function offlineSW() {
  let outDir = 'dist';
  return {
    name: 'offline-sw',
    apply: 'build',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const files = [];
      const walk = (d) => {
        for (const f of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, f.name);
          if (f.isDirectory()) walk(p);
          else files.push(path.relative(outDir, p).split(path.sep).join('/'));
        }
      };
      walk(outDir);
      const list = files.filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort();
      const hash = crypto.createHash('sha1');
      for (const f of list) hash.update(f).update(fs.readFileSync(path.join(outDir, f)));
      const tpl = fs.readFileSync(path.resolve('src/sw.template.js'), 'utf8');
      hash.update(tpl);
      const version = hash.digest('hex').slice(0, 10);
      fs.writeFileSync(path.join(outDir, 'sw.js'), tpl.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(['./', ...list])));
    },
  };
}

// base './' agar bisa di-host di sub-folder (GitHub Pages: https://user.github.io/repo/)
export default defineConfig({
  base: './',
  plugins: [offlineSW()],
  build: { target: 'es2020', sourcemap: false },
  test: { include: ['tests/**/*.test.js'] },
});
