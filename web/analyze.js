import { Tracker } from './tracker.js'

let tracker, threshold
self.onmessage = async ({ data }) => {
  if (!data.pipe) {
    threshold = data.threshold
    if (tracker) tracker.threshold = threshold
    return
  }
  threshold = data.threshold
  try {
    const { instance } = await WebAssembly.instantiateStreaming(fetch('./pitch.wasm'))
    const { pipe, rate } = data
    let lastChannel
    let lastTime = 0
    pipe.onmessage = ({ data: { block, count, channel, time } }) => {
      if (lastChannel !== channel) {
        tracker = new Tracker(instance.exports, rate, threshold)
        lastChannel = channel
      }
      const frame = tracker.push(block)
      if (count <= channel || frame.event || time - lastTime >= 0.032) {
        self.postMessage({ ...frame, count, channel, time })
        lastTime = time
      }
    }
    self.postMessage({ ready: true })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
