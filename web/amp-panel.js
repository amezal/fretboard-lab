import { voices } from './amp.js'
import { guitarChannel } from './audio.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)

export function ampPanel(input, setup) {
  const settings = { ...voices.Clean, volume: 20 }
  const controls = {}
  const dialog = $('ampDialog')
  const presets = [...$('ampVoices').children]
  const power = $('ampToggle')

  function update() {
    for (const [name, slider] of Object.entries(controls)) {
      slider.value = settings[name]
      slider.parentElement.style.setProperty('--angle', settings[name] * 2.7 + 'deg')
      slider.parentElement.querySelector('output').textContent = settings[name] + (name === 'volume' ? '%' : '')
    }
    for (const preset of presets) {
      const { drive, tone } = voices[preset.textContent]
      preset.setAttribute('aria-pressed', drive === settings.drive && tone === settings.tone)
    }
    input.amp?.update(settings)
  }

  for (const name of Object.keys(settings)) {
    const label = document.createElement('label')
    label.innerHTML = '<span class="knob"><i></i></span>' + name +
      '<input type="range" min="0" max="100" id="amp-' + name + '" aria-label="Amp ' + name + '"><output></output>'
    const slider = controls[name] = label.querySelector('input')
    slider.oninput = () => {
      settings[name] = slider.valueAsNumber
      update()
    }
    // The visible slider works with keys and touch. Dragging the dial
    // vertically or horizontally also fine-tunes from the current value.
    const knob = label.querySelector('.knob')
    knob.onpointerdown = event => {
      event.preventDefault()
      knob.setPointerCapture(event.pointerId)
      slider.focus()
      const start = settings[name]
      knob.onpointermove = move => {
        slider.value = start + (move.clientX - event.clientX + event.clientY - move.clientY) / 1.5
        slider.oninput()
      }
    }
    knob.onlostpointercapture = () => { knob.onpointermove = null }
    knob.onclick = e => e.preventDefault()
    $('ampDials').append(label)
  }
  for (const preset of presets) preset.onclick = () => {
    Object.assign(settings, voices[preset.textContent])
    update()
  }
  update()

  let failure = ''
  function refresh(error = '') {
    failure = error
    const on = !!input.amp
    const direct = input.channel === guitarChannel
    const active = input.state !== 'off'
    const live = input.state === 'live'
    document.body.classList.toggle('amplified', on)
    $('ampState').textContent = on ? 'On' : 'Off'
    $('ampLight').textContent = on ? 'Amp on' : 'Amp off'
    $('muteAmp').hidden = !on
    $('ampInput').textContent = (live ? 'Listening · ' : '') + 'Channel ' + (input.channel + 1)
    $('ampHelp').textContent = failure ||
      (!direct ? 'Choose channel 2 for direct guitar in Audio setup. The mic cannot use the amp.' :
       !active ? 'Choose your guitar interface in Audio setup. Channel 2 feeds both speakers.' :
       !live ? (input.linux ? 'Opening your USB interface…' : 'Waiting for permission…') :
       !input.ampReady ? 'Waiting for a live stereo signal. Check your interface and mute settings.' :
       on ? 'Close this panel to practice. Shift+G turns off the amp and keeps listening.' :
       'Only channel 2 will play through the selected output.')
    power.disabled = !input.ampReady && !on
    power.hidden = !direct || !live
    power.classList.toggle('stop', on)
    power.innerHTML = icon('power') + (on ? 'Turn amp off' : 'Turn amp on')
    $('ampListen').hidden = !active && !direct
    if (!active && direct) $('ampListen').innerHTML = $('device').value ? icon('amp') + 'Play with amp' : icon('jack') + 'Connect guitar'
  }
  power.onclick = () => {
    if (input.amp) return input.stopAmp()
    try { input.startAmp(settings) }
    catch { refresh('Couldn’t start the amp. Check your audio output and try again.') }
  }
  $('ampButton').onclick = () => {
    refresh(failure)
    dialog.showModal()
  }
  $('muteAmp').onclick = () => input.stopAmp()
  $('ampSetup').onclick = setup
  return { refresh, settings }
}
