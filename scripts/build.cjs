const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist');
fs.mkdirSync(out, { recursive: true });
for (const file of ['index.html','styles.css','engine.js','visuals.js','profile-store.js','feedback.js','app.js','flowers.js','PHOTOS.md','favicon.svg','garden-sign.png',...Array.from({length:50},(_,i)=>`bloom-${String(i+1).padStart(2,'0')}.jpg`)]) fs.copyFileSync(path.join(root, file), path.join(out, file));
console.log('已生成 candy-match/dist，包含完整离线资源。');
console.log('当前试玩无需邀请码，dist 可直接用于静态托管。详见 TRIAL-DEPLOYMENT.md。');

const legacy = path.join(out, 'flowers-atlas.png');
if (fs.existsSync(legacy)) fs.unlinkSync(legacy);

for (let i=1;i<=10;i++) { const file=path.join(out,`plant-${String(i).padStart(2,'0')}.jpg`);if(fs.existsSync(file))fs.unlinkSync(file); }
