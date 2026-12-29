import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const dir = path.join(import.meta.dirname, 'docs')
const port = Number(process.env.PORT || 4174)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.wgsl': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
}

http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0]
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const filePath = path.resolve(dir, rel)
  if (!filePath.startsWith(dir + path.sep) || !fs.existsSync(filePath)) {
    res.writeHead(404)
    res.end('Not found')
    return
  }
  const ext = path.extname(filePath)
  res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
}).listen(port, '127.0.0.1', () => {
  console.log(`Serving http://127.0.0.1:${port}/`)
})
