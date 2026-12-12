// AudioWorklet runs on the browser audio thread. Copy one channel into a
// reusable packet. Structured clone takes a snapshot only every 512 samples.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.packet = { block: new Float32Array(512), count: 0, channel: 0, time: 0 }
    this.at = 0
    this.port.onmessage = ({ data }) => {
      if (data.pipe) this.pipe = data.pipe
      this.packet.channel = data.channel
      this.at = 0
    }
  }

  process(inputs) {
    const channels = inputs[0]
    const p = this.packet
    if (!this.pipe || !channels.length) return true
    // Only the requested channel may contribute samples, even to the meter.
    const selected = channels[p.channel]
    if (!selected) {
      if (p.count !== channels.length) {
        p.count = channels.length
        p.time = currentTime
        p.block.fill(0)
        this.at = 0
        this.pipe.postMessage(p)
      }
      return true
    }
    for (let i = 0; i < selected.length; i++) {
      p.block[this.at++] = selected[i]
      if (this.at === p.block.length) {
        p.count = channels.length
        p.time = currentTime + (i + 1) / sampleRate
        this.pipe.postMessage(p)
        this.at = 0
      }
    }
    return true
  }
}
registerProcessor('capture', Capture)
