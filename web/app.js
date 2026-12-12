import { Board } from './board.js'
import { defaults, degreeName, Drill, names, notes, parseChords, scales, short, tunings } from './music.js'
import { setupPickers } from './pickers.js'
import { tuner } from './tuner.js'
import { metronome } from './metronome.js'
import { inputPanel } from './input-panel.js'
import { icon } from './icons.js'
import { Progress } from './progress.js'
import { progressView } from './progress-view.js'

const $ = id => document.getElementById(id)
const modes = [...document.querySelectorAll('[data-mode]')]
const options = (id, entries) => $(id).replaceChildren(...entries.map(([key, name]) => new Option(name, key)))
options('root', [[-1, 'Random'], ...notes.entries()])
options('scale', Object.keys(scales).map(k => [k,k]))
options('order', ['Forward', 'Reverse', 'Shuffle'].map(k => [k,k]))
options('tuning', Object.keys(tunings).map(k => [k,k]))
options('goal', [5, 10, 20, 30, 50].map(k => [k, k + ' notes']))
options('transpose', Array.from({length: 23}, (_, i) => [i - 11, (i > 11 ? '+' : '') + (i - 11) + ' semitones']))

const config = { ...defaults }
try {
  const saved = JSON.parse(localStorage.getItem('lab.v1'))
  const validSelect = key => [...$(key).options].some(o => o.value === String(saved[key]))
  if (saved && modes.some(el => el.dataset.mode === saved.mode)
      && ['goal','tuning','order','scale','root','transpose'].every(validSelect)
      && Array.isArray(saved.intervals) && saved.intervals.length
      && saved.intervals.every(n => Number.isInteger(n) && n > 0 && n < 12)) {
    parseChords(saved.progression, saved.transpose)
    for (const key of Object.keys(defaults)) {
      if (typeof saved[key] === typeof defaults[key]) config[key] = saved[key]
    }
  }
} catch { /* Storage is optional. */ }

let hint = false, drill, freeConfig
const progress = new Progress()
const insights = progressView(progress, settings => {
  freeConfig ??= { ...config }
  Object.assign(config, freeConfig, settings)
  restart()
})
function restoreFree() {
  if (freeConfig) Object.assign(config, freeConfig)
  freeConfig = null
}
$('returnFree').onclick = () => {
  restoreFree()
  restart()
}
let inputPaused = false
function syncPause() {
  progress.pause(inputPaused || document.hidden || !!document.querySelector('dialog[open], .pickerMenu:popover-open'))
}
document.addEventListener('visibilitychange', syncPause)
const dialogs = new MutationObserver(syncPause)
for (const el of document.querySelectorAll('dialog')) dialogs.observe(el, { attributeFilter: ['open'] })
syncPause()
const board = new Board((midi, button) => {
  if (drill.complete) return
  button.classList.add('pluck')
  setTimeout(() => button.classList.remove('pluck'), 240)
  input.play(midi)
})
const tuningTool = tuner(() => config.tuning)
const clickTrack = metronome(icon)
const input = inputPanel(frame => {
  if (progress.paused || drill.complete) return null
  const correct = drill.accept(frame)
  progress.answer(correct, drill)
  if (correct) {
    if (drill.continueIfNeeded()) progress.start(drill)
    hint = false
    draw()
  }
  return correct
}, source => {
  inputPaused = source === 'pending'
  if (!inputPaused) progress.input(source)
  syncPause()
}, tuningTool)
$('tunerButton').onclick = () => tuningTool.open(input)
const syncPickers = setupPickers(syncPause)
function save() {
  try { localStorage.setItem('lab.v1', JSON.stringify(freeConfig ?? config)) } catch { /* Private windows can still play. */ }
}
function restart() {
  hint = false
  drill = new Drill(config)
  progress.start(drill)
  save()
  draw()
  input.newPrompt()
}

