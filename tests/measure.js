import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HOP, Tracker } from '../web/tracker.js'
import { pluck } from '../web/pluck.js'

const { instance: { exports: wasm } } = await WebAssembly.instantiate(readFileSync(new URL('../web/pitch.wasm', import.meta.url)))
const percentile = (list, p) => [...list].sort((a,b) => a - b)[Math.ceil(p * list.length) - 1]
const profiles = [
  { partials: [1], decay: 1 },
  { partials: [0.23, 1, 0.32, 0.12], cents: 14 },
  { partials: [0.32, 0.15, 1, 0.1], cents: -17, phase: 0.9 },
  { noise: 0.032, gain: 0.16, decay: 4.5, phase: 1.5 }
]
const notes = [38, 40, 45, 50, 55, 59, 64, 67, 70, 72, 76, 81]
const offsets = [0, 111, 257, 439]

function run(rate, chunks, target) {
  const tracker = new Tracker(wasm, rate)
  const data = new Float32Array(chunks.reduce((n, x) => n + x.length, 0))
  let written = 0
  for (const chunk of chunks) {
    data.set(chunk, written)
    written += chunk.length
  }
  const events = []
  for (let i = 0; i <= data.length - HOP; i += HOP) {
    const f = tracker.push(data.subarray(i, i + HOP))
    if (f.event) events.push({ ...f, sample: i + HOP, accepted: f.midi % 12 === target % 12 })
  }
  return events
}

for (const rate of [44100, 48000]) {
  let correct = 0, misses = 0, octaveErrors = 0, extras = 0
  const latencies = [], errors = []
  for (const midi of notes) for (const profile of profiles) for (const offset of offsets) {
    const onset = 5 * HOP + offset
    const [first, ...rest] = run(rate, [
      new Float32Array(onset), pluck(midi, rate, 0.45, profile), new Float32Array(5 * HOP)
    ], midi)
    extras += rest.length
    if (!first) {
      misses++
      console.warn('Miss', midi, profile, offset)
      continue
    }
    const diff = first.midi - midi
    if (diff === 0) correct++
    else {
      if (diff % 12 === 0) octaveErrors++
      console.warn('Pitch error', midi, first.midi, profile, offset)
    }
    errors.push(Math.abs(diff * 100 + first.cents - (profile.cents || 0)))
    latencies.push(1000 * (first.sample - onset) / rate)
  }

  let falseAdvances = 0, negativeTrials = 0, repeats = 0
  for (const target of notes) {
    const tone = p => pluck(target, rate, 0.5, p)
    for (const negative of [
      new Float32Array(rate), tone({ gain: 0, noise: 0.09 }),
      pluck(target + 1, rate, 0.5), pluck(target - 5, rate, 0.5),
      tone({ cents: 44 }), tone({ gain: 0.001 }), pluck(target, rate, 0.022)
    ]) {
      negativeTrials++
      falseAdvances += run(rate, [negative, new Float32Array(6 * HOP)], target).filter(f => f.accepted).length
    }
    for (const hold of [{ decay: 0 }, { decay: 5, noise: 0.002 }]) {
      const events = run(rate, [pluck(target, rate, 1.7, hold)], target)
      assert.equal(events[0]?.midi, target)
      falseAdvances += events.slice(1).length
      negativeTrials++
    }
    for (const gap of [0, 0.1]) {
      const repeated = run(rate, [tone({ decay: 7 }), new Float32Array(rate * gap), tone()], target)
      assert.deepEqual(repeated.map(f => f.midi), [target, target])
      repeats++
    }
  }
  const n = notes.length * profiles.length * offsets.length
  console.log({ rate, n, correct, misses, octaveErrors, extras, negativeTrials, falseAdvances, repeats,
    absoluteCents: { mean: errors.reduce((a,b)=>a+b,0)/errors.length, p95: percentile(errors, .95), max: Math.max(...errors) },
    onsetToEventMs: { median: percentile(latencies,.5), p95: percentile(latencies,.95), max: Math.max(...latencies) } })
  assert.equal(correct, n)
  assert.equal(falseAdvances + extras, 0)
  assert.ok(Math.max(...errors) < 6 && Math.max(...latencies) < 105)
  // Independent wider sweep, including a fundamental 20x quieter than its second harmonic.
  let sweepCount = 0, sweepCorrect = 0, sweepOctaves = 0
  for (let midi = 38; midi <= 77; midi++) {
    for (const partials of [[1], [.16,1,.18], [.4,.2,1], [.05,1,.001], [.8,.4,.2,.1]]) {
      for (const noise of [0, .012, .03]) {
        const sample = pluck(midi, rate, .20, { partials, noise, phase: .8, cents: -9 })
        const events = run(rate, [sample], midi)
        sweepCount++
        if (events.length === 1 && events[0].midi === midi) sweepCorrect++
        else if (events[0]?.accepted && events[0].midi !== midi) sweepOctaves++
      }
    }
  }
  console.log({ sweepCount, sweepCorrect, sweepOctaves })
  assert.equal(sweepCorrect, sweepCount)
  const tracker = new Tracker(wasm, rate)
  const sample = pluck(40, rate, 1)
  tracker.samples.set(sample.subarray(0, tracker.size))
  const times = []
  for (let batch = 0; batch < 105; batch++) {
    const start = performance.now()
    for (let i = 0; i < 100; i++) wasm.estimate(tracker.size, rate)
    if (batch >= 5) times.push((performance.now() - start) / 100)
  }
  console.log('WASM ms per estimate, median of 100 batches of 100:', percentile(times, .5))
}
