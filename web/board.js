import { notes, tunings } from './music.js'

// Distance from the nut as a share of the first octave.
const edge = fret => 200 * (1 - 2 ** (-fret / 12))
const middle = fret => (edge(fret - 1) + edge(fret)) / 2

// A small, repeatable wood grain for the diagram. Draw it just once.
function grain(canvas) {
  const width = canvas.width = 1480, height = canvas.height = 340
  const ctx = canvas.getContext('2d')
  let seed = 1242
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const texture = ctx.createImageData(width, height)
  const streaks = Array.from({ length: height * 4 + 100 }, () => random() * 16)
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const at = (y * width + x) * 4
      const line = y + 8 + 2 * Math.sin(x / 191 + y / 40) + 1.1 * Math.cos(x / 97 - y / 28)
      const v = streaks[Math.floor(4 * line)] + streaks[Math.floor(line / 4)] * 0.5
        + 5 * random() + Math.sin(x / 100 + y / 11) * 2
      texture.data.set([37 + v, 25 + v * 0.82, 20 + v * 0.67, 255], at)
    }
  }
  ctx.putImageData(texture, 0, 0)
}

export class Board {
  constructor(play) {
    const wood = document.querySelector('#wood')
    grain(wood.querySelector('canvas'))
    const numbers = document.querySelector('#frets')
    for (let f = 1; f <= 12; f++) {
      wood.insertAdjacentHTML('beforeend', `<i class="wire" style="left:${edge(f)}%"></i>`)
      numbers.insertAdjacentHTML('beforeend', `<span style="left:${middle(f)}%">${f}</span>`)
      if ([3, 5, 7, 9, 12].includes(f)) {
        for (const y of f === 12 ? [33.333, 66.667] : [50]) {
          wood.insertAdjacentHTML('beforeend', `<i class="inlay" style="left:${middle(f)}%;top:${y}%"></i>`)
        }
      }
    }
    this.buttons = []
    this.index = 0
    for (let row = 0; row < 6; row++) {
      const line = document.createElement('div')
      line.className = 'string'
      line.style.setProperty('--gauge', [1, 1.4, 2, 2.6, 3.4, 4][row] + 'px')
      document.querySelector('#strings').append(line)
      for (let fret = 0; fret <= 12; fret++) {
        const button = document.createElement('button')
        const index = this.buttons.length
        button.className = fret ? 'position' : 'position open'
        if (fret) {
          button.style.left = edge(fret - 1) + '%'
          button.style.width = edge(fret) - edge(fret - 1) + '%'
        }
        button.tabIndex = index === 0 ? 0 : -1
        button.setAttribute('aria-label', `String ${row + 1}, ${fret ? 'fret ' + fret : 'open'}`)
        button.innerHTML = '<span></span>'
        button.onfocus = () => {
          this.buttons[this.index].tabIndex = -1
          this.index = index
          button.tabIndex = 0
        }
        button.onclick = () => play(button.midi, button)
        this.buttons.push(button)
        line.append(button)
      }
    }
  }

  move(key) {
    const delta = { ArrowUp: -13, ArrowDown: 13, ArrowLeft: -1, ArrowRight: 1 }[key]
    const next = this.index + delta
    if (Math.abs(delta) > 1 || Math.floor(this.index / 13) === Math.floor(next / 13)) {
      this.buttons[next]?.focus()
    }
  }

  render(drill, hint) {
    const c = drill.config
    const roots = c.showRoots && c.mode !== 'Note' && drill.interval !== 0 && !drill.complete
    document.querySelector('#rootKey').hidden = !roots || !c.board
    document.querySelector('#targetKey').hidden = !c.board || drill.complete
    document.querySelector('#targetKey').classList.toggle('revealed', hint)
    for (const [index, button] of this.buttons.entries()) {
      const fret = index % 13
      const midi = tunings[c.tuning][Math.floor(index / 13)] + fret
      button.midi = midi
      const root = roots && midi % 12 === drill.root
      const target = hint && midi % 12 === drill.target
      button.classList.toggle('root', root)
      button.classList.toggle('target', target)
      button.firstChild.textContent = !fret || root || target ? notes[midi % 12] : ''
    }
  }
}
