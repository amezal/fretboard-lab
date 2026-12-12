import { existsSync, readFileSync } from 'node:fs'
import { execFile, spawn } from 'node:child_process'
import { getSystemErrorName, promisify } from 'node:util'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'

const run = promisify(execFile)
const helper = '.cache/usb-audio'
const simulation = process.env.LAB_AUDIO_TEST === '1'
const errors = {
  2: 'USB interface busy. Close other audio apps or choose Linux shared.',
  3: 'Linux audio stopped. Start again or try another audio mode.',
  4: 'This interface needs stereo, 48 kHz and 16-bit audio. Try Linux shared.',
  5: 'Audio broke up. Try a larger block in Audio setup.'
}

export function driverError(line, period) {
  const match = /^failure ((?:open|setup|reset)-(?:input|output)|read|write) ([1-9]\d{0,3})$/.exec(line)
  if (!match) return
  const [,step,number] = match
  const side = step === 'read' || step.endsWith('input') ? 'input' : 'output'
  const code = getSystemErrorName(-Number(number))
  const name = 'USB ' + side
  switch (code) {
    case 'EBUSY': return name + ' is in use. Close other audio apps or choose Linux shared.'
    case 'EACCES': case 'EPERM': return 'Linux denied access to the USB ' + side + '. Try Linux shared.'
    case 'ENODEV': case 'ENOENT': case 'ENXIO': return name + ' is missing. Reconnect the interface and refresh.'
    case 'EPIPE': return name + ' broke up. ' + (period < 256 ? 'Try 256 frames in Audio setup.' : 'Try Linux shared.')
    case 'EINVAL':
      if (step.startsWith('setup-')) return name + ' rejected 48 kHz stereo, 16 bit at ' + period + ' frames. Try Linux shared.'
  }
  return name + ' failed (' + step + ', ' + code + '). Try Linux shared.'
}

const read = path => {
  try { return readFileSync(path,'utf8').trim() } catch { return '' }
}

// Enumerate by metadata only. No capture or output handles until Play.
export function usbCards(pcm = read('/proc/asound/pcm'), get = read) {
  return pcm.split('\n').flatMap(line => {
    const match = /^(\d+)-(\d+):.*USB Audio.*playback \d+.*capture \d+/.exec(line)
    if (!match) return []
    const card = Number(match[1])
    const id = get('/proc/asound/card' + card + '/id')
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) return []
    const label = get('/proc/asound/card' + card + '/stream0').split(/ at usb-|\n/)[0]
    return [{card, id, label: label || id, device:Number(match[2])}]
  })
}

export function findPorts(info, card) {
  const props = o => o.info?.props || {}
  const select = (dir, channel, type) => {
    const nodes = info.filter(n => {
      const p = props(n)
      return p['media.class'] === 'Audio/' + type && Number(p['alsa.card']) === card &&
        p['node.name']?.startsWith(dir === 'capture' ? 'alsa_input.usb-' : 'alsa_output.usb-')
    })
    if (nodes.length !== 1) return
    const ports = info.filter(port => {
      const p = props(port)
      return Number(p['node.id']) === nodes[0].id && p['port.physical'] &&
        [dir+'_AUX'+channel,dir+(channel ? '_FR' : '_FL')].includes(p['port.name'])
    })
    if (ports.length === 1) return props(nodes[0])['node.name'] + ':' + props(ports[0])['port.name']
  }
  const input = select('capture',1,'Source')
  const left = select('playback',0,'Sink')
  const right = select('playback',1,'Sink')
  if (input && left && right) return {input,left,right}
}

async function routes() {
  if (!existsSync(helper)) return []
  if (simulation) return [{key:'fixture',engine:'simulation',label:'Generated USB · test only'}]
  const cards = usbCards()
  let info = []
  if (cards.length && existsSync('.cache/with-pipewire')) {
    try {
      const data = await run('pw-dump',[],{timeout:2000,maxBuffer:8*1024*1024})
      info = JSON.parse(data.stdout)
    } catch { /* Exclusive mode can still work. */ }
  }
  return cards.flatMap(card => {
    const ports = findPorts(info, card.card)
    const suffix = card.id + '-' + card.device
    const entries = []
    if (ports) entries.push({...card,ports,key:'pw-'+suffix,engine:'pipewire'})
    entries.push({...card,key:'hw-'+suffix,engine:'exclusive'})
    return entries
  })
}

