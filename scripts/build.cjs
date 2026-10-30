const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const assets = require('./public-assets.cjs');
const root = fs.realpathSync(path.join(__dirname, '..'));
const out = path.resolve(root, 'dist');
for (const file of assets) fs.accessSync(path.join(root, file), fs.constants.R_OK);
// Only replace this project's generated directory; never follow a dist symlink.
if (path.relative(root, out) !== 'dist' || (fs.existsSync(out) && fs.lstatSync(out).isSymbolicLink())) {
  throw new Error('拒绝覆盖项目 dist 以外的目录或符号链接。');
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const file of assets) fs.copyFileSync(path.join(root, file), path.join(out, file));
// Content-derived URLs invalidate old JS/CSS without touching player storage.
const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8').replace(
  /\b(src|href)="([^"?#]+\.(?:js|css|svg))"/g,
  (match, attribute, file) => {
    if (!assets.includes(file)) throw new Error(`入口引用了未发布资源：${file}`);
    const version = createHash('sha256').update(fs.readFileSync(path.join(out, file))).digest('hex').slice(0, 12);
    return `${attribute}="${file}?v=${version}"`;
  }
);
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log(`已生成 dist/：${assets.length} 个静态文件，含花谱、动物谱、树谱各 50 张照片。`);
console.log('当前试玩无需邀请码。Vercel 使用 Other 预设与 dist 输出目录，详见 TRIAL-DEPLOYMENT.md。');
