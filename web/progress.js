import { notes } from './music.js'

export const progressKey = 'lab.progress.v1'
const common = [3, 4, 5, 7]
export const skills = [
  { id: 'notes', name: 'Find notes', roots: 6 },
  { id: 'fixed', name: 'One root', roots: 2, intervals: true },
  { id: 'mixed', name: 'Mixed roots', roots: 5, intervals: true },
  { id: 'scales', name: 'Scales', roots: 2 },
  { id: 'changes', name: 'Chord changes', roots: 3 }
]

export function skillFor(config) {
  if (config.mode === 'Interval') return config.root === -1 ? 'mixed' : 'fixed'
  return { Note: 'notes', Scale: 'scales', Changes: 'changes' }[config.mode]
}

function median(values) {
  if (!values.length) return null
  values.sort((a,b) => a - b)
  const mid = Math.floor(values.length / 2)
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}

// A late hint must never erase a first miss. A hint before the first
// answer removes that question from first-try accuracy entirely.
export function summarize(trials) {
  const attempts = trials.filter(t => typeof t.first === 'boolean' && !t.helpedFirst)
  const hits = attempts.filter(t => t.first)
  const times = attempts.filter(t => !t.hint && !t.mixed && Number.isFinite(t.ms)).map(t => t.ms)
  return {
    attempts: attempts.length, hits: hits.length, solved: times.length,
    accuracy: attempts.length ? hits.length / attempts.length : null,
    typical: median(times),
    hints: trials.filter(t => t.hint).length,
    assisted: trials.filter(t => t.hint || t.mixed).length,
    roots: [...new Set(hits.map(t => t.root))],
    intervals: [...new Set(hits.map(t => t.interval).filter(i => common.includes(i)))]
  }
}

export function report(sessions, skill, source = 'live') {
  const history = []
  for (const s of sessions) {
    if (s.skill !== skill.id) continue
    const trials = s.trials.filter(t => t.source === source)
    if (!trials.length) continue
    const stats = summarize(trials)
    history.push({ at: s.at, done: s.done, trials, ...stats })
  }
  const recent = history.filter(h => h.done && h.solved >= 5).slice(-2)
  const coverage = summarize(recent.flatMap(h => h.trials))
  const passes = recent.filter(h => h.accuracy >= .8).length
  const enoughRoots = coverage.roots.length >= skill.roots
  const enoughIntervals = !skill.intervals || coverage.intervals.length >= 3
  return {
    skill, history, recent, coverage, passes,
    mastered: source === 'live' && passes === 2 && enoughRoots && enoughIntervals,
    ...summarize(history.flatMap(h => h.trials))
  }
}

export function recommend(sessions) {
  const path = skills.map(skill => report(sessions, skill))
  const review = path.every(s => s.mastered)
  const step = path.find(s => !s.mastered) ||
    path.reduce((a,b) => a.recent.at(-1).at <= b.recent.at(-1).at ? a : b)
  const { skill, recent, coverage } = step
  // Walk through simple guitar keys first. A second session on one root
  // should introduce a new key even when the first was perfect.
  const played = recent.at(-1)?.roots || []
  const root = [0,7,2,9,4,5,10,3,8,1,6,11].find(r => !played.includes(r)) ?? 0
  const drills = {
    notes: ['Find random notes', { mode: 'Note' }],
    fixed: ['3rds, 4ths and 5ths from ' + notes[root], { mode: 'Interval', root, intervals: common }],
    mixed: ['3rds, 4ths and 5ths from mixed roots', { mode: 'Interval', root: -1, intervals: common }],
    scales: [notes[root] + ' major pentatonic', { mode: 'Scale', root, scale: 'Major pentatonic', order: 'Forward' }],
    changes: ['Chord tones over Dm7 · G7 · Cmaj7', { mode: 'Changes', progression: 'Dm7 G7 Cmaj7', transpose: 0, order: 'Forward' }]
  }
  const [title, settings] = drills[skill.id]
  let reason = 'Play two rounds on guitar. Aim for 4 in 5 on your first try.'
  if (!recent.length && step.hints) reason = 'Try this skill without hints. Aim for five unaided answers on guitar.'
  if (review) reason = 'All five skills meet the goal. Revisit the one you practiced longest ago.'
  else if (recent.length && recent.at(-1).accuracy < .8) {
    reason = 'Your last round was below 80%. Slow down and aim for clean first tries.'
  } else if (recent.length === 1) {
    reason = 'One strong round. Repeat the skill to check it sticks.'
  } else if (recent.length === 2 && step.passes < 2) {
    reason = 'Your last round reached 80%. Repeat that once more.'
  } else if (recent.length === 2 && coverage.roots.length < skill.roots) {
    reason = 'Reach ' + skill.roots + ' different ' + (skill.id === 'notes' ? 'notes' : 'roots') + ' across two rounds.'
  } else if (recent.length === 2) {
    reason = 'Hit three kinds of common intervals on your first try.'
  }
  return { skill, title, reason, settings: { ...settings, goal: 10 }, review }
}

