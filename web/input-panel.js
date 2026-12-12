import { AudioInput, guitarChannel } from './audio.js'
import { ampPanel } from './amp-panel.js'
import { label } from './music.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const meters = [$('level'), $('bigLevel')]
const calm = $('calibrationHelp').textContent
const deviceIntro = $('deviceHelp').textContent

export function inputPanel(onNote, onSource, tuner) {
  let lastSound, lastPitch, lastWarning = 0, lastHit = 0, lastFrame = 0
  let calibration = null, failure = '', channelCount = 0
  const input = new AudioInput(frame, state, () => amp.refresh())
  const amp = ampPanel(input, setup)
  let idleTimer, waiting, resumeAfter = 0
  const live = () => input.state === 'live'
  const active = () => input.state !== 'off'
  const track = () => input.stream?.getAudioTracks()[0]
  const deviceKey = 'lab.guitarDevice.v1'
  try {
    const saved = localStorage.getItem(deviceKey)
    if (saved) $('device').add(new Option('Saved interface', saved, true, true))
  } catch { /* Let the user select a device without storage. */ }

  function channels(count = 2) {
    const n = Math.max(count, 2, input.channel + 1)
    $('channel').replaceChildren(...Array.from({length:n}, (_, i) =>
      new Option(i === 1 ? '2 · Direct guitar' : i === 0 ? '1 · Mic / mono' : 'Channel ' + (i+1), i)))
    $('channel').value = input.channel
    $('channel').disabled = input.state === 'request'
    $('routeText').textContent = 'Ch ' + (input.channel + 1)
  }

  const message = text => {
    if ($('message').textContent !== text) $('message').textContent = text
    const line = !active() && !failure ? 'Input off' : (live() ? 'Listening on channel ' + (input.channel + 1) + ' · ' : '') + text
    if ($('audioState').textContent !== line) $('audioState').textContent = line
    if ($('tunerDialog').open && (active() || failure)) $('tunerMessage').textContent = line
  }
  const idle = () => message(failure || (live() ? 'Play one note, then mute the string.' :
    active() ? 'Allow microphone access in your browser.' : 'Click a fret or use arrow keys and Enter.'))

  async function devices() {
    try {
      const list = await navigator.mediaDevices.enumerateDevices()
      const selected = $('device').value
      const devices = list.filter(d => d.kind === 'audioinput' && d.deviceId)
      const options = [new Option('System default', ''), ...devices.map((d, i) =>
        new Option(d.label || 'Input ' + (i + 1), d.deviceId))]
      if (selected && !devices.some(d => d.deviceId === selected)) {
        options.push(new Option('Disconnected input', selected))
      }
      $('device').replaceChildren(...options)
      $('device').value = selected
      const id = track()?.getSettings().deviceId
      if (live() && id && !devices.some(d => d.deviceId === id)) {
        input.stop('Input disconnected. Reconnect it and press Start listening.')
      }
    } catch {
      $('deviceHelp').textContent = 'Device list unavailable. Try the system default in Chrome.'
    }
  }

  function level(value) {
    for (const meter of meters) {
      const count = Math.ceil(Math.max(0, Math.min(1, (value + 72) / 72)) * meter.children.length)
      for (let i = 0; i < meter.children.length; i++) meter.children[i].classList.toggle('lit', i < count)
    }
    $('db').textContent = (value <= -100 ? '—' : Math.round(value)) + ' dB'
  }
  function sensitivity(value) {
    $('threshold').value = -value
    $('thresholdText').textContent = value + ' dB'
    input.setThreshold(value)
  }
  function resetPitch() {
    $('pitch').textContent = '—'
    $('cents').textContent = ''
    $('pitch').removeAttribute('title')
    level(-120)
  }
  function state(error = '') {
    clearTimeout(idleTimer)
    waiting = active()
    onSource(waiting ? 'pending' : 'manual')
    failure = error
    resumeAfter = 0
    $('listen').disabled = !active() && !$('again').hidden
    channelCount = 0
    calibration = null
    lastHit = lastWarning = 0
    lastFrame = lastSound = lastPitch = performance.now()
    $('calibrationHelp').textContent = calm
    $('deviceHelp').textContent = track()?.label ? 'Using ' + track().label : deviceIntro
    channels()
    amp.refresh(failure)
    tuner.state(active(), live(), input.channel, failure)
    $('calibrate').disabled = !live()
    $('device').disabled = input.state === 'request'
    document.body.classList.toggle('live', live())
    $('status').textContent = live() ? 'Listening · Ch ' + (input.channel + 1) : active() ? 'Waiting for permission' : 'Manual mode'
    $('message').className = failure ? 'warn' : ''
    for (const button of document.querySelectorAll('.listen')) {
      button.innerHTML = active() ? icon('stop') + (live() ? 'Stop listening' : 'Cancel') : icon(input.channel === guitarChannel ? 'jack' : 'mic') + 'Start listening'
      button.classList.toggle('stop', active())
    }
    resetPitch()
    idle()
    if (live()) devices()
  }
  function warn(text) {
    lastWarning = performance.now()
    $('message').className = 'warn'
    message(text)
  }

  function frame(f) {
    const now = lastFrame = performance.now()
    if (live() && f.count !== channelCount) {
      channelCount = f.count
      channels(f.count)
      $('deviceHelp').textContent = (track()?.label || 'System input') + ' · ' + input.ctx.sampleRate + ' Hz · ' +
        (f.count === 1 ? 'Mono' : f.count + ' channels')
    }
    level(f.level)
    if (calibration) {
      calibration.levels.push(f.level)
      if (now - calibration.start >= 2000) {
        const values = calibration.levels.sort((a,b) => a - b)
        const background = values[Math.floor(values.length * 0.9)]
        calibration = null
        $('calibrate').disabled = false
        if (background < -100) {
          $('calibrationHelp').textContent = 'Silent channel. Pluck to check the meter before playing.'
        } else if (background > -34) {
          $('calibrationHelp').textContent = 'Too loud. Mute the strings or reduce gain, then retry.'
        } else {
          sensitivity(Math.round(Math.max(-72, background + 10)))
          $('calibrationHelp').textContent = 'Set 10 dB above background, within slider limits. Pluck a string to check.'
        }
      }
      return
    }
    if (live() && waiting) {
      waiting = false
      onSource('live')
    }
    if (!track()?.muted) tuner.frame(f)
    if (live() && f.level > input.threshold) lastSound = now
    if (f.midi !== null) {
      lastPitch = now
      $('pitch').textContent = label(f.midi)
      $('pitch').title = 'Pitch confidence ' + Math.round(f.clarity * 100) + '%'
      const cents = Math.round(f.cents)
      $('cents').textContent = (cents > 0 ? '+' : '') + cents + ' ¢'
    }
    if (live()) {
      if (f.peak >= 0.995) warn('Input clipping. Turn down the gain.')
      else if (track()?.muted) warn('Input muted. Check your system settings.')
      else if (now - lastSound > 3500 && now - lastWarning > 1300) warn('No sound on channel ' + (input.channel + 1) + '. Check device, cable and gain.')
      else if (f.clarity >= .9 && Math.abs(f.cents) > 32 && now - lastHit > 850) warn('Out of tune. Adjust and pluck again.')
      else if (f.level >= input.threshold && now - lastPitch > 1200 && now - lastWarning > 1300) warn('Pitch unclear. Play one clean note.')
    }
    if (!f.event || track()?.muted || document.querySelector('dialog[open]')) return
    if (live() && f.time < resumeAfter) return
    const correct = onNote(f)
    if (correct === null) return
    lastHit = now
    lastWarning = 0
    $('message').className = correct ? 'good' : 'warn'
    message(correct ? label(f.midi) + ' · Correct!' : label(f.midi) + ' · Try again.')
  }

  for (const meter of meters) meter.innerHTML = '<i></i>'.repeat(meter.id === 'level' ? 20 : 45)
  sensitivity(input.threshold)
  state()
  setInterval(() => {
    const now = performance.now()
    if (lastPitch && now - lastPitch > (live() ? 600 : 1700)) {
      lastPitch = 0
      resetPitch()
    }
    if (now - lastFrame > 220 && !active() && $('db').textContent !== '— dB') level(-120)
    if ((lastHit || lastWarning) && now - Math.max(lastHit, lastWarning) > 2300) {
      lastHit = lastWarning = 0
      $('message').className = ''
      idle()
    }
  }, 150)
  $('device').onchange = () => {
    input.setChannel(guitarChannel)
    input.stop()
    try {
      if ($('device').value) localStorage.setItem(deviceKey, $('device').value)
      else localStorage.removeItem(deviceKey)
    } catch { /* Device selection still works for the current page. */ }
  }
  $('channel').onchange = () => {
    const next = Number($('channel').value)
    if (next === input.channel) return
    input.setChannel(next)
    state()
  }
  $('threshold').oninput = () => sensitivity(-Number($('threshold').value))
  $('calibrate').onclick = () => {
    waiting = true
    onSource('pending')
    calibration = { start: performance.now(), levels: [] }
    $('calibrate').disabled = true
    $('calibrationHelp').textContent = 'Measuring background for 2 seconds. Keep quiet…'
  }
  for (const button of document.querySelectorAll('.listen')) {
    button.onclick = () => active() ? input.stop() : input.start($('device').value)
  }
  navigator.mediaDevices?.addEventListener('devicechange', () => {
    // A headphone unplug can redirect the system output to speakers.
    if (input.amp) {
      input.stopAmp()
      warn('Audio devices changed. Check your output before turning the amp back on.')
    }
    if (live() || $('audioDialog').open) devices()
  })
  window.addEventListener('pagehide', () => input.stop())
  function setup() {
    devices()
    $('audioDialog').showModal()
  }
  $('audioSettings').onclick = $('devices').onclick = setup
  $('setupLink').onclick = () => {
    $('optionsDialog').close()
    setup()
  }
  return {
    setup, live,
    // Discard any analysis window still containing the last tuning pluck.
    resumeScoring: () => { if (live()) resumeAfter = input.ctx.currentTime + .09 },
    stop: () => input.stop(),
    clear: () => { if (!active() && input.ctx) input.stop() },
    play: midi => {
      if (active()) return warn('Stop listening to use manual mode.')
      failure = ''
      input.manual(midi)
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => {
        if (!active() && input.ctx) input.stop(failure)
      }, 10000)
    }
  }
}
