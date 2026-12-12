import { pluck } from './pluck.js'
import { createAmp } from './amp.js'
import { LinuxInput } from './linux.js'

const errors = {
  NotAllowedError: 'Mic access denied. Allow it in site settings or use the fretboard.',
  NotFoundError: 'No audio input found. Connect a device and try again.',
  NotReadableError: 'Input is busy or disconnected. Check the device and try again.',
  OverconstrainedError: 'Input missing. Reconnect it or choose another device.',
  AbortError: 'Input interrupted. Check the device and start again.'
}

// Web Audio channels are zero based. The guitar is plugged into input 2.
export const guitarChannel = 1
export const missingChannel = channel => 'Channel ' + (channel + 1) + ' unavailable. Select your stereo interface in Audio setup and check Linux input settings.'

export function constraints(deviceId, channel = guitarChannel) {
  const audio = {
    echoCancellation: false, autoGainControl: false, noiseSuppression: false,
    latency: { ideal: 0 },
    channelCount: channel ? { min: channel + 1, ideal: channel + 1 } : { ideal: 2 }
  }
  if (deviceId) audio.deviceId = { exact: deviceId }
  return { audio, video: false }
}

// Manual and microphone sources feed the same silent analysis graph:
// source -> capture worklet -> MessageChannel -> analysis worker -> UI.
// A separate amp branch is possible only on a confirmed live channel 2.
// Only start() asks for a microphone. Discard late permission replies on Stop.
export class AudioInput {
  constructor(onFrame, onState, onAmpChange = () => {}) {
    this.onFrame = onFrame
    this.onState = onState
    this.onAmpChange = onAmpChange
    this.state = 'off'
    this.threshold = -48
    this.channel = guitarChannel
    this.count = 0
    this.amp = null
    this.generation = 0
  }

  get ampReady() {
    if (this.linux) return this.state === 'live' && this.channel === guitarChannel && this.count === 2
    const track = this.stream?.getAudioTracks()[0]
    return this.state === 'live' && this.channel === guitarChannel && this.count > guitarChannel &&
      track?.readyState === 'live' && !track.muted && !!this.source
  }

  startAmp(settings) {
    if (!this.ampReady || this.amp) return
    this.amp = this.linux ? this.linux.amp(settings) : createAmp(this.source, settings)
    this.onAmpChange()
  }

  stopAmp() {
    if (!this.amp) return
    this.amp.disconnect()
    this.amp = null
    this.onAmpChange()
  }

  stop(message = '') {
    this.generation++
    this.count = 0
    this.stopAmp()
    this.linux?.stop()
    this.linux = this.requestedAmp = null
    clearInterval(this.watch)
    this.stream?.getTracks().forEach(t => t.stop())
    this.worker?.terminate()
    this.node?.disconnect()
    this.ctx?.close().catch(() => {})
    this.stream = this.worker = this.ctx = this.node = this.source = this.loading = null
    this.state = 'off'
    this.onState(message)
  }

