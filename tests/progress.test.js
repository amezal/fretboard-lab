import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Drill, defaults } from '../web/music.js'
import { Progress, progressKey, recommend, report, skills, summarize } from '../web/progress.js'
import { Tracker, HOP } from '../web/tracker.js'

function memory() {
  const values = new Map()
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
}

function setup(config = {}, storage = memory()) {
  let now = 0
  const log = new Progress(storage, () => now)
  const drill = new Drill({ ...defaults, goal: 5, intervals: [7], ...config })
  log.start(drill)
  function play(right, elapsed = 1000) {
    now += elapsed
    log.answer(drill.accept({ event: true, midi: 48 + drill.target + (right ? 0 : 1) }), drill)
  }
  return { log, drill, play, storage, wait: ms => { now += ms } }
}
const [notes, fixed, mixed, scales, changes] = skills

test('continuous practice preserves targets and history across group boundaries', () => {
  for (const mode of ['Note','Interval','Scale','Changes']) {
    const { log, drill, play, storage } = setup({ mode, sessions:false })
    const unbroken = new Drill({ ...drill.config, goal:50 })
    log.input('live')
    let previousRoot
    for (let i=0; i<16; i++) {
      if (mode === 'Note') assert.notEqual(drill.root,previousRoot)
      else assert.deepEqual([drill.target,drill.step,drill.chordIndex],
        [unbroken.target,unbroken.step,unbroken.chordIndex])
      previousRoot = drill.root
      unbroken.accept({event:true,midi:48 + unbroken.target})
      play(true)
      if (drill.continueIfNeeded()) log.start(drill)
      assert.equal(drill.score, (i + 1) % 5)
    }
    const results = new Progress(storage).sessions
    assert.deepEqual(results.map(s => [s.done,s.trials.length]),[[true,5],[true,5],[true,5],[false,1]])
    drill.config.sessions = true
    for (let i=0; i<4; i++) play(true)
    assert.equal(drill.continueIfNeeded(),false)
    assert.equal(drill.complete,true)
    drill.config.sessions = false
    assert.equal(drill.continueIfNeeded(),true)
    assert.equal(drill.continueIfNeeded(),false)
  }
})

test('one prompt, one first attempt, one hint, and no inflated accuracy on retries', () => {
  const { log, play, storage, drill } = setup()
  log.input('live')
  play(false)
  play(false)
  assert.equal(report(new Progress(storage).sessions, fixed).attempts, 1)
  play(true)
  log.hint()
  log.hint()
  play(true)
  play(false)
  log.hint()
  play(true)
  // Hint then skip without an answer.
  log.hint()
  drill.next()
  log.next(drill)
  play(true, 1000)
  play(true, 1500)
  const saved = report(new Progress(storage).sessions, fixed)
  assert.equal(saved.attempts, 4)
  assert.equal(saved.hits, 2)
  assert.equal(saved.accuracy, 0.5)
  assert.equal(saved.hints, 3)
  assert.equal(saved.solved, 3)
  assert.equal(saved.typical, 1500)
  assert.equal(saved.history[0].done, true)
  assert.equal(saved.recent.length, 0)
})

test('manual/demo, mixed and hinted trials do not earn guitar credit', () => {
  const { log, play, storage } = setup()
  play(true)
  play(false)
  log.input('live')
  play(true)
  log.hint()
  play(true)
  play(false)
  log.input('manual')
  play(true)
  play(true)
  const rows = new Progress(storage).sessions
  const live = report(rows, fixed), manual = report(rows, fixed, 'manual')
  assert.equal(live.attempts, 1)
  assert.equal(live.hits, 0)
  assert.equal(live.typical, null)
  assert.equal(live.assisted, 2)
  assert.equal(manual.attempts, 3)
  assert.equal(manual.hits, 2)
  assert.equal(manual.solved, 2)
  assert.equal(manual.mastered, false)
  assert.equal(live.recent.length, 0)
  assert.deepEqual(Object.keys(rows[0].trials[0]).sort(), ['first','helpedFirst','hint','interval','mixed','ms','root','source'])
})

test('time excludes setup, dialogs and background pauses, includes retries and uses the median', () => {
  const { log, play, wait } = setup()
  wait(15000)
  log.input('live')
  wait(500)
  log.pause(true)
  wait(40000)
  log.pause(false)
  play(false, 500)
  play(true, 1000)
  play(true, 3000)
  assert.equal(report(log.sessions, fixed).typical, 2500)
  play(true, 200000)
  assert.equal(report(log.sessions, fixed).typical, 3000)
})

test('noise, clipping, low clarity and silence cannot become wrong notes', () => {
  const { log, drill, play } = setup()
  log.input('live')
  let clarity = 1
  const wasm = { memory: { buffer: new ArrayBuffer(8192) }, input: () => 0, estimate: () => 440, clarity: () => clarity }
  const tracker = new Tracker(wasm, 48000)
  for (const [amp, confidence] of [[0,1],[1,1],[.001,1],[.3,.875]]) {
    clarity = confidence
    for (let i = 0; i < 40; i++) {
      const frame = tracker.push(new Float32Array(HOP).fill(amp))
      log.answer(drill.accept(frame), drill)
    }
  }
  assert.equal(log.sessions.length, 0)
  play(true)
  assert.equal(report(log.sessions, fixed).accuracy, 1)
})

