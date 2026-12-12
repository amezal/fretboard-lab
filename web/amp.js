// A mono amp on its own branch of the live graph. The pitch detector
// still sees the original input. No worker, timer or note gate in this path.
export const voices = {
  Clean: { drive: 15, tone: 58 },
  Edge: { drive: 46, tone: 52 },
  Crunch: { drive: 78, tone: 43 }
}

const curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh(3 * (i / 2048 - 1)))
const fraction = n => Number.isFinite(n) ? Math.max(0, Math.min(n, 100)) / 100 : 0

export function createAmp(source, settings) {
  const ctx = source.context
  const split = ctx.createChannelSplitter(2)
  // Discrete inputs leave output 2 silent if the stereo source becomes mono.
  split.channelInterpretation = 'discrete'
  const filter = (type, hz, q, gain = 0) => {
    const node = ctx.createBiquadFilter()
    node.type = type
    node.frequency.value = hz
    node.Q.value = q
    node.gain.value = gain
    return node
  }
  const lowCut = filter('highpass', 65, -3)
  const preamp = ctx.createGain()
  const tubes = ctx.createWaveShaper()
  tubes.curve = curve
  tubes.oversample = 'none'
  const presence = filter('peaking', 1700, .85, 2)
  const tone = filter('highshelf', 1800, 1)
  const speaker = filter('lowpass', 4800, -3)
  const rolloff = filter('lowpass', 6200, -3)
  // A bounded final stage leaves room for the metronome. No lookahead.
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = new Float32Array([-1, 0, 1])
  const master = ctx.createGain()
  master.gain.value = 0
  function update({ drive, tone: brightness, volume }, initial = false) {
    const now = ctx.currentTime
    const d = fraction(drive)
    const set = (param, value) => {
      if (initial) param.value = value
      else param.setTargetAtTime(value, now, .006)
    }
    set(preamp.gain, .5 * 24 ** d)
    set(tone.gain, 16 * fraction(brightness) - 8)
    // Smooth changes in the controls, never buffer the played signal.
    master.gain.setTargetAtTime(.68 * fraction(volume) / (1 + d), now, .004)
  }
  update(settings, true)
  split.connect(lowCut, 1)
  lowCut.connect(preamp).connect(tubes).connect(presence).connect(tone)
    .connect(speaker).connect(rolloff).connect(ceiling).connect(master)
  master.connect(ctx.destination)
  source.connect(split)
  return {
    update,
    disconnect() {
      master.disconnect()
      source.disconnect(split)
    }
  }
}
