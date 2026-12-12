import { localAudio } from './linux.js'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = new URL('../web/', import.meta.url)
const port = Number(process.env.PORT || 4173)
const pidFile = new URL('../.cache/server-' + port + '.pid', import.meta.url)
const address = 'http://localhost:' + port

// Only stop this project's own npm start process, even if Linux reused a PID.
function running() {
  try {
    const pid = Number(readFileSync(pidFile, 'utf8'))
    const args = readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0')
    if (args.length === 3 && args[1] === 'scripts/serve.js' &&
        readlinkSync('/proc/' + pid + '/cwd') === process.cwd()) return pid
  } catch { /* No active local server. */ }
}

const pid = running()
if (process.argv.includes('--stop')) {
  if (pid) process.kill(pid, 'SIGTERM')
  console.log(pid ? 'Stopped ' + address : 'No Fretboard Lab server running on port ' + port)
  process.exit(0)
}
if (pid) {
  console.log('Fretboard Lab is running at ' + address)
  process.exit(0)
}
if (!existsSync(new URL('pitch.wasm', root))) {
  execFileSync('bash', [fileURLToPath(new URL('build.sh', import.meta.url))], { stdio: 'inherit' })
}
const types = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript',
  wasm: 'application/wasm', woff2: 'font/woff2', txt: 'text/plain', svg: 'image/svg+xml' }

createServer((req, res) => {
  const path = req.url.split('?')[0]
  const file = path === '/' ? 'index.html' : path.slice(1)
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=()')
  if (path.startsWith('/usb/')) return localAudio(req,res,port).catch(() => res.writeHead(400).end())
  if (['GET', 'HEAD'].includes(req.method) && /^(fonts\/)?[\w.-]+$/.test(file)
      && ['localhost', '127.0.0.1'].includes(req.headers.host?.split(':')[0])) {
    const type = types[file.split('.').pop()]
    if (type) {
      try {
        const data = readFileSync(new URL(file, root))
        res.writeHead(200, {'Content-Type': type}).end(data)
        return
      } catch { /* Missing public file. */ }
    }
  }
  res.writeHead(404).end('Not found')
}).listen(port, '127.0.0.1', () => {
  mkdirSync(new URL('../.cache/', import.meta.url), { recursive: true })
  writeFileSync(pidFile, String(process.pid))
  console.log('Fretboard Lab at ' + address)
})
