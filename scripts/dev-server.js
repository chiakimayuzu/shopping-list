'use strict';
// ローカル確認用の静的ファイルサーバー（Node.js 20 以上）。 npm start で起動。
// ※ Vercel では使われません（public/ が静的配信されます）。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 3000;
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};

http.createServer((req, res) => {
  const entry = FILES[req.url.split('?')[0]];   // 許可したファイルだけ配信
  if (!entry) { res.writeHead(404); return res.end('Not Found'); }
  res.writeHead(200, { 'Content-Type': entry[1], 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(path.join(ROOT, entry[0])).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
