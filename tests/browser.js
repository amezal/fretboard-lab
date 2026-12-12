// Run on a fresh http://localhost:4173 page after a click in the page.
// Replace the browser media API before ever pressing a listening button.
// Use an empty browser profile, since this exercise changes practice settings.
(async () => {
  const results = []
  const key = 'lab.progress.v1'
  if (localStorage.getItem(key)) throw Error('Use an empty temporary profile for synthetic progress tests.')
  const history = () => JSON.parse(localStorage.getItem(key) || '[]')
  const originalRandom = Math.random
  const check = (ok, what) => {
    if (!ok) throw Error('Failed: ' + what)
    results.push(what)
  }
  const $ = id => document.getElementById(id)
  const click = id => $(id).click()
  const change = (id, value) => {
    $(id).value = value
    $(id).dispatchEvent(new Event('change', { bubbles: true }))
  }
  const mode = name => document.querySelector('[data-mode="' + name + '"]').click()
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  async function until(ok, description, limit = 2200) {
    const start = performance.now()
    while (!ok() && performance.now() - start < limit) await wait(20)
    check(ok(), description)
  }
  const score = () => parseInt($('score').textContent)
  const prompt = () => document.querySelector('h1').textContent
  const notice = text => $('message').textContent.includes(text)
  // The page attached its hotplug listener at startup, before these stubs.
  const hotplugTarget = navigator.mediaDevices
  const fake = new EventTarget()
  let denied = true, mono = false, stream, calls = 0, constraints
  const ctx = new AudioContext()
  let destination
  fake.getUserMedia = async options => {
    calls++
    constraints = options.audio
    if (denied) throw new DOMException('Test rejection', 'NotAllowedError')
    destination = ctx.createMediaStreamDestination()
    if (mono) destination.channelCount = 1
    stream = destination.stream
    if (mono) stream.getAudioTracks()[0].getSettings = () => ({ channelCount: 1 })
    return stream
  }
  fake.enumerateDevices = async () => [{ label: 'Synthetic stereo', deviceId: stream?.getAudioTracks()[0].getSettings().deviceId || 'fake', kind: 'audioinput' }]
  Object.defineProperty(navigator, 'mediaDevices', { value: fake, configurable: true })
  check(navigator.mediaDevices === fake, 'Isolated media API')
  // Replace every physical output with a disconnected test sink. Offline
  // contexts still render into their own memory buffers.
  const connect = AudioNode.prototype.connect
  let meter
  AudioNode.prototype.connect = function(target, ...args) {
    if (this.context instanceof AudioContext && target === this.context.destination) {
      const silent = this.context.createMediaStreamDestination()
      meter = this.context.createAnalyser()
      connect.call(meter, silent)
      return connect.call(this, meter, ...args)
    }
    return connect.call(this, target, ...args)
  }
  check(AudioNode.prototype.connect !== connect, 'Real audio outputs isolated')
  const level = () => {
    const samples = new Float32Array(meter.fftSize)
    meter.getFloatTimeDomainData(samples)
    return samples.reduce((n,v) => Math.max(n,Math.abs(v)),0)
  }
  const tone = (hz, duration, amplitude = .2, channel = 1) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    gain.gain.value = amplitude
    osc.frequency.value = hz
    const merge = ctx.createChannelMerger(2)
    osc.connect(gain).connect(merge, 0, channel)
    merge.connect(destination)
    osc.start()
    osc.stop(ctx.currentTime + duration)
  }
  const fret = (row, n) => document.querySelectorAll('.position')[row*13 + n].click()
  const close = () => document.querySelector('dialog[open]').close()
  try {
    await ctx.resume()
    check([...document.querySelectorAll('select')].every(s => s.hidden), 'All menus use custom controls')
    mode('Scale')
    click('scaleBox')
    check(document.querySelectorAll('#choicesList [role=option]').length === 29, 'All 29 scales listed')
    const search = document.querySelector('.pickerMenu input')
    search.value = 'aeolian'
    search.dispatchEvent(new Event('input'))
    document.querySelector('#choicesList [role=option]').click()
    check($('scale').value === 'Natural minor' && !$('scaleBox').matches('[aria-expanded=true]'), 'Mode search and select')
    click('scaleBox')
    document.querySelector('#choicesList [data-value="Locrian"]').click()
    check($('sequence').textContent.includes('♭5'), 'Locrian spelling')
    click('settings')
    check($('session').hidden && $('goalRow').hidden && $('settingsSessions').getAttribute('aria-checked') === 'false',
      'Continuous practice by default')
    click('settingsSessions')
    check(!$('goalRow').hidden && !$('session').hidden && $('sessions').getAttribute('aria-checked') === 'true',
      'Settings enables the counter and length picker')
    click('goalPicker')
    document.querySelector('#choicesList [data-value="20"]').click()
    check($('goal').value === '20' && $('optionsDialog').open, 'Session selector inside dialog')
    close()
    click('ampButton')
    check($('ampToggle').disabled && $('ampState').textContent === 'Off' && calls === 0, 'Amp off without permission or live input')
    $('ampVoices').lastElementChild.click()
    check($('amp-drive').value === '78' && $('amp-volume').value === '20', 'Crunch keeps low startup volume')
    close()
    mode('Interval')
    change('root', 0)
    change('tuning', 'E standard')
    change('goal', 5)
    click('intervals')
    for (const box of $('checks').querySelectorAll('input')) box.checked = box.value === '7'
    $('intervalForm').requestSubmit()
    check(!document.querySelector('.target'), 'Hint hidden')
    click('tunerButton')
    click('tunerTest')
    await until(() => $('tunerNote').textContent === 'E2' && $('tunerAdvice').textContent.includes('Flat'), 'Silent low E tuner test')
    close()
    await wait(150)
    check(!history().length && calls === 0, 'Tuning made no progress and requested no input')
    click('metroButton')
    $('clickVolume').value = 0
    $('clickVolume').dispatchEvent(new Event('input'))
    change('bpm', 180)
    change('barLength', 3)
    click('startClick')
    await until(() => $('beats').children[1].classList.contains('beat'), 'Muted metronome advances')
    close()
    await until(() => $('miniBeats').children[2].classList.contains('beat'), 'Metronome continues in practice')
    click('quickClick')
    check($('miniBeats').hidden && $('tempoText').textContent === '180 BPM' && calls === 0, 'Quick stop, tempo and no input request')
    const { scheduleClick, BeatClock } = await import(new URL('./metronome.js', location.href))
    const offline = new OfflineAudioContext(1, 96000, 48000)
    const clock = new BeatClock()
    for (let i=0; i<80; i++) clock.fill(i/40,120,3,(at,beat) => scheduleClick(offline,offline.destination,at,beat===0))
    const rendered = (await offline.startRendering()).getChannelData(0)
    const starts = [], peaks = []
    let lastSound = -5000
    for (let i=0; i<rendered.length; i++) {
      const abs = Math.abs(rendered[i])
      if (abs <= .01) continue
      if (i - lastSound > 2000) { starts.push(i); peaks.push(0) }
      lastSound = i
      peaks[peaks.length-1] = Math.max(peaks.at(-1),abs)
    }
    check(starts.length === 4 && starts.every((at,i) => Math.abs(at - starts[0] - i*24000)<10), 'Offline audio renders four half-second beats')
    check(peaks[0] > peaks[1] && peaks[3] > peaks[2], 'Downbeat accent every three beats')
    click('hint')
    check(document.querySelectorAll('.target').length === 7 && prompt().includes('G'), 'G positions shown')
    fret(5, 0)
    await until(() => notice('E2') && score() === 0, 'Wrong low E held at zero')
    fret(2, 0)
    await until(() => score() === 1 && !document.querySelector('.target'), 'Correct G and hint cleared')
    fret(2, 0)
    await until(() => score() === 2, 'Repeated G with fresh attack')
    click('sessions')
    click('sessions')
    check(score() === 2 && $('score').textContent === '2 / 5', 'Switching keeps the current count')
    check(calls === 0, 'Manual path never asked for audio')
    const trial = history().at(-1).trials
    check(trial.length === 2 && trial[0].helpedFirst && trial.every(t => t.source === 'manual'),
      'Manual and hinted trials tagged separately')
    // Never invoke a local hardware driver, even when a Linux route exists.
    change('source','')
    check($('device').value === '', 'Main input picker selects browser path')
    click('playAmp')
    await until(() => notice('denied') && $('status').textContent === 'Manual mode', 'Rejected permission')
    denied = false
    click('audioSettings')
    await until(() => [...$('device').options].some(opt => opt.value === 'fake'), 'Fake device visible')
    change('source', 'fake')
    check($('device').value === 'fake', 'Main and setup pickers stay in sync')
    check($('channel').value === '1' && $('channel').selectedOptions[0].text.includes('Direct'), 'Channel 2 before Start')
    mono = true
    click('dialogListen')
    await until(() => notice('Channel 2 unavailable') && stream.getAudioTracks()[0].readyState === 'ended', 'Mono refused without taking channel 1')
    mono = false
    click('dialogListen')
    await until(() => $('deviceHelp').textContent.includes('2 channels') && $('channel').value === '1', 'Two channels exposed with 2 selected')
    check(constraints.channelCount.min === 2, 'Requested stereo')
    check(constraints.deviceId.exact === 'fake' && !constraints.echoCancellation &&
      !constraints.noiseSuppression && !constraints.autoGainControl, 'Requested unprocessed input')
    check(document.body.classList.contains('live'), 'Listening indicator')
    await until(() => notice('No sound'), 'Silent input warning', 5200)
    check(history().at(-1).trials.length === 2, 'Silence added no attempt')
    close()
    click('ampButton')
    click('ampToggle')
    check(!$('muteAmp').hidden && $('ampState').textContent === 'On', 'Opt-in channel 2 amp')
    tone(196, .3, .6, 0)
    await wait(180)
    check(level() === 0, 'Live amp rejects channel 1')
    tone(110, .3, .1)
    await until(() => level() > .01, 'Live guitar reaches isolated amp output')
    await wait(420)
    check(score() === 2 && history().at(-1).trials.length === 2, 'Setting amp tone pauses practice')
    click('ampToggle')
    check($('muteAmp').hidden && document.body.classList.contains('live'), 'Amp off retains input')
    click('ampToggle')
    hotplugTarget.dispatchEvent(new Event('devicechange'))
    check($('muteAmp').hidden, 'Device changes turn off playback')
    click('ampToggle')
    close()
    await until(() => $('pitch').textContent === '—', 'Previous amp test pitch cleared')
    tone(196, .3, .5, 0)
    await wait(450)
    check(score() === 2 && $('pitch').textContent === '—' && history().at(-1).trials.length === 2, 'Correct note on mic channel 1 is ignored')
    click('tunerButton')
    tone(196, .3, .7, 0)
    tone(110, .3)
    await until(() => $('tunerNote').textContent === 'A2' && $('tunerAdvice').textContent === 'In tune', 'Tuner isolates quieter guitar on channel 2')
    await wait(400)
    tone(196, .3)
    await until(() => $('tunerNote').textContent === 'G3' && score() === 2, 'Tuning cannot score a target')
    await wait(400)
    close()
    await wait(100)
    check(document.body.classList.contains('live') && history().at(-1).trials.length === 2, 'Tuner returned to existing practice stream')
    click('audioSettings')
    tone(300, 2.3, .001)
    click('calibrate')
    await until(() => !$('calibrate').disabled && Number($('threshold').value) > 48, 'Quiet level calibration', 3500)
    close()
    await wait(600)
    tone(220, .3)
    await until(() => notice('A3') && score() === 2, 'Wrong input pitch ignored')
    await wait(450)
    tone(196, .95)
    await until(() => score() === 3 && $('pitch').textContent === 'G3', 'Matched channel 2')
    await wait(1200)
    check(score() === 3, 'Held note counted once')
    const corrected = history().at(-1).trials
    check(corrected.length === 3 && corrected[2].source === 'live' && !corrected[2].first &&
      corrected[2].ms > 0, 'One guitar attempt with first miss and correction time')
    stream.getAudioTracks()[0].dispatchEvent(new Event('ended'))
    await until(() => notice('disconnected') && !document.body.classList.contains('live'), 'Unplug stops capture')
    check($('ampState').textContent === 'Off', 'Unplug stops amp')
    click('listen')
    await until(() => $('deviceHelp').textContent.includes('2 channels') && $('channel').value === '1', 'Restart after reconnect on channel 2')
    check($('ampState').textContent === 'Off', 'Reconnect does not play audio')
    click('ampButton')
    click('ampToggle')
    click('ampSetup')
    click('channelPicker')
    document.querySelector('#choicesList [data-value="0"]').click()
    check($('ampState').textContent === 'Off' && stream.getTracks()[0].readyState === 'ended', 'Switch to mic releases amp and track')
    click('dialogListen')
    await until(() => $('deviceHelp').textContent.includes('2 channels') && $('channel').value === '0', 'Explicit mic mode on synthetic device')
    $('audioDialog').close()
    check($('ampToggle').hidden && $('ampToggle').disabled, 'Amp unavailable for mic')
    click('ampSetup')
    change('channel', 1)
    $('audioDialog').close()
    close()
    click('playAmp')
    await until(() => $('deviceHelp').textContent.includes('2 channels') && $('ampState').textContent==='On', 'One-click guitar and amp')
    click('playAmp')
    check($('ampState').textContent === 'Off' && document.body.classList.contains('live'), 'Main amp mute keeps detection active')
    click('listen')
    check(stream.getTracks()[0].readyState === 'ended', 'Stop released track')
    click('tunerButton')
    click('tunerListen')
    await until(() => document.body.classList.contains('live') && $('deviceHelp').textContent.includes('2 channels'), 'Tuner can start its own input')
    close()
    await until(() => stream.getTracks()[0].readyState === 'ended', 'Tuner releases its own input on close')
    for (const n of [4,5]) {
      fret(0,3)
      await until(() => score() === n, 'Manual score ' + n)
    }
    check(prompt().includes('complete'), 'Session completed')
    click('again')
    check(score() === 0, 'Restart')
    mode('Note')
    click('hint')
    document.querySelector('.target').click()
    await until(() => score() === 1, 'Note trainer match')
    mode('Scale')
    change('scale', 'Major')
    change('order', 'Forward')
    fret(1,1)
    await until(() => score() === 1 && prompt().includes('Major 2nd'), 'Scale degree advanced')
    mode('Changes')
    click('chords')
    $('progression').value = 'H9'
    $('chordForm').requestSubmit()
    check(!$('invalid').hidden, 'Invalid chord rejected')
    $('progression').value = 'Bm G'
    $('transpose').value = '1'
    $('chordForm').requestSubmit()
    check(prompt().includes('Cm'), 'Custom progression transposed')
    for (const [row, pos] of [[1,1],[1,4],[2,0]]) {
      const before = score()
      fret(row,pos)
      await until(() => score() === before + 1, 'Chord tone ' + (before + 1))
    }
    check(prompt().includes('A♭'), 'Next chord')
    click('progressButton')
    check($('sources').querySelector('[aria-pressed=true]').value === 'manual' &&
      $('nextTitle').textContent === 'Find random notes', 'Manual scores cannot advance the path')
    const beforeDrill = calls
    click('startDrill')
    check(prompt().includes('Find') && $('goal').value === '10' && calls === beforeDrill, 'Suggested drill starts with no new mic request')
    click('sessions')
    click('returnFree')
    check(prompt().includes('Cm') && $('goal').value === '5', 'Original free exercise restored')
    check($('session').hidden && $('goalRow').hidden && !JSON.parse(localStorage.getItem('lab.v1')).sessions,
      'Session choice applies to suggested and free drills')
    click('sessions')

    // Control the note picker only for two reproducible rounds. No app
    // results or history are injected. Every tone goes through the graph.
    const pitches = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']
    let index = 0
    Math.random = () => (++index % 11) / 11
    mode('Note')
    click('reset')
    click('playAmp')
    await until(() => $('ampState').textContent === 'On', 'One guitar connection for two rounds')
    const connected = stream.getTracks()[0], startCount = calls
    const sameGuitar = () => calls === startCount && connected.readyState === 'live' &&
      $('ampState').textContent === 'On' && !$('listen').disabled && $('listen').textContent.includes('Stop')
    mode('Scale')
    mode('Interval')
    mode('Changes')
    mode('Note')
    check(sameGuitar() && $('amp-drive').value === '78', 'Changing trainers keeps input, amp and tone')
    for (let round = 0; round < 2; round++) {
      if (round) click('again')
      check(sameGuitar() && score() === 0, 'Ready for round ' + (round + 1))
      await wait(220)
      for (let n = 0; n < 5; n++) {
        const target = pitches.indexOf(document.querySelector('h1 em').textContent)
        if (round === 0 && n === 0) {
          tone(440 * 2 ** ((target - 8) / 12), .18)
          await wait(350)
        }
        tone(440 * 2 ** ((target - 9) / 12), .18)
        await until(() => score() === n + 1, 'Generated note ' + (round * 5 + n + 1))
        await wait(220)
      }
      check(sameGuitar() && prompt().includes('complete'), 'Guitar stays on after round ' + (round + 1))
      const saved = localStorage.getItem(key)
      tone(196,.17)
      await until(() => $('pitch').textContent === 'G3' && level() > 0, 'Amp and pitch still live after last note')
      await wait(230)
      check(score() === 5 && localStorage.getItem(key) === saved, 'Extra playing leaves completed score and history alone')
      click('review')
      check($('nextTitle').textContent === (round ? '3rds, 4ths and 5ths from C' : 'Find random notes'),
        'Recommendation after round ' + (round + 1))
      close()
    }
    click('listen')
    check(connected.readyState === 'ended' && $('ampState').textContent === 'Off', 'Stop works on completion screen')
    click('progressButton')
    const row = $('progressRows').querySelector('[value=notes]')
    check(row.innerText.includes('90%') && row.innerText.includes('Mastered'), 'Two guitar rounds and first-try rate')
    check([...$('trend').querySelectorAll('b')].map(b => b.textContent).join(',') === '80%,100%', 'Session history')
    check($('coverage').querySelectorAll('.hit').length >= 6, 'Root coverage')
    close()
    click('sessions')
    check($('again').hidden && !prompt().includes('complete') && $('session').hidden, 'Turn off sessions from a completed round')
    click('progressButton')
    check($('nextCaption').textContent.includes('Continuous'), 'Suggestions respect continuous play')
    close()
    return results
  } catch (err) {
    return { passed: results, error: err.message, state: [prompt(), $('message').textContent, $('deviceHelp').textContent, $('pitch').textContent, $('calibrationHelp').textContent] }
  } finally {
    if ($('status').textContent !== 'Manual mode') click('listen')
    Math.random = originalRandom
    await ctx.close()
    AudioNode.prototype.connect = connect
    delete navigator.mediaDevices
  }
})()
