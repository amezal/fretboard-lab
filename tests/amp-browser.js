// Run as a console snippet on Fretboard Lab. Only offline browser rendering,
// no device permission, no audio output, no storage or UI changes.
(async () => {
  const { createAmp, voices } = await import(new URL('./amp.js', location.href))
  const { pluck } = await import(new URL('./pluck.js', location.href))
  const results = []
  const peak = a => a.reduce((p,x) => Math.max(p,Math.abs(x)), 0)
  for (const rate of [44100,48000]) {
    async function render(name, channel = 1, volume = 100, mono = false) {
      const ctx = new OfflineAudioContext(2, rate / 2, rate)
      const source = ctx.createBufferSource()
      const data = source.buffer = ctx.createBuffer(mono ? 1 : 2, rate / 2, rate)
      // Use a single impulse for onset timing, then a low E and a hard attack.
      const start = 4096
      data.getChannelData(channel)[start] = .5
      data.copyToChannel(pluck(40, rate, .17, {gain:.13}), channel, start * 2)
      data.copyToChannel(pluck(52, rate, .07, {gain:1}), channel, start * 4)
      createAmp(source, { ...voices[name], volume })
      source.start()
      const out = await ctx.startRendering()
      const left = out.getChannelData(0)
      const right = out.getChannelData(1)
      if (!left.every((s,i) => s === right[i] && Number.isFinite(s))) throw Error('Unbalanced output')
      return left
    }
    if (peak(await render('Crunch',0)) || peak(await render('Clean',0,100,true)) || peak(await render('Edge',1,0))) {
      throw Error('Channel 1, mono or zero volume leaked')
    }
    let previous
    for (const name of Object.keys(voices)) {
      const out = await render(name)
      const first = out.findIndex(v => Math.abs(v) > .00001) - 4096
      const impulse = out.slice(4096,4200).map(Math.abs)
      const peakAt = impulse.indexOf(peak(impulse))
      const lowE = peak(out.slice(8192, 16384))
      if (peak(out) > .69 || lowE < .03 || first < 0 || first > 12) throw Error('Unexpected amp level or onset')
      if (previous && previous.every((s,i) => s === out[i])) throw Error('No preset change')
      results.push({rate, name, first, peakAt, peak: peak(out), lowE})
      previous = out
    }
  }
  return results
})()