  async start(deviceId, { route, period, amp, output = '' } = {}) {
    this.stop()
    const token = this.generation
    this.state = 'request'
    this.requestedAmp = this.channel === guitarChannel ? amp : null
    if (route) {
      if (this.channel !== guitarChannel) return this.stop('Linux USB audio requires channel 2.')
      this.linux = new LinuxInput(this.threshold, frame => {
        if (this.generation !== token) return
        if (this.state === 'request') {
          this.count = 2
          this.state = 'live'
          this.onState()
          this.connectAmp()
        }
        this.onFrame(frame)
      }, error => { if (this.generation === token) this.stop(error) })
      this.onState()
      return this.linux.start(route.key,period)
    }
    this.onState()
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Audio needs a browser with microphone access on HTTPS or localhost.')
      this.ctx = new AudioContext({ latencyHint: 0 })
      if (output) {
        try { await this.ctx.setSinkId(output) }
        catch {
          if (token === this.generation) this.stop('Output unavailable. Choose another output in Audio setup.')
          return
        }
        if (token !== this.generation) return
      }
      const stream = await navigator.mediaDevices.getUserMedia(constraints(deviceId, this.channel))
      if (token !== this.generation) {
        stream.getTracks().forEach(t => t.stop())
        return
      }
      this.stream = stream
      const track = stream.getAudioTracks()[0]
      const count = track.getSettings().channelCount
      if (count && count <= this.channel) return this.stop(missingChannel(this.channel))
      this.state = 'live'
      this.onState()
      const lost = () => {
        if (token === this.generation) this.stop('Input disconnected. Reconnect it, then start again.')
      }
      track.onended = lost
      track.onmute = track.onunmute = () => {
        if (token !== this.generation) return
        if (track.muted) this.stopAmp()
        this.onAmpChange()
      }
      if (track.readyState === 'ended') return lost()
      this.lastPacket = performance.now()
      this.watch = setInterval(() => {
        if (track.readyState === 'ended') return lost()
        if (performance.now() - this.lastPacket > 3500) {
          this.stop('No audio data. Check the device and start again.')
        }
      }, 500)
      await this.prepare(token)
      if (token !== this.generation) return
      this.source = this.ctx.createMediaStreamSource(stream)
      this.source.connect(this.node)
    } catch (err) {
      if (token !== this.generation) return
      this.stop(err.constraint === 'channelCount' ? missingChannel(this.channel) : errors[err.name] || err.message)
    }
  }

  connectAmp() {
    const pending = this.requestedAmp
    this.requestedAmp = null
    if (pending && this.ampReady) this.startAmp(pending)
  }

  async prepare(token) {
    const ctx = this.ctx
    await Promise.all([ctx.resume(), ctx.audioWorklet.addModule('./capture.js')])
    if (token !== this.generation) return
    this.node = new AudioWorkletNode(ctx, 'capture', { numberOfOutputs: 0, channelInterpretation: 'discrete' })
    const worker = this.worker = new Worker('./analyze.js', { type: 'module' })
    const { port1, port2 } = new MessageChannel()
    const channel = this.state === 'live' ? this.channel : 0
    const threshold = this.state === 'live' ? this.threshold : -48
    this.node.port.postMessage({ pipe: port1, channel }, [port1])
    const ready = new Promise((resolve, reject) => {
      const fail = () => {
        reject(Error('Pitch analysis failed. Reload the page.'))
        if (token === this.generation) this.stop('Pitch analysis failed. Reload the page.')
      }
      worker.onerror = this.node.onprocessorerror = fail
      worker.onmessage = ({ data }) => {
        if (token !== this.generation) return
        if (data.ready) return resolve()
        if (data.error) return fail()
        if (this.state === 'live') {
          if (data.channel !== this.channel) return
          if (data.count <= this.channel) return this.stop(missingChannel(this.channel))
        }
        if (ctx.currentTime - data.time > 0.3) return
        this.lastPacket = performance.now()
        if (this.state === 'live' && this.count !== data.count) {
          this.count = data.count
          try { this.connectAmp() }
          catch { return this.stop('Could not start the amp. Check your audio output.') }
          this.onAmpChange()
        }
        this.onFrame(data)
      }
    })
    worker.postMessage({ pipe: port2, rate: ctx.sampleRate, threshold }, [port2])
    await ready
  }

  setChannel(channel) {
    if (channel === this.channel) return
    if (this.state !== 'off') this.stop()
    this.channel = channel
  }

  setThreshold(value) {
    this.threshold = value
    if (this.linux) this.linux.gate.threshold = value
    if (this.state === 'live') this.worker?.postMessage({ threshold: value })
  }

  async manual(midi) {
    if (this.state !== 'off') return
    const token = this.generation
    const request = this.request = Symbol()
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext({ latencyHint: 'interactive' })
        this.loading = this.prepare(token)
      }
      await this.loading
      if (token !== this.generation || this.request !== request) return
      this.source?.stop()
      const ctx = this.ctx
      const tone = pluck(midi, ctx.sampleRate)
      const gap = Math.ceil(ctx.sampleRate * 0.075)
      const buffer = ctx.createBuffer(1, tone.length + 2 * gap, ctx.sampleRate)
      buffer.copyToChannel(tone, 0, gap)
      const source = this.source = ctx.createBufferSource()
      source.buffer = buffer
      source.connect(this.node)
      source.start()
    } catch (err) {
      if (token === this.generation) this.stop(err.message)
    }
  }
}
