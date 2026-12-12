import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Drill, defaults, parseChords, scales } from '../web/music.js'

const play = (drill, midi) => drill.accept({ midi, event: true })
test('only a new confident match advances, in any octave', () => {
  const d = new Drill({ ...defaults, goal: 2, intervals: [7] })
  assert.equal(d.target, 7)
  assert.equal(play(d, 66), false)
  assert.equal(d.accept({ midi: 67, event: false }), null)
  assert.equal(d.score, 0)
  assert.equal(play(d, 43), true)
  assert.equal(play(d, 67), true)
  assert.equal(play(d, 67), null)
  assert.equal(d.score, 2)
})
test('random notes and random roots change, fixed targets can repeat', () => {
  for (const mode of ['Note', 'Interval']) {
    const d = new Drill({ ...defaults, mode, root: -1, intervals: [4] })
    for (let i = 0; i < 8; i++) {
      const before = d.root
      assert.equal(play(d, d.target + 48), true)
      assert.notEqual(d.root, before)
    }
  }
})
test('degrees obey order and wrap', () => {
  for (const order of ['Forward', 'Reverse', 'Shuffle']) {
    const d = new Drill({ ...defaults, mode: 'Scale', order, root: 11 })
    const found = []
    for (let i = 0; i < 7; i++) {
      found.push(d.interval)
      assert.equal(play(d, 11 + d.interval), true)
    }
    if (order === 'Shuffle') found.sort((a,b) => a-b)
    if (order === 'Reverse') found.reverse()
    assert.deepEqual(found, scales.Major)
    assert.equal(d.step, 0)
  }
})
test('transposed custom chord tones advance after each chord', () => {
  const d = new Drill({ ...defaults, mode: 'Changes', progression: 'Bbmaj7 | G#m', transpose: 2 })
  for (const midi of [60, 64, 67, 71, 58, 61, 65]) assert.equal(play(d, midi), true)
  assert.equal(d.chordIndex, 0)
  for (const invalid of ['', 'B#no', 'N7', 'C/G', 'C'.repeat(100), 'C '.repeat(17)]) {
    assert.throws(() => parseChords(invalid))
  }
})

test('all 21 diatonic and minor modes follow the parent steps', async () => {
  const { families, degreeName } = await import('../web/music.js')
  for (const [name, steps] of [
    ['Major modes', [2,2,1,2,2,2,1]],
    ['Harmonic minor modes', [2,1,2,2,1,3,1]],
    ['Melodic minor modes', [2,1,2,2,2,2,1]]
  ]) {
    const group = Object.keys(families[name])
    assert.equal(group.length, 7)
    for (const key of group) {
      const expected = [0]
      for (const step of steps.slice(0,-1)) expected.push(expected.at(-1) + step)
      assert.deepEqual(scales[key], expected, key)
      steps.push(steps.shift())
    }
  }
  assert.equal(degreeName('Lydian',6), '♯4')
  assert.equal(degreeName('Locrian',6), '♭5')
})

test('all scales work up and down in every key', () => {
  assert.equal(Object.keys(scales).length, 29)
  for (const [scale, degrees] of Object.entries(scales)) {
    assert.equal(degrees[0], 0)
    assert.ok(degrees.every((n,i) => n < 12 && (!i || n > degrees[i-1])), scale)
    for (let root = 0; root < 12; root++) for (const order of ['Forward','Reverse']) {
      const d = new Drill({ ...defaults, scale, root, order, mode:'Scale', goal:20 })
      for (const n of order === 'Forward' ? degrees : [...degrees].reverse()) {
        assert.equal(play(d, root + n + 48), true)
      }
      assert.equal(d.step,0)
    }
  }
})
