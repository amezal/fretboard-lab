export const notes = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
export const names = ['Root', 'Minor 2nd', 'Major 2nd', 'Minor 3rd', 'Major 3rd',
  'Perfect 4th', 'Tritone', 'Perfect 5th', 'Minor 6th', 'Major 6th', 'Minor 7th', 'Major 7th']
export const short = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7']
export const tunings = {
  'E standard': [64, 59, 55, 50, 45, 40],
  'Drop D': [64, 59, 55, 50, 45, 38],
  'All fourths': [65, 60, 55, 50, 45, 40],
  'Half step down': [63, 58, 54, 49, 44, 39]
}
// Keep the spelling as well as the sound. A Lydian raised fourth and a
// Locrian flat fifth are the same distance, but different scale degrees.
export const families = {
  'Major modes': {
    Major: '1 2 3 4 5 6 7',
    Dorian: '1 2 ♭3 4 5 6 ♭7',
    Phrygian: '1 ♭2 ♭3 4 5 ♭6 ♭7',
    Lydian: '1 2 3 ♯4 5 6 7',
    Mixolydian: '1 2 3 4 5 6 ♭7',
    'Natural minor': '1 2 ♭3 4 5 ♭6 ♭7',
    Locrian: '1 ♭2 ♭3 4 ♭5 ♭6 ♭7'
  },
  'Pentatonic & blues': {
    'Major pentatonic': '1 2 3 5 6',
    'Minor pentatonic': '1 ♭3 4 5 ♭7',
    'Major blues': '1 2 ♭3 3 5 6',
    'Minor blues': '1 ♭3 4 ♭5 5 ♭7'
  },
  'Harmonic minor modes': {
    'Harmonic minor': '1 2 ♭3 4 5 ♭6 7',
    'Locrian ♮6': '1 ♭2 ♭3 4 ♭5 6 ♭7',
    'Ionian ♯5': '1 2 3 4 ♯5 6 7',
    'Dorian ♯4': '1 2 ♭3 ♯4 5 6 ♭7',
    'Phrygian dominant': '1 ♭2 3 4 5 ♭6 ♭7',
    'Lydian ♯2': '1 ♯2 3 ♯4 5 6 7',
    Ultralocrian: '1 ♭2 ♭3 ♭4 ♭5 ♭6 ♭♭7'
  },
  'Melodic minor modes': {
    'Melodic minor': '1 2 ♭3 4 5 6 7',
    'Dorian ♭2': '1 ♭2 ♭3 4 5 6 ♭7',
    'Lydian augmented': '1 2 3 ♯4 ♯5 6 7',
    'Lydian dominant': '1 2 3 ♯4 5 6 ♭7',
    'Mixolydian ♭6': '1 2 3 4 5 ♭6 ♭7',
    'Locrian ♮2': '1 2 ♭3 4 ♭5 ♭6 ♭7',
    Altered: '1 ♭2 ♯2 3 ♭5 ♯5 ♭7'
  },
  Symmetric: {
    'Whole tone': '1 2 3 ♯4 ♯5 ♭7',
    'Diminished W–H': '1 2 ♭3 4 ♭5 ♭6 6 7',
    'Diminished H–W': '1 ♭2 ♯2 3 ♯4 5 6 ♭7',
    Chromatic: '1 ♭2 2 ♭3 3 4 ♯4 5 ♭6 6 ♭7 7'
  }
}
export const aliases = { Major: 'Ionian', 'Natural minor': 'Aeolian' }
const formulas = Object.assign({}, ...Object.values(families))
function distance(symbol) {
  const alteration = { '': 0, '♯': 1, '♭': -1, '♭♭': -2 }
  return [0, 2, 4, 5, 7, 9, 11][Number(symbol.at(-1)) - 1] + alteration[symbol.slice(0, -1)]
}
export const scales = Object.fromEntries(Object.entries(formulas).map(([name, formula]) =>
  [name, formula.split(' ').map(distance)]))
export function degreeName(scale, interval) {
  return formulas[scale].split(' ')[scales[scale].indexOf(interval)]
}
const chords = {
  '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10],
  m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9]
}
export const defaults = {
  mode: 'Interval', root: 0, intervals: [3, 4, 5, 7, 10], scale: 'Major',
  order: 'Forward', progression: 'Am7 D7 Gmaj7 Cmaj7', transpose: 0,
  tuning: 'E standard', goal: 10, sessions: false, board: true, showRoots: true
}
export function parseChords(text, transpose = 0) {
  const items = text.trim().replaceAll('♭', 'b').replaceAll('♯', '#').split(/[\s,|]+/)
  if (items.length > 16) throw Error('Use up to 16 chords.')
  return items.map(item => {
    const match = /^([A-Ga-g])([#b]?)(.*)$/.exec(item)
    if (!match || !Object.hasOwn(chords, match[3])) throw Error(`Check “${item}”. Try Am7 D7 Gmaj7.`)
    const [, letter, accidental, type] = match
    const alter = accidental === 'b' ? -1 : accidental === '#' ? 1 : 0
    const root = (notes.indexOf(letter.toUpperCase()) + alter + transpose + 12) % 12
    return { root, symbol: notes[root] + type, degrees: chords[type] }
  })
}
export function label(midi) {
  return notes[midi % 12] + (Math.floor(midi / 12) - 1)
}
const pick = (items, last) => {
  const pool = items.length > 1 ? items.filter(v => v !== last) : items
  return pool[Math.floor(Math.random() * pool.length)]
}
function sequence(values, order) {
  const copy = [...values]
  if (order === 'Reverse') copy.reverse()
  if (order === 'Shuffle') {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[copy[i], copy[j]] = [copy[j], copy[i]]
    }
  }
  return copy
}

export class Drill {
  constructor(config) {
    this.config = config
    this.score = this.step = this.chordIndex = 0
    this.chords = parseChords(config.progression, config.transpose)
    this.next(true)
  }

  get complete() { return this.score >= this.config.goal }
  get target() { return (this.root + this.interval) % 12 }

  // Progress counts fixed-size groups even when the player never pauses.
  // Continue the sequence from its last note, including shuffled degrees.
  continueIfNeeded() {
    if (this.config.sessions || !this.complete) return false
    this.score = 0
    this.next()
    return true
  }

  next(first = false) {
    const c = this.config
    const choose = () => pick([...notes.keys()], this.root)
    if (c.mode === 'Note') {
      this.root = choose()
      this.interval = 0
    } else if (c.mode === 'Interval') {
      this.root = c.root === -1 ? choose() : c.root
      this.interval = first && c.intervals.includes(7) ? 7 : pick(c.intervals, this.interval)
    } else {
      if (!first) this.step++
      if (first || this.step === this.degrees.length) {
        this.step = 0
        if (c.mode === 'Scale') {
          this.root = c.root === -1 ? choose() : c.root
          this.degrees = sequence(scales[c.scale], c.order)
        } else {
          if (!first) this.chordIndex = (this.chordIndex + 1) % this.chords.length
          const chord = this.chords[this.chordIndex]
          this.root = chord.root
          this.degrees = sequence(chord.degrees, c.order)
        }
      }
      this.interval = this.degrees[this.step]
    }
  }

  accept(frame) {
    if (!frame.event || this.complete) return null
    if (frame.midi % 12 !== this.target) return false
    this.score++
    if (!this.complete) this.next()
    return true
  }
}
