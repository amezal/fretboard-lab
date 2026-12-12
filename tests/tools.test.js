import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { AudioInput, constraints } from '../web/audio.js'
import { TuningMeter } from '../web/tuner.js'
import { BeatClock, clamp } from '../web/metronome.js'
import { Tracker, HOP } from '../web/tracker.js'
import { pluck } from '../web/pluck.js'

test('direct input requests stereo and selects input 2 before the first frame', () => {
  const input = new AudioInput()
  assert.equal(input.channel, 1)
  assert.deepEqual(constraints('di').audio.channelCount, { min: 2, ideal: 2 })
  assert.deepEqual(constraints('di').audio.deviceId, { exact: 'di' })
  assert.deepEqual(constraints('mic',0).audio.channelCount, { ideal: 2 })
})

test('worklet reads no samples from channel 1, even when channel 2 disappears', () => {
  let Capture
  runInNewContext(readFileSync(new URL('../web/capture.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor: class { port = {} },
    registerProcessor: (_, processor) => { Capture = processor },
    sampleRate: 48000, currentTime: 1
  })
  const packets = []
  const node = new Capture()
  node.port.onmessage({data:{channel:1, pipe:{postMessage:p => packets.push(structuredClone(p))}}})
  const mic = new Proxy({}, {get() { throw Error('Read the mic') }})
  const guitar = new Float32Array(128).fill(.125)
  for (let i=0;i<4;i++) node.process([[mic,guitar]])
  assert.equal(packets.length,1)
  assert.ok(packets[0].block.every(x => x === .125))
  node.process([[mic]])
  assert.equal(packets.at(-1).count,1)
  assert.ok(packets.at(-1).block.every(x => !x))
})

test('tuner uses continuous pitch, including notes outside the scoring tolerance', async () => {
  const bytes = readFileSync(new URL('../web/pitch.wasm',import.meta.url))
  const {instance} = await WebAssembly.instantiate(bytes)
  for (const rate of [44100,48000]) for (const [midi,cents] of [[40,-40],[45,0],[50,19],[64,41]]) {
    const samples = pluck(midi,rate,.32,{cents})
    const tracker = new Tracker(instance.exports,rate)
    const meter = new TuningMeter()
    let reading
    for (let i=0; i<=samples.length-HOP; i+=HOP) {
      const frame = tracker.push(samples.subarray(i,i+HOP))
      reading = meter.read(frame)
    }
    assert.equal(reading.midi,midi)
    assert.ok(Math.abs(reading.cents - cents) <= 1)
    assert.equal(reading.inTune,cents === 0)
    assert.ok(reading.advice.includes(cents < 0 ? 'up' : cents > 0 ? 'down' : 'In tune'))
  }
})

test('tuner handles note boundaries, string lock, clipping and unclear pitch', () => {
  const m = new TuningMeter()
  const frame = { midi:40, cents:49, clarity:.99, peak:.3 }
  assert.equal(m.read({...frame,peak:1}),null)
  assert.equal(m.read({...frame,clarity:.7}),null)
  m.read(frame)
  assert.ok(Math.abs(m.read({...frame,midi:41,cents:-49}).cents)>45)
  assert.ok(m.read({...frame,midi:52,cents:0},40).far)
  m.reset()
  assert.equal(m.read({...frame,midi:41,cents:-20},40).cents,80)
})

test('audio clock stays in time across uneven timer callbacks, tempo changes and stalls', () => {
  const clock = new BeatClock()
  const clicks = []
  const schedule = (at, index) => clicks.push({at,index})
  for (let tick=0;tick<200;tick++) clock.fill(tick*.025 + (tick%4)*.002,120,3,schedule)
  assert.equal(clicks.length,11)
  clicks.forEach(({at,index},i) => {
    assert.ok(Math.abs(at-(.04+.5*i))<1e-8)
    assert.equal(index,i%3)
  })
  clock.fill(6,60,3,schedule)
  assert.equal(clicks.at(-1).at,6.04)
  for (let tick=0;tick<8;tick++) clock.fill(8.7+tick*.04,60,3,schedule)
  assert.equal(clicks.length,13)
  assert.deepEqual(clicks.at(-1),{at:9.04,index:2})
  assert.equal(clamp('bpm',25),30)
  assert.equal(clamp('bpm',300),240)
  assert.equal(clamp('volume',-1),0)
})

test('the amp requires a live, verified second channel and never resumes on its own', () => {
  const input = new AudioInput(() => {}, () => {})
  const track = { readyState:'live', muted:false, stop() { this.readyState = 'ended' } }
  input.source = {}
  input.stream = { getAudioTracks: () => [track], getTracks: () => [track] }
  assert.equal(input.ampReady, false)
  input.state = 'live'
  input.startAmp({})
  assert.equal(input.amp, null)
  input.count = 1
  assert.equal(input.ampReady, false)
  input.count = 2
  assert.equal(input.ampReady, true)
  track.muted = true
  assert.equal(input.ampReady, false)
  track.muted = false
  let disconnected = 0
  input.amp = { disconnect() { disconnected++ } }
  input.setChannel(0)
  assert.equal(disconnected, 1)
  assert.equal(input.amp, null)
  assert.equal(input.count, 0)
  assert.equal(track.readyState, 'ended')
  input.state = 'live'
  track.readyState = 'live'
  input.count = 2
  input.source = {}
  input.stream = { getAudioTracks: () => [track] }
  assert.equal(input.ampReady, false)
  assert.equal(constraints('di').audio.latency.ideal, 0)
})