function prompt() {
  const heading = document.querySelector('h1')
  const sequence = $('sequence')
  sequence.replaceChildren()
  const emphasis = text => {
    const el = document.createElement('em')
    el.textContent = text
    return el
  }
  if (drill.complete) {
    heading.replaceChildren('Session ', emphasis('complete'))
  } else if (config.mode === 'Note') {
    heading.replaceChildren('Find ', emphasis(notes[drill.root]))
  } else {
    const link = document.createElement('span')
    link.textContent = config.mode === 'Changes' || drill.interval === 0 ? ' of ' : ' from '
    const pitch = config.mode === 'Changes' ? drill.chords[drill.chordIndex].symbol : notes[drill.root]
    heading.replaceChildren(names[drill.interval], link, emphasis(pitch))
    if (drill.degrees) {
      const next = config.mode === 'Changes' ? drill.chords[(drill.chordIndex+1) % drill.chords.length].symbol : null
      const context = document.createElement('b')
      context.textContent = next ? 'Next chord ' + next : notes[drill.root] + ' ' + config.scale
      sequence.append(context)
      drill.degrees.forEach((d,i) => {
        const el = document.createElement('span')
        el.textContent = config.mode === 'Scale' ? degreeName(config.scale, d) : short[d]
        el.classList.toggle('current', i === drill.step)
        sequence.append(el)
      })
    }
  }
  if (hint) {
    const answer = document.createElement('strong')
    if (drill.interval) {
      answer.textContent = ' → ' + notes[drill.target]
    } else {
      const fret = (drill.target + 12 - tunings[config.tuning][5] % 12) % 12
      answer.textContent = ' · String 6, ' + (fret === 0 ? 'open' : 'fret ' + fret)
      answer.className = 'location'
    }
    heading.append(answer)
  }
}

function draw() {
  for (const node of modes) node.setAttribute('aria-pressed', node.dataset.mode === config.mode)
  for (const key of ['root', 'order', 'scale', 'tuning', 'goal']) {
    $(key).value = config[key]
    if ($(key + 'Text')) $(key + 'Text').textContent = $(key).selectedOptions[0].text
  }
  syncPickers()
  $('rootBox').hidden = !['Scale','Interval'].includes(config.mode)
  $('intervals').hidden = config.mode !== 'Interval'
  $('noteInfo').hidden = config.mode !== 'Note'
  $('intervalText').textContent = config.intervals.length + ' selected'
  $('scaleBox').hidden = config.mode !== 'Scale'
  $('orderBox').hidden = !['Changes','Scale'].includes(config.mode)
  $('chords').hidden = config.mode !== 'Changes'
  for (const button of document.querySelectorAll('.sessionSwitch')) {
    button.setAttribute('aria-checked', config.sessions)
    button.title = config.sessions ? 'Turn off sessions to play continuously' : 'Turn on sessions to pause at a note goal'
  }
  $('session').hidden = $('goalRow').hidden = !config.sessions
  $('sessionHelp').textContent = config.sessions
    ? 'Pause for a summary when you reach your note goal.'
    : 'Play without breaks. Progress is tracked in groups of ' + config.goal + ' correct answers.'
  $('score').textContent = drill.score + ' / ' + config.goal
  const blocks = Math.min(config.goal, 10)
  $('segments').innerHTML = Array.from({length: blocks}, (_, i) =>
    `<i style="--progress:${Math.min(100, Math.max(0,(drill.score / config.goal * blocks - i) * 100))}%"></i>`
  ).join('')
  $('skip').hidden = $('hint').hidden = drill.complete
  const fixed = config.mode === 'Interval' && config.root !== -1 && config.intervals.length === 1
  $('skip').disabled = fixed
  $('skip').title = fixed ? 'Choose more intervals or a random root to skip.' : 'Skip this target'
  $('again').hidden = !drill.complete
  $('hint').setAttribute('aria-pressed', hint)
  $('hint').querySelector('span').textContent = hint ? 'Hide hint' : 'Hint'
  $('board').checked = config.board
  $('showRoots').checked = config.showRoots
  $('scroll').hidden = !config.board
  $('toggleBoard').innerHTML = icon(config.board ? 'eye' : 'hidden')
  $('toggleBoard').title = (config.board ? 'Hide' : 'Show') + ' fretboard (F)'
  $('toggleBoard').setAttribute('aria-label', $('toggleBoard').title)
  prompt()
  board.render(drill, hint)
  insights.draw(drill.complete, !!freeConfig, config.sessions)
}

