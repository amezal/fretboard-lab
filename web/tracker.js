// The browser and local audio driver share the same acceptance rules.
export const HOP = 512
export const frequency = midi => 440 * 2 ** ((midi - 69) / 12)
export const db = amplitude => 20 * Math.log10(Math.max(0.000001, amplitude))

export class NoteGate {
  constructor(rate, threshold = -48) {
    this.rate = rate
    this.threshold = threshold
    this.ms = 1000 * HOP / rate
    this.size = 512 * Math.max(1, Math.round(rate / 12000))
    if (this.size > 8192 || rate < 16000) throw Error('Unsupported sample rate')
    this.armed = true
    this.quiet = this.age = this.stable = 0
    this.previous = null
    this.floor = 0
  }

  observe(level, peak, estimate) {
    const frame = { level, peak, midi: null, clarity: 0, cents: 0, event: false }
    if (level < this.threshold) {
      this.quiet += this.ms
      this.stable = 0
      if (this.quiet >= 30) {
        this.armed = true
        this.age = 0
      }
      return frame
    }

    // One event per attack. Re-arm after muting or a steep rise out of a
    // decayed tail. Merely drifting across the target is never a new attack.
    const attack = !this.armed && this.age > 150 && level > this.floor + 12
    if (attack) {
      this.armed = true
      this.age = 0
      this.stable = 0
    }
    this.quiet = 0
    this.age += this.ms
    this.floor = this.age === this.ms ? level : Math.min(level, this.floor + this.ms * 0.08)
    if (this.age < this.size * 1000 / this.rate - 0.01) return frame
    const { hz, clarity } = estimate()
    if (!hz || !Number.isFinite(hz)) {
      this.stable = 0
      return frame
    }
    const pitch = 69 + 12 * Math.log2(hz / 440)
    frame.midi = Math.round(pitch)
    frame.cents = (pitch - frame.midi) * 100
    frame.clarity = clarity
    const clear = frame.clarity >= 0.90 && Math.abs(frame.cents) <= 32 && peak < 0.995
    if (!clear || this.previous !== frame.midi) this.stable = 0
    this.previous = frame.midi
    if (clear) this.stable += this.ms
    if (this.armed && this.stable >= 30) {
      frame.event = true
      this.armed = false
      this.floor = level
    }
    return frame
  }
}

export class Tracker extends NoteGate {
  constructor(wasm, rate, threshold) {
    super(rate, threshold)
    this.wasm = wasm
    this.samples = new Float32Array(wasm.memory.buffer, wasm.input(), this.size)
    this.samples.fill(0)
    this.estimate = () => ({
      hz: this.wasm.estimate(this.size, this.rate),
      clarity: this.wasm.clarity()
    })
  }

  push(block) {
    this.samples.copyWithin(0, HOP)
    this.samples.set(block, this.size - HOP)
    let power = 0, peak = 0
    for (let i = 0; i < HOP; i++) {
      power += block[i] ** 2
      peak = Math.max(peak, Math.abs(block[i]))
    }
    const level = db(Math.sqrt(power / HOP))
    return this.observe(level, peak, this.estimate)
  }
}
