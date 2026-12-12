import { NoteGate, db } from './tracker.js'

const local = () => ['localhost','127.0.0.1'].includes(location.hostname)
async function post(path, data, options = {}) {
  if (!local()) throw Error('Linux audio runs only on localhost.')
  const response = await fetch('./usb/' + path, {
    method: 'POST', headers: { 'Content-Type':'application/json', 'X-Fretboard':'1' },
    body: JSON.stringify(data), redirect:'error', ...options
  })
  if (!response.ok) throw Error((await response.text()).slice(0,120) || 'Local audio stopped.')
  return response
}
export async function linuxRoutes() {
  if (!local()) return []
  try { return await (await post('routes',{})).json() }
  catch { return [] }
}

export class LinuxInput {
  constructor(threshold, onFrame, lost) {
    this.abort = new AbortController()
    this.gate = new NoteGate(48000,threshold)
    this.onFrame = onFrame
    this.lost = lost
    this.seq = 0
    this.settings = { drive:0, tone:50, volume:0 }
  }
  send() {
    if (!this.id || this.abort.signal.aborted) return
    post('controls',{id:this.id,seq:++this.seq,...this.settings})
      .catch(() => { if (!this.abort.signal.aborted) this.lost('USB connection lost. Start again.') })
  }
  amp(settings) {
    const update = values => {
      this.settings = {...values}
      this.send()
    }
    update(settings)
    return { update, disconnect: () => update({...this.settings,volume:0}) }
  }
  stop() {
    clearInterval(this.timer)
    this.abort.abort()
    if (this.id) post('stop',{id:this.id},{keepalive:true}).catch(()=>{})
  }
  async start(key,period) {
    try {
      const response = await post('start',{key,period},{signal:this.abort.signal})
      let tail = ''
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      for (;;) {
        const {value,done} = await reader.read()
        if (this.abort.signal.aborted) return
        if (done) throw Error('USB audio stopped.')
        const lines = (tail+value).split('\n')
        tail = lines.pop()
        for (const line of lines) {
          const packet = JSON.parse(line)
          if (packet.error) throw Error(packet.error)
          if (packet.id) {
            this.id = packet.id
            this.timer = setInterval(() => this.send(),1000)
            continue
          }
          const [frames,peak,rms,hz,clarity] = packet
          const frame = this.gate.observe(db(rms),peak,() => ({hz,clarity}))
          this.onFrame({...frame,frames,count:2,channel:1,time:performance.now()/1000})
        }
      }
    } catch (error) {
      if (!this.abort.signal.aborted) this.lost(error.message)
    }
  }
}
