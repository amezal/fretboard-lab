// The click uses an output-only AudioContext. The browser audio clock sets
// beat times. A short timer fills the queue and never dictates click timing.
export const limits = { bpm: [30, 240], beats: [1, 8], volume: [0, 100] }
export const defaults = { bpm: 80, beats: 4, volume: 30, accent: true }
export function clamp(key, number) {
  const [min, max] = limits[key]
  return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : defaults[key]
}

export function scheduleClick(ctx, output, time, accent) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = accent ? 1480 : 980
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(accent ? .45 : .32, time + .0015)
  gain.gain.exponentialRampToValueAtTime(.0001, time + .035)
  osc.connect(gain).connect(output)
  osc.start(time)
  osc.stop(time + .04)
}

export class BeatClock {
  constructor() {
    this.index = 0
    this.last = null
  }

  // Skip missed beats after a stall, with no burst of catch-up clicks.
  fill(now, bpm, beats, schedule) {
    const interval = 60 / bpm
    let next = this.last == null ? now + .04 : this.last + interval
    if (next < now) {
      const skipped = Math.ceil((now - next) / interval)
      this.index += skipped
      next += skipped * interval
      this.last = next - interval
    }
    while (next < now + .1) {
      schedule(next, this.index % beats)
      this.index = (this.index + 1) % beats
      this.last = next
      next += interval
    }
  }
}

export function metronome(icon) {
  const $ = id => document.getElementById(id)
  const key = 'lab.metronome.v1'
  const settings = { ...defaults }
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    for (const k of Object.keys(limits)) settings[k] = clamp(k, saved?.[k])
    if (typeof saved?.accent === 'boolean') settings.accent = saved.accent
  } catch { /* Optional local preferences. */ }

  let ctx, bus, timer, clock, queue, flash, taps = []
  const lights = [$('miniBeats'), $('beats')]
  function update() {
    $('bpm').value = $('tempo').value = settings.bpm
    $('tempoText').textContent = settings.bpm + ' BPM'
    $('barLength').value = settings.beats
    $('clickVolume').value = settings.volume
    $('volumeText').textContent = settings.volume ? settings.volume + '%' : 'Muted'
    $('accent').checked = settings.accent
    for (const row of lights) {
      if (row.children.length !== settings.beats) {
        row.innerHTML = Array.from({ length: settings.beats }, (_, i) => '<i>' + (i+1) + '</i>').join('')
      }
    }
    if (bus) bus.gain.setTargetAtTime(settings.volume / 100, ctx.currentTime, .005)
  }

  function change(name, value) {
    settings[name] = name === 'accent' ? value : clamp(name, value)
    update()
    try { localStorage.setItem(key, JSON.stringify(settings)) } catch { /* Play without storage. */ }
  }

  function running(value) {
    $('startClick').innerHTML = icon(value ? 'stop' : 'play') + (value ? 'Stop metronome' : 'Start metronome')
    $('quickClick').innerHTML = icon(value ? 'stop' : 'play')
    $('quickClick').title = (value ? 'Stop' : 'Start') + ' metronome (Shift+M)'
    $('quickClick').setAttribute('aria-label', value ? 'Stop metronome' : 'Start metronome')
    $('quickClick').classList.toggle('on', value)
    $('miniBeats').hidden = !value
  }

  function stop() {
    clearInterval(timer)
    clearTimeout(flash)
    ctx?.close().catch(() => {})
    ctx = bus = null
    for (const row of lights) for (const dot of row.children) dot.classList.remove('beat')
    running(false)
  }

  function schedule() {
    clock.fill(ctx.currentTime, settings.bpm, settings.beats, (time, index) => {
      scheduleClick(ctx, bus, time, index === 0 && settings.accent)
      queue.push({ time, index })
    })
    // Drain visuals on the same short timer so a backgrounded render
    // loop cannot accumulate a backlog of old beats.
    while (queue.length && queue[0].time <= ctx.currentTime) {
      const { index } = queue.shift()
      for (const row of lights) {
        for (let i=0; i<row.children.length; i++) row.children[i].classList.toggle('beat', i === index)
      }
      clearTimeout(flash)
      flash = setTimeout(() => {
        for (const row of lights) row.children[index]?.classList.remove('beat')
      }, 160)
    }
  }

  async function toggle() {
    if (ctx) return stop()
    $('clickError').hidden = true
    let current
    try {
      current = ctx = new AudioContext({ latencyHint: 'interactive' })
      running(true)
      await current.resume()
      if (ctx !== current) return
      bus = ctx.createGain()
      bus.gain.value = settings.volume / 100
      bus.connect(ctx.destination)
      clock = new BeatClock()
      queue = []
      schedule()
      timer = setInterval(schedule, 25)
    } catch {
      if (current && current !== ctx) return
      stop()
      $('clickError').hidden = false
      if (!$('metroDialog').open) $('metroDialog').showModal()
    }
  }

  const open = () => $('metroDialog').showModal()
  $('metroButton').onclick = open
  $('startClick').onclick = $('quickClick').onclick = toggle
  $('bpm').onchange = () => change('bpm', $('bpm').valueAsNumber)
  $('tempo').oninput = () => change('bpm', $('tempo').valueAsNumber)
  $('slower').onclick = () => change('bpm', settings.bpm - 1)
  $('faster').onclick = () => change('bpm', settings.bpm + 1)
  $('clickVolume').oninput = () => change('volume', $('clickVolume').valueAsNumber)
  $('barLength').onchange = () => change('beats', Number($('barLength').value))
  $('accent').onchange = () => change('accent', $('accent').checked)
  $('tapTempo').onclick = () => {
    const now = performance.now()
    if (now - taps.at(-1) > 2200) taps = []
    taps.push(now)
    if (taps.length > 5) taps.shift()
    if (taps.length > 1) change('bpm', 60000 * (taps.length - 1) / (now - taps[0]))
  }
  window.addEventListener('pagehide', stop)
  update()
  running(false)
  return { open, toggle, stop }
}
