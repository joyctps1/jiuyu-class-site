// 即時預覽：content/ 或 src/ 存檔後重新產生網頁，瀏覽器自動重新整理
const fs = require('fs');
const path = require('path');
const http = require('http');
const build = require('./build');
const root = path.join(__dirname, '..');
const port = Number(process.env.PORT) || 3000;
const clients = new Set();
let page = '';

function rebuild() {
  try {
    page = build();
    console.log(`${new Date().toLocaleTimeString()} 已更新`);
  } catch (e) {
    console.error(e.message);
    const msg = e.message.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    page = `<!doctype html><meta charset="utf-8"><body style="font:18px/1.7 sans-serif;padding:24px"><h1>內容有問題，請修改後存檔</h1><pre style="white-space:pre-wrap">${msg}</pre></body>`;
  }
  clients.forEach(res => res.write('data: reload\n\n'));
}

let timer;
for (const dir of ['content', 'src']) {
  fs.watch(path.join(root, dir), () => { clearTimeout(timer); timer = setTimeout(rebuild, 200); });
}
rebuild();

const reload = '<script>new EventSource("/events").onmessage=()=>location.reload()</script>';
http.createServer((req, res) => {
  if (req.url === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write('\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page + reload);
}).on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `連接埠 ${port} 已被使用，請先關掉另一個預覽視窗` : e.message);
  process.exit(1);
}).listen(port, '127.0.0.1', () => console.log(`預覽網址：http://localhost:${port}（按 Ctrl+C 結束）`));
