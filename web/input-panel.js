import { linuxRoutes } from './linux.js'
import { AudioInput, guitarChannel } from './audio.js'
import { ampPanel } from './amp-panel.js'
import { label } from './music.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const meters = [$('level'), $('bigLevel')]
const calm = $('calibrationHelp').textContent
const supportsOutput = typeof globalThis.AudioContext?.prototype.setSinkId === 'function'

export function inputPanel(onNote, onSource, tuner) {
  let lastSound, lastPitch, lastWarning = 0, lastHit = 0, lastFrame = 0
  let calibration = null, failure = '', channelCount = 0
  const input = new AudioInput(frame, state, () => { amp.refresh(); routeInfo() })
  const amp = ampPanel(input, setup)
  let idleTimer, waiting, resumeAfter = 0
  const live = () => input.state === 'live'
  const active = () => input.state !== 'off'
  const track = () => input.stream?.getAudioTracks()[0]
  const deviceKey = 'lab.guitarDevice.v1'
  const outputKey = 'lab.guitarOutput.v1'
  let routes = [], version = 0, savedDevice, savedOutput = '', initialized = false, closeOnReady = false
  try {
    savedDevice = localStorage.getItem(deviceKey)
    savedOutput = localStorage.getItem(outputKey) || ''
    const size = localStorage.getItem('lab.block')
    if (['64','128','256'].includes(size)) $('period').value = size
  } catch { /* Optional device preferences. */ }
  const route = () => routes.find(r => 'linux:' + r.key === $('device').value)
  const isLinux = () => $('device').value.startsWith('linux:')
  const output = () => supportsOutput && !isLinux() ? $('outputDevice').value : ''
  const clock = () => input.ctx?.currentTime ?? performance.now()/1000
  const displayName = r => ({pipewire:'Linux shared',exclusive:'Exclusive USB',simulation:'Test signal'})[r.engine]
  function routeInfo() {
    const r = route()
    const native = isLinux()
    const channel = input.channel + 1
    const direct = input.channel === guitarChannel
    $('engineName').textContent = native ? 'Interface output' : 'Browser output'
    $('channelLine').hidden = native
    $('outputLine').hidden = native || !supportsOutput || !direct
    $('bufferLine').hidden = !native
    const out = native ? 'USB speakers' : $('outputDevice').selectedOptions[0]?.text || 'System output'
    $('signalPath').textContent = 'Ch ' + channel + ' → ' + (direct ? out : 'Listen only')
    $('signalPath').title = $('signalPath').textContent
    $('routingHelp').textContent = native ?
      (r?.engine === 'exclusive' ? 'Uses the interface alone. If busy, choose Linux shared. ' : 'Shares your interface with other apps. ') +
      'Only input 2 plays through both USB speakers. Try 64 for less delay or 256 if the sound breaks up.' :
      !direct ? 'Microphone mode uses note detection only. The amp stays off.' :
      'Choose the same USB interface for input and output. Browser audio can have extra delay.' +
      (supportsOutput ? '' : ' Set the output in your system settings.')
    if (!active()) $('deviceHelp').textContent = native ? '48 kHz · Input 2 → USB left and right' :
      $('device').value ? 'Check the output and start with the volume low.' :
      'Use Connect guitar to allow access. Check the input name before turning on the amp.'
    for (const id of ['source','device','outputDevice','period']) {
      const disabled = id === 'period' ? active() : input.state === 'request'
      if ($(id).disabled !== disabled) $(id).disabled = disabled
    }
    const chooseFirst = !active() && direct && !$('device').value
    if (!active() && direct) $('ampListen').innerHTML = chooseFirst ? icon('jack') + 'Connect guitar' : icon('amp') + 'Play with amp'
    for (const id of ['playAmp','dialogAmp']) {
      const button = $(id)
      button.hidden = !direct || input.state === 'request'
      button.disabled = live() && !input.ampReady
      button.innerHTML = chooseFirst ? icon('jack') + 'Connect guitar' :
        icon(input.amp ? 'power' : 'amp') + (input.amp ? 'Mute amp' : live() ? 'Turn amp on' : 'Play with amp')
      button.classList.toggle('playing',!!input.amp)
    }
    for (const id of ['listen','dialogListen']) {
      $(id).hidden = chooseFirst
      $(id).classList.toggle('quiet',direct && !active())
      if (direct && !active()) $(id).textContent = 'Listen only'
    }
  }

  function channels(count = 2) {
    const n = Math.max(count, 2, input.channel + 1)
    $('channel').replaceChildren(...Array.from({length:n}, (_, i) =>
      new Option(i === 1 ? '2 · Direct guitar' : i === 0 ? '1 · Mic / mono' : 'Channel ' + (i+1), i)))
    $('channel').value = input.channel
    $('channel').disabled = input.state === 'request'
    routeInfo()
  }

  const message = text => {
    if ($('message').textContent !== text) $('message').textContent = text
    const line = !active() && !failure ? 'Input off' : (live() ? 'Listening on channel ' + (input.channel + 1) + ' · ' : '') + text
    if ($('audioState').textContent !== line) $('audioState').textContent = line
    if ($('tunerDialog').open && (active() || failure)) $('tunerMessage').textContent = line
  }
  const idle = () => message(failure || (live() && !$('again').hidden ? 'Still listening. Play again to start scoring.' :
    live() ? 'Play one note, then mute the string.' :
    active() ? (input.linux ? 'Opening USB input 2 and both speaker outputs…' : 'Allow microphone access in your browser.') :
    input.channel !== guitarChannel ? 'Listen only tracks pitch. The amp is off for this channel.' :
    isLinux() ? 'Start with your speakers low. Play with amp uses input 2 only.' :
    $('device').value ? 'Play with amp sends channel 2 to your selected output. Start with low volume.' :
    'Connect guitar to check your input, or click a fret to practice silently.'))

  async function devices() {
    const request = ++version
    const [list, available] = await Promise.all([
      navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [], linuxRoutes()
    ])
    if (request !== version) return
    routes = available
    const inputs = list.filter(d => d.kind === 'audioinput' && d.deviceId)
    const outputs = list.filter(d => d.kind === 'audiooutput' && d.deviceId)
    const native = routes.map(r => [ 'linux:' + r.key, displayName(r) + ' · ' + r.label ])
    const shared = native.filter((_, i) => routes[i].engine !== 'exclusive')
    const exclusive = native.filter((_, i) => routes[i].engine === 'exclusive')
    const preferred = document.documentElement.hasAttribute('data-desktop') && exclusive.length === 1
      ? exclusive[0][0] : shared.length === 1 ? shared[0][0] : ''
    const selected = initialized || active() ? $('device').value : savedDevice ?? preferred
    const sink = savedOutput
    initialized = true
    const system = track()?.label ? 'Browser · ' + track().label : 'Browser · System input'
    const options = [...native, ['', system], ...inputs.map((d,i) =>
      [d.deviceId, 'Browser · ' + (d.label || 'Input ' + (i+1))])]
    if (!options.some(([v]) => v === selected)) options.push([selected,'Saved input · check connection'])
    for (const id of ['source','device']) {
      $(id).replaceChildren(...options.map(([v,text]) => new Option(text,v,false,selected === v)))
    }
    const speakers = [['','System output'], ...outputs.map((d,i) => [d.deviceId,d.label || 'Output '+(i+1)])]
    if (sink && !speakers.some(([v]) => v === sink)) speakers.push([sink,'Saved output · check connection'])
    $('outputDevice').replaceChildren(...speakers.map(([v,text]) => new Option(text,v,false,sink === v)))
    const id = track()?.getSettings().deviceId
    if (live() && id && list.length && !inputs.some(d => d.deviceId === id)) {
      return input.stop('Input disconnected. Reconnect it and start again.')
    }
    routeInfo()
    if (!active()) idle()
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
    if (!active()) closeOnReady = false
    resumeAfter = 0
    channelCount = 0
    calibration = null
    lastHit = lastWarning = 0
    lastFrame = lastSound = lastPitch = performance.now()
    $('calibrationHelp').textContent = calm
    $('deviceHelp').textContent = track()?.label ? 'Using ' + track().label : ''
    channels()
    amp.refresh(failure)
    tuner.state(active(), live(), input.channel, failure)
    $('calibrate').disabled = !live()
    document.body.classList.toggle('live', live())
    $('status').textContent = live() ? 'Listening · Ch ' + (input.channel + 1) : active() ? (input.linux ? 'Opening USB' : 'Waiting for permission') : 'Manual mode'
    $('message').className = failure ? 'warn' : ''
    for (const button of document.querySelectorAll('.listen')) {
      button.innerHTML = active() ? icon('stop') + (live() ? 'Stop listening' : 'Cancel') : icon(input.channel === guitarChannel ? 'jack' : 'mic') + 'Start listening'
      button.classList.toggle('stop', active())
    }
    routeInfo()
    resetPitch()
    idle()
    if (live() && !input.linux) devices()
  }
  function warn(text) {
    lastWarning = performance.now()
    $('message').className = 'warn'
    message(text)
  }

  function frame(f) {
    const now = lastFrame = performance.now()
    if (live() && (f.count !== channelCount || (input.linux && input.linux.frames !== f.frames))) {
      if (input.linux) input.linux.frames = f.frames
      channelCount = f.count
      channels(f.count)
      const outputMs = input.ctx?.outputLatency
      $('deviceHelp').textContent = input.linux ?
        '48 kHz · ' + f.frames + ' frames · ' + (f.frames / 48).toFixed(1) + ' ms per block, plus hardware delay' :
        (track()?.label || 'System input') + ' · ' + input.ctx.sampleRate + ' Hz · ' +
        (f.count === 1 ? 'Mono' : f.count + ' channels') +
        (outputMs > 0 ? ' · Output estimate ' + Math.round(outputMs*1000) + ' ms' : '')
      if (closeOnReady && input.amp && $('audioDialog').open) $('audioDialog').close()
      closeOnReady = false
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
      onSource(input.linux && route()?.engine === 'simulation' ? 'manual' : 'live')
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
      else if ($('again').hidden && now - lastSound > 3500 && now - lastWarning > 1300) warn('No sound on channel ' + (input.channel + 1) + '. Check device, cable and gain.')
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
  devices()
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
  function remember(key, value) {
    try { localStorage.setItem(key,value) } catch { /* Optional. */ }
  }
  $('source').onchange = () => {
    $('device').value = $('source').value
    $('device').dispatchEvent(new Event('change'))
  }
  $('device').onchange = () => {
    initialized = true
    input.setChannel(guitarChannel)
    input.stop()
    remember(deviceKey,$('device').value)
    devices()
  }
  $('outputDevice').onchange = () => {
    input.stop()
    savedOutput = $('outputDevice').value
    remember(outputKey,savedOutput)
    routeInfo()
  }
  $('period').onchange = () => remember('lab.block',$('period').value)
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
  function start(event, withAmp = false) {
    const r = route()
    if (isLinux() && !r) return warn('USB interface unavailable. Reconnect it and open Audio setup.')
    if (r && r.engine !== 'simulation' && !event.isTrusted) return
    if (input.state === 'request') return
    // Never monitor an unknown default input without a second explicit click.
    if (!r && !$('device').value) withAmp = false
    input.start($('device').value, {
      route:r, period:Number($('period').value), output:output(),
      amp:withAmp ? amp.settings : null
    })
    closeOnReady = withAmp && event.currentTarget === $('dialogAmp')
  }
  function playWithAmp(event) {
    if (input.amp) return input.stopAmp()
    if (live()) return $('ampToggle').click()
    start(event,true)
  }
  $('playAmp').onclick = $('dialogAmp').onclick = playWithAmp
  for (const button of document.querySelectorAll('.listen')) {
    button.onclick = event => active() ? input.stop() : start(event, button.id === 'ampListen')
  }
  navigator.mediaDevices?.addEventListener('devicechange', () => {
    // A headphone unplug can redirect the system output to speakers.
    if (input.amp && !input.linux) {
      input.stopAmp()
      warn('Audio devices changed. Check your output before turning the amp back on.')
    }
    devices()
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
  const clear = () => { if (!active() && input.ctx) input.stop() }
  // Let the last analysis window pass without resetting the live note gate.
  // A held string must not score twice across a drill or tuner change.
  const resumeScoring = () => { if (live()) resumeAfter = clock() + .09 }
  return {
    setup, live, clear, resumeScoring,
    stop: () => input.stop(),
    newPrompt() {
      clear()
      resumeScoring()
      if (!lastWarning && !failure) {
        lastHit = 0
        lastSound = performance.now()
        $('message').className = ''
        idle()
      }
    },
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
