const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Readable } = require('node:stream');
const trial = process.argv.includes('--trial');
const lan = process.argv.includes('--lan');
const privateAddress = Object.values(os.networkInterfaces()).flat().find(address =>
  address.family === 'IPv4' && !address.internal &&
  (/^192\.168\./.test(address.address) || /^10\./.test(address.address) || /^172\.(1[6-9]|2\d|3[01])\./.test(address.address)));
if (lan && !privateAddress) {
  console.error('没有找到局域网 IPv4 地址，请先连接本地网络。');
  process.exit(1);
}
const host = lan ? privateAddress.address : '127.0.0.1';
const allowed = new Set(['index.html','styles.css','engine.js','visuals.js','profile-store.js','feedback.js','app.js','flowers.js','PHOTOS.md','favicon.svg','garden-sign.png',...Array.from({length:50},(_,i)=>`bloom-${String(i+1).padStart(2,'0')}.jpg`)]);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.md': 'text/markdown; charset=utf-8' };
async function asset(request) {
  let name;
  try { name = decodeURIComponent(new URL(request.url).pathname).replace(/^\//, '') || 'index.html'; }
  catch { return new Response(null, { status: 400 }); }
  if (!allowed.has(name)) return new Response('Not found', { status: 404 });
  if (!['GET','HEAD'].includes(request.method)) return new Response(null, { status: 405 });
  try {
    const data = await fs.promises.readFile(path.join(__dirname, name));
    return new Response(request.method === 'HEAD' ? null : data, { headers: { 'Content-Type': types[path.extname(name)], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
  } catch { return new Response(null, { status: 404 }); }
}
const server = http.createServer(async (req, res) => {
  try {
    const headers = new Headers(req.headers);
    const options = { method: req.method, headers };
    if (!['GET','HEAD'].includes(req.method)) { options.body = Readable.toWeb(req); options.duplex = 'half'; }
    const request = new Request(`http://${req.headers.host || 'localhost'}${req.url}`, options);
    const response = await asset(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(res); else res.end();
  } catch {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('试玩入口暂时不可用，请稍后再试。');
  }
});
let port = process.env.PORT === undefined ? (trial ? 5198 : 5197) : Number(process.env.PORT);
server.on('error', error => { if (error.code === 'EADDRINUSE' && !process.env.PORT) server.listen(++port, host); else throw error; });
server.listen(port, host, () => console.log(`糖果花园${trial ? '（试玩）' : ''}${lan ? '（局域网）' : ''}：http://${lan ? host : 'localhost'}:${server.address().port}`));
