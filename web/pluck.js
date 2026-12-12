import { frequency } from './tracker.js'

// Original, repeatable single-string model. Manual practice only feeds the
// analysis graph. There is no connection to speakers.
export function pluck(midi, rate, length = 0.23, options = {}) {
  const { partials = [1, 0.44, 0.28, 0.12], decay = 3.8, noise = 0,
    gain = 0.27, cents = 0, seed = 712, phase = 0 } = options
  const out = new Float32Array(Math.round(rate * length))
  const omega = frequency(midi + cents / 100) * 2 * Math.PI
  let random = seed
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    let value = 0
    for (let j = 0; j < partials.length; j++) {
      value += partials[j] * Math.sin((j + 1) * omega * t + phase + j * 0.4)
    }
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0
    out[i] = gain * value * Math.min(1, t * 500) * Math.exp(-decay * t)
      + noise * (random / 2147483648 - 1)
  }
  return out
}
