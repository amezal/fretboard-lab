import { label, tunings } from './music.js'
import { frequency } from './tracker.js'

// Smooth the absolute pitch, so crossing a semitone boundary can't average
// +49 and -49 cents to a false "in tune" reading.
export class TuningMeter {
  reset() {
    this.pitch = null
  }

  read(frame, target = null) {
    if (frame.midi == null || frame.clarity < .9 || frame.peak >= .995) return null
    const pitch = frame.midi + frame.cents / 100
    this.pitch = this.pitch == null || Math.abs(pitch - this.pitch) > .45
      ? pitch : .65 * this.pitch + .35 * pitch
    const midi = Math.round(this.pitch)
    const cents = Math.round((this.pitch - (target ?? midi)) * 100)
    const far = Math.abs(cents) > 100
    const inTune = Math.abs(cents) <= 5
    const advice = far ? 'Check string · aim for ' + label(target) :
      inTune ? 'In tune' : cents < 0 ? 'Flat · tune up' : 'Sharp · tune down'
    return { midi, hz: frequency(this.pitch), cents, far, inTune, advice }
  }
}

export function tuner(getTuning) {
  const $ = id => document.getElementById(id)
  const dialog = $('tunerDialog')
  const meter = new TuningMeter()
  let target = null, timeout, practiceLive = false
  function clear() {
    clearTimeout(timeout)
    meter.reset()
    $('tunerNote').textContent = '—'
    $('tunerHz').textContent = 'A4 = 440 Hz'
    $('tunerAdvice').textContent = 'Play one open string'
    $('tunerCents').textContent = '— cents'
    $('needle').hidden = true
    $('dial').classList.remove('centered')
    for (const button of $('openStrings').children) button.classList.remove('heard')
  }

  function select(midi) {
    target = midi
    $('tunerAuto').setAttribute('aria-pressed', target === null)
    for (const button of $('openStrings').children) {
      button.setAttribute('aria-pressed', Number(button.value) === target)
    }
    clear()
  }

  function open(input) {
    input.clear()
    practiceLive = input.live()
    const tuning = getTuning()
    $('tunerTuning').textContent = tuning + ' · low to high'
    $('openStrings').replaceChildren(...[...tunings[tuning]].reverse().map(midi => {
      const button = document.createElement('button')
      button.textContent = label(midi)
      button.value = midi
      button.onclick = () => select(target === midi ? null : midi)
      return button
    }))
    $('tunerAuto').onclick = () => select(null)
    $('tunerSetup').onclick = input.setup
    $('tunerTest').onclick = () => input.play((target ?? tunings[tuning][5]) - .16)
    select(null)
    // A dialog's close event can wait for a screen repaint. Release a
    // tuner-only stream as soon as the dialog stops being open.
    const closing = new MutationObserver(() => {
      if (dialog.open) return
      closing.disconnect()
      clear()
      if (practiceLive) input.resumeScoring()
      else input.stop()
    })
    dialog.showModal()
    closing.observe(dialog, { attributeFilter: ['open'] })
  }

  function state(active, live, channel, message) {
    if (!live) practiceLive = false
    $('tunerSource').textContent = (live ? 'Listening · ' : '') + 'Channel ' + (channel + 1)
    $('tunerMessage').textContent = message || (live ? 'Practice scoring is paused.' :
      active ? 'Waiting for input permission…' : 'Input off. Start listening or try a silent test signal.')
    $('tunerTest').hidden = active
    clear()
  }

  function frame(data) {
    if (!dialog.open || $('audioDialog').open) return
    const reading = meter.read(data, target)
    if (!reading) return
    const { midi, hz, cents, far, inTune, advice } = reading
    $('tunerNote').textContent = label(midi)
    $('tunerHz').textContent = hz.toFixed(1) + ' Hz'
    $('tunerAdvice').textContent = advice
    $('tunerCents').textContent = far ? 'Off scale' : (cents > 0 ? '+' : '') + cents + ' cents'
    $('dial').classList.toggle('centered', inTune)
    $('needle').hidden = far
    $('needle').style.left = Math.min(100, Math.max(0, cents + 50)) + '%'
    for (const button of $('openStrings').children) {
      button.classList.toggle('heard', target === null && Number(button.value) === midi)
    }
    clearTimeout(timeout)
    timeout = setTimeout(clear, $('tunerTest').hidden ? 650 : 2000)
  }

  return { open, frame, state }
}