function setMode(mode) {
  if (mode === config.mode && !freeConfig) return
  restoreFree()
  config.mode = mode
  restart()
}
for (const node of modes) node.onclick = () => setMode(node.dataset.mode)
for (const key of ['root', 'order', 'scale', 'tuning', 'goal']) {
  $(key).onchange = () => {
    config[key] = ['root', 'goal'].includes(key) ? Number($(key).value) : $(key).value
    if (!$(key).matches(':focus-visible')) $(key).blur()
    restart()
  }
}
for (const key of ['board', 'showRoots']) {
  $(key).onchange = () => {
    config[key] = $(key).checked
    save()
    draw()
  }
}
$('toggleBoard').onclick = () => $('board').click()
$('sessions').onclick = $('settingsSessions').onclick = () => {
  config.sessions = !config.sessions
  if (freeConfig) freeConfig.sessions = config.sessions
  const resume = drill.continueIfNeeded()
  if (resume) progress.start(drill)
  save()
  draw()
  if (resume) input.newPrompt()
}
$('reset').onclick = $('again').onclick = restart
$('hint').onclick = () => {
  hint = !hint
  if (hint) progress.hint()
  draw()
}
$('skip').onclick = () => {
  input.newPrompt()
  hint = false
  drill.next()
  progress.next(drill)
  draw()
}
$('keys').onclick = () => $('keyDialog').showModal()
$('settings').onclick = $('session').onclick = () => $('optionsDialog').showModal()
function transferStatus(message) {
  $('transferStatus').hidden = false
  $('transferStatus').textContent = message
}
if (document.documentElement.hasAttribute('data-desktop')) {
  $('transfer').querySelector('span').textContent = 'Import browser progress'
  $('transfer').onclick = () => $('historyFile').click()
  $('historyFile').onchange = async () => {
    const file = $('historyFile').files[0]
    if (!file) return
    $('historyFile').value = ''
    if (file.size > 5 * 1024 * 1024) return transferStatus('Choose a progress file under 5 MB.')
    try {
      const added = progress.importHistory(await file.text())
      transferStatus(added ? 'Added ' + added + (added === 1 ? ' session.' : ' sessions.') : 'No new sessions to add.')
      draw()
    } catch { transferStatus('Could not import. Choose a Fretboard Lab progress file and check local storage.') }
  }
} else {
  $('transfer').onclick = () => {
    const link = document.createElement('a')
    link.download = 'fretboard-lab-progress.json'
    link.href = URL.createObjectURL(new Blob([progress.exportHistory()], { type:'application/json' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    transferStatus('In the desktop app, open Settings and choose Import browser progress.')
  }
}
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close()
$('checks').innerHTML = names.slice(1).map((name,i) =>
  `<label><input type="checkbox" value="${i+1}">${name}</label>`).join('')
const checks = [...$('checks').querySelectorAll('input')]
const selected = () => checks.filter(el => el.checked).map(el => Number(el.value))
function checkState() {
  $('intervalForm').querySelector('[type=submit]').disabled = !selected().length
  $('all').textContent = selected().length === checks.length ? 'Clear all' : 'Select all'
}
$('intervals').onclick = () => {
  for (const el of checks) el.checked = config.intervals.includes(Number(el.value))
  checkState()
  $('intervalDialog').showModal()
}
$('checks').onchange = checkState
$('all').onclick = () => {
  const all = selected().length !== checks.length
  for (const el of checks) el.checked = all
  checkState()
}
$('intervalForm').onsubmit = event => {
  event.preventDefault()
  if (!selected().length) return
  config.intervals = selected()
  $('intervalDialog').close()
  restart()
}
$('chords').onclick = () => {
  $('progression').value = config.progression
  $('transpose').value = config.transpose
  syncPickers()
  $('invalid').hidden = true
  $('chordDialog').showModal()
}
$('chordForm').onsubmit = event => {
  event.preventDefault()
  const progression = $('progression').value
  const transpose = Number($('transpose').value)
  try {
    parseChords(progression, transpose)
    Object.assign(config, { progression, transpose })
    $('chordDialog').close()
    restart()
  } catch (err) {
    $('invalid').hidden = false
    $('invalid').textContent = err.message
  }
}
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  if (event.shiftKey && event.key.toLowerCase() === 'g' && !$('muteAmp').hidden &&
      !event.target.matches('input[type=text],input:not([type]),textarea')) {
    $('muteAmp').click()
    return
  }
  if (document.querySelector('dialog[open]')) return
  if (event.key === 'Escape') {
    clickTrack.stop()
    input.stop()
    return
  }
  if (event.target.matches('input,select,textarea')) return
  if (event.key.startsWith('Arrow') && config.board) {
    event.preventDefault()
    return board.move(event.key)
  }
  if (event.repeat) return
  const key = event.key.toLowerCase()
  if (/^[1-4]$/.test(key)) setMode(modes[Number(key) - 1].dataset.mode)
  if (key === 't') tuningTool.open(input)
  if (key === 'g' && !event.shiftKey) $('ampButton').click()
  if (key === 'm') event.shiftKey ? clickTrack.toggle() : clickTrack.open()
  if (key === 'a') input.setup()
  if (key === 'p') insights.open()
  if (key === '?') $('keys').click()
  if (key === 'f') $('toggleBoard').click()
  if (!drill.complete && key === 's') $('skip').click()
  if (!drill.complete && key === 'h') $('hint').click()
})
restart()