let active
function finish(session, message) {
  if (active !== session) return
  active = null
  clearInterval(session.watch)
  session.child.kill()
  if (!session.res.destroyed) session.res.end(message ? JSON.stringify({error:message})+'\n' : '')
}

async function link(session, name, ports) {
  // pw-link uses exact names. The filter has no autoconnect or default routes.
  for (const [from,to] of [[name+':amp',ports.left],[name+':amp',ports.right],[ports.input,name+':guitar']]) {
    if (active !== session) return
    await run('pw-link',[from,to],{timeout:1200})
  }
}

async function start(res, payload) {
  const route = (await routes()).find(r => r.key === payload.key)
  if (!route) return res.writeHead(404).end('USB interface unavailable. Reconnect and refresh.')
  if (res.destroyed) return
  if (active) return res.writeHead(409).end('Audio is already open in another tab.')
  const { period } = payload
  if (![64,128,256].includes(period)) return res.writeHead(400).end()
  const id = randomUUID()
  const name = route.ports ? 'fretboard-' + id : 'hw:' + route.id + ',' + route.device
  const child = spawn(helper,[route.engine,name,String(period)],{stdio:['pipe','pipe','ignore']})
  const session = active = {id,child,res,ping:Date.now(),last:Date.now(),seq:0}
  const fail = error => finish(session,error)
  res.on('close',() => finish(session))
  // A controls write can race an early exit. Let stdout drain before using
  // the exit code so the actual driver error reaches the practice screen.
  child.stdin.on('error',error => {
    if (!['EPIPE','ECONNRESET'].includes(error.code)) fail('USB controls stopped. Start again.')
  })
  child.on('error',() => fail('Could not start Linux audio. Run npm run build:linux and refresh.'))
  child.on('close',(code,signal) => {
    if (active !== session) return
    console.warn('Linux audio stopped', route.engine, period, signal || code)
    fail(errors[code] || errors[3])
  })
  session.watch = setInterval(() => {
    if (Date.now()-session.ping > 5000 || Date.now()-session.last > 4000) return fail('USB audio stopped. Check the device and try again.')
    if (!simulation && read('/proc/asound/card'+route.card+'/id') !== route.id) fail('USB disconnected. Reconnect before playing.')
  },500)
  res.writeHead(200,{'Content-Type':'application/x-ndjson'})
  res.write(JSON.stringify({id})+'\n')
  const lines = createInterface({input:child.stdout})
  lines.on('line',line => {
    if (active !== session) return
    const error = driverError(line,period)
    if (error) {
      console.warn('Linux audio', route.engine, period, line)
      fail(error)
    } else if (line === 'ports' && route.ports) {
      link(session,name,route.ports).catch(() => fail('USB routing failed. Check both interface ports.'))
    } else if (line.startsWith('[')) {
      session.last = Date.now()
      if (!res.write(line+'\n')) fail('Audio stopped. The browser fell behind.')
    }
  })
}

export async function localAudio(req, res, port) {
  // Only our local page may list devices, start a stream or change it.
  if (req.method !== 'POST' || !['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host) ||
      req.headers.origin !== 'http://' + req.headers.host || req.headers['x-fretboard'] !== '1' ||
      req.headers['content-type'] !== 'application/json') return res.writeHead(403).end()
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > 1024) return res.writeHead(413).end()
  }
  const payload = JSON.parse(body)
  if (req.url === '/usb/routes') {
    const devices = (await routes()).map(({key,label,engine}) => ({key,label,engine}))
    return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(devices))
  }
  if (req.url === '/usb/start') return start(res,payload)
  // Closing the response and the Stop request can arrive in either order.
  // A delayed Stop must never close a newer session.
  if (req.url === '/usb/stop') {
    if (active && active.id === payload.id) finish(active)
    return res.writeHead(204).end()
  }
  if (!active || active.id !== payload.id) return res.writeHead(404).end()
  if (req.url === '/usb/controls') {
    const {seq,drive,tone,volume} = payload
    const values = [drive,tone,volume]
    if (!values.every(n => Number.isInteger(n) && n >= 0 && n <= 100) || !Number.isSafeInteger(seq))
      return res.writeHead(400).end()
    if (seq > active.seq) {
      active.seq = seq
      active.ping = Date.now()
      active.child.stdin.write(values.join(' ')+'\n')
    }
  } else return res.writeHead(404).end()
  res.writeHead(204).end()
}
