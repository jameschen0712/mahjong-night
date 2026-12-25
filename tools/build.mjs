// 產生正式版：node tools/build.mjs <輸出資料夾> [上一版網站資料夾]
// 每一版的程式放在自己的資料夾 b/<內容碼>/，index.html 只指向其中一個。
// 為什麼不用「檔名?v=碼」：背景計算（brain-worker、drill-worker）是 module worker，import map 管不到它們，會新舊混用。
// 保留最近幾版的資料夾，開著舊分頁的人之後才載入的畫面也拿得到同一版的檔案。
import { readFileSync, writeFileSync, readdirSync, mkdirSync, cpSync, existsSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto'; import { join, relative, dirname } from 'node:path';
const root = new URL('..', import.meta.url).pathname, [out, prev] = process.argv.slice(2), KEEP = 4;
if (!out) { console.error('用法：node tools/build.mjs <輸出資料夾> [上一版網站資料夾]'); process.exit(1); }
const walk = d => readdirSync(join(root, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
const files = [...walk('js'), ...readdirSync(root).filter(f => f.endsWith('.css'))].sort(), h = createHash('sha256');
let html = readFileSync(join(root, 'index.html'), 'utf8');
for (const f of files) h.update(f).update('\0').update(readFileSync(join(root, f)));
const code = h.update(html).digest('hex').slice(0, 12), dir = `b/${code}`;
rmSync(out, { recursive: true, force: true }); mkdirSync(join(out, dir), { recursive: true });
// 舊版資料夾；第一次上線時，根目錄的 js、css 是沒有版本碼的舊版，也留著給還沒更新的人
let list = [];
if (prev && existsSync(join(prev, 'index.html'))) {
  if (existsSync(join(prev, 'b/versions.json'))) list = JSON.parse(readFileSync(join(prev, 'b/versions.json'), 'utf8')).filter(x => x !== code && existsSync(join(prev, 'b', x))).slice(0, KEEP - 1);
  for (const x of list) cpSync(join(prev, 'b', x), join(out, 'b', x), { recursive: true });
  for (const f of readdirSync(prev)) if (f === 'js' || f.endsWith('.css')) cpSync(join(prev, f), join(out, f), { recursive: true });
}
for (const f of files) cpSync(join(root, f), join(out, dir, f));
for (const f of ['icons', 'manifest.webmanifest', '.nojekyll', 'README.md']) if (existsSync(join(root, f))) cpSync(join(root, f), join(out, f), { recursive: true });
// 首屏一定會用到的模組先抓，不用一層一層等
const first = new Set(), scan = p => { if (first.has(p)) return; first.add(p); for (const m of readFileSync(join(root, p), 'utf8').matchAll(/^\s*(?:import|export)\s[^;]*?from\s*'(\.[^']+)'/gm)) scan(join(dirname(p), m[1])); };
['js/main.js', 'js/ui/title.js'].forEach(scan);
const swap = (re, to) => { if (!re.test(html)) throw new Error('index.html 找不到 ' + re); html = html.replace(re, to); };
swap(/<meta name="build" content="[^"]*">/, `<meta name="build" content="${code}">\n${[...first].map(p => `<link rel="modulepreload" href="${dir}/${p}">`).join('')}`);
swap(/<link rel="stylesheet" href="(\w+\.css)">/g, (_, f) => `<link rel="stylesheet" href="${dir}/${f}">`);
swap(/src="js\/main\.js"/, `src="${dir}/js/main.js"`);
writeFileSync(join(out, 'index.html'), html); writeFileSync(join(out, 'b/versions.json'), JSON.stringify([code, ...list]));
console.log(code);