const validTrial = t => t && ['live','manual'].includes(t.source) &&
  Number.isInteger(t.root) && t.root >= 0 && t.root < 12 &&
  Number.isInteger(t.interval) && t.interval >= 0 && t.interval < 12 &&
  [true,false,null].includes(t.first) && (t.ms === null || (Number.isFinite(t.ms) && t.ms >= 0))

const validSession = s => s && Number.isFinite(s.at) && typeof s.done === 'boolean'
  && skills.some(k => k.id === s.skill) && Array.isArray(s.trials) && s.trials.every(validTrial)

function read(storage) {
  const saved = JSON.parse(storage.getItem(progressKey) || '[]')
  if (!Array.isArray(saved)) throw Error('Unreadable progress')
  return saved.filter(validSession)
}

// Keep each input's recent history independently. A run of demo or short
// sessions cannot evict the two qualifying guitar rounds.
function trim(sessions) {
  const keep = new Set()
  for (const skill of skills) {
    const group = sessions.filter(s => s.skill === skill.id)
    for (const source of ['live','manual']) {
      const matching = group.filter(s => s.trials.some(t => t.source === source))
      for (const s of matching.slice(-30)) keep.add(s)
    }
    const eligible = group.filter(s => s.done && summarize(s.trials.filter(t => t.source === 'live')).solved >= 5)
    for (const s of eligible.slice(-2)) keep.add(s)
  }
  return sessions.filter(s => keep.has(s))
}

export class Progress {
  constructor(storage, now = () => performance.now()) {
    this.now = now
    this.source = 'manual'
    this.sessions = []
    try {
      this.storage = storage ?? globalThis.localStorage
      this.sessions = read(this.storage)
      this.saved = true
    } catch { this.saved = false }
  }

  exportHistory() {
    return JSON.stringify({ format: progressKey, sessions: this.saved ? read(this.storage) : this.sessions })
  }

  importHistory(text) {
    if (!this.saved) throw Error('Storage unavailable')
    const data = JSON.parse(text)
    if (data?.format !== progressKey || !Array.isArray(data.sessions) ||
        !data.sessions.every(s => validSession(s) && typeof s.id === 'string' && s.id &&
          s.trials.every(t => ['hint','mixed','helpedFirst'].every(key => typeof t[key] === 'boolean'))))
      throw Error('Invalid practice history')
    const existing = read(this.storage)
    const ids = new Set(existing.map(s => s.id))
    const merged = new Map(data.sessions.map(s => [s.id,s]))
    for (const session of existing) merged.set(session.id,session)
    const sessions = trim([...merged.values()].sort((a,b) => a.at - b.at))
    this.storage.setItem(progressKey,JSON.stringify(sessions))
    this.sessions = sessions
    return sessions.filter(s => !ids.has(s.id)).length
  }

  start(drill) {
    this.session = { id: crypto.randomUUID(), at: Date.now(), skill: skillFor(drill.config), done: false, trials: [] }
    this.next(drill)
  }

  next(drill) {
    this.trial = { root: drill.root, interval: drill.interval, source: this.source,
      first: null, ms: null, hint: false, helpedFirst: false, mixed: false }
    this.elapsed = 0
    this.since = this.paused ? null : this.now()
  }

  pause(paused) {
    if (this.paused === paused) return
    if (this.since != null && (!this.trial || this.trial.first === null || this.source === this.trial.source)) {
      this.elapsed += this.now() - this.since
    }
    this.paused = paused
    this.since = paused ? null : this.now()
  }

  input(source) {
    if (source === this.source) return
    // Changing devices before the first guess starts a new clock. After
    // a miss, retain active time on that input across a stop/reconnect.
    if (!this.trial || this.trial.first === null) this.elapsed = 0
    else if (this.since != null && this.trial.source === this.source) this.elapsed += this.now() - this.since
    this.source = source
    this.since = this.paused ? null : this.now()
  }

  hint() {
    if (this.trial.hint || this.session.done) return
    this.trial.hint = true
    if (this.trial.first === null) {
      this.trial.helpedFirst = true
      this.trial.source = this.source
    }
    this.save()
  }

  // Called only for the detector's stable new-note events. Each prompt
  // occupies one row, even when the player corrects several wrong notes.
  answer(correct, drill) {
    if (typeof correct !== 'boolean' || this.session.done || this.paused) return
    const t = this.trial
    if (t.first === null) {
      t.source = this.source
      t.first = correct
    } else if (this.source !== t.source) {
      t.mixed = true
    } else if (!correct) return
    if (correct) {
      t.ms = Math.round(this.elapsed + this.now() - this.since)
      this.session.done = drill.complete
    }
    this.save()
    if (correct && !drill.complete) this.next(drill)
  }

  save() {
    const s = this.session
    if (s.trials.at(-1) !== this.trial) s.trials.push(this.trial)
    s.at = Date.now()
    const merge = sessions => trim([...sessions.filter(old => old.id !== s.id), s])
    try {
      this.sessions = merge(this.saved ? read(this.storage) : this.sessions)
      if (this.saved) this.storage.setItem(progressKey, JSON.stringify(this.sessions))
    } catch {
      this.saved = false
      this.sessions = merge(this.sessions)
    }
  }
}