function round(skill, roots, { first = 5, intervals = [3,4,7], source = 'live', done = true, count = 5, hint = false } = {}) {
  return { skill: skill.id, at: 1000, done, trials: Array.from({ length: count }, (_, i) => ({
    source, root: roots[i % roots.length], interval: intervals[i % intervals.length],
    first: i < first, ms: 1900, hint, helpedFirst: hint
  })) }
}
test('only two recent completed, comparable rounds can meet the 80% goal', () => {
  const a = round(notes, [0,1,2,3,4])
  const b = round(notes, [5,6,7,8,9], { first: 4 })
  const sessions = [a, a]
  assert.equal(recommend(sessions).skill, notes, 'same five notes need more variety')
  sessions.push(b)
  assert.equal(recommend(sessions).skill, fixed)
  for (const rejected of [{ source: 'manual' }, { done: false }, { count: 4 }, { hint: true }]) {
    sessions.push(round(notes, [0], { ...rejected, first: 0 }))
    assert.equal(recommend(sessions).skill, fixed)
  }
  sessions.push(round(notes, [0,1,2,3,4], { first: 3 }))
  assert.equal(recommend(sessions).skill, notes, 'recent 60% round brings back practice')
})

test('recommendations advance through the path, preserve free access and require variety', () => {
  const all = []
  for (const skill of skills) {
    const next = recommend(all)
    assert.equal(next.skill, skill)
    assert.equal(next.settings.goal, 10)
    const { log } = setup(next.settings)
    assert.equal(log.session.skill, skill.id)
    all.push(round(skill, [0,2,4,5,7]))
    assert.equal(recommend(all).skill, skill)
    if (skill === fixed || skill === scales) assert.equal(recommend(all).settings.root, 9)
    all.push(round(skill, [9,11,2,3,4]))
  }
  assert.equal(recommend(all).review, true)
  for (const skill of [fixed, mixed]) {
    const oneDistance = [round(skill,[0,2,4,6,8],{intervals:[7]}),round(skill,[1],{intervals:[7]})]
    assert.equal(report(oneDistance,skill).mastered, false)
  }
  assert.equal(report([round(changes,[0]),round(changes,[7])],changes).mastered, false)
})

test('completed sessions survive a new instance and many manual rounds', () => {
  const storage = memory()
  for (let n = 0; n < 34; n++) {
    const { log, play } = setup({mode:'Note'}, storage)
    if (n < 2) log.input('live')
    for (let i=0;i<5;i++) play(true)
  }
  const copy = new Progress(storage)
  assert.equal(report(copy.sessions,notes).passes, 2)
  assert.equal(report(copy.sessions,notes,'manual').history.length, 30)
  assert.ok(storage.getItem(progressKey))
})

test('unavailable storage keeps working in memory and never fabricates metrics', () => {
  const { log, play } = setup({}, { getItem() { throw Error('storage off') } })
  assert.equal(log.saved, false)
  assert.equal(summarize([]).accuracy, null)
  play(false)
  assert.equal(report(log.sessions, fixed, 'manual').accuracy, 0)
})

test('stopping and restarting after a miss preserves active guitar time', () => {
  const { log, play, wait } = setup()
  log.input('live')
  play(false, 2000)
  wait(500)
  log.input('manual')
  wait(5000)
  log.pause(true)
  wait(10000)
  log.input('live')
  log.pause(false)
  play(true, 1500)
  assert.equal(report(log.sessions, fixed).typical, 4000)
})

test('mastery survives a browser storage round trip without losing misses or coverage', () => {
  const storage = memory()
  const keys = [0,7]
  for (const root of keys) {
    const { log, play, drill } = setup({root, intervals:[3,4,7]}, storage)
    log.input('live')
    for (const [i, interval] of [3,4,7,4,7].entries()) {
      // Force the next prompt to make the coverage check deterministic.
      drill.interval = interval
      log.next(drill)
      if (i === 4) play(false)
      play(true)
    }
  }
  const stats = report(new Progress(storage).sessions, fixed)
  assert.equal(stats.mastered, true)
  assert.deepEqual(stats.coverage.roots, keys)
  assert.equal(stats.hits, 8)
  assert.equal(stats.attempts, 10)
})

test('desktop copy keeps both histories, rejects damaged files and skips repeats', () => {
  const browser = setup({mode:'Note'})
  browser.log.input('live')
  browser.play(true)
  browser.log.hint()
  browser.play(true)
  const desktop = setup()
  desktop.play(false)
  const file = browser.log.exportHistory()
  assert.equal(desktop.log.importHistory(file),1)
  assert.equal(desktop.log.importHistory(file),0)
  const restored = new Progress(desktop.storage)
  assert.equal(report(restored.sessions,notes).hits,1)
  assert.equal(report(restored.sessions,notes).hints,1)
  assert.equal(report(restored.sessions,fixed,'manual').attempts,1)
  const before = restored.exportHistory()
  for (const bad of ['{}','broken',file.replace('"live"','"unknown"'),file.replace('"mixed":false','"mixed":3')]) {
    assert.throws(() => restored.importHistory(bad))
    assert.equal(restored.exportHistory(),before)
  }
  desktop.play(true)
  assert.equal(new Progress(desktop.storage).sessions.length,2)
})
