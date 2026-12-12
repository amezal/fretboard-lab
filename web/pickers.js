import { icon } from './icons.js'
import { aliases, families } from './music.js'

const scales = new Map()
for (const [group, entries] of Object.entries(families)) {
  for (const [name, formula] of Object.entries(entries)) scales.set(name, { group, formula })
}

// Preserve the existing form values and change events. One top-layer
// popover serves the toolbar and controls in modal dialogs.
export function setupPickers(onToggle) {
  const popup = document.createElement('div')
  popup.className = 'pickerMenu'
  popup.popover = 'manual'
  popup.innerHTML = '<input type="search" placeholder="Search scales and modes" aria-label="Search scales and modes" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="choicesList"><div id="choicesList" role="listbox"></div>'
  const [search, list] = popup.children
  document.body.append(popup)
  let current, items, active, keys = '', typedAt = 0
  const controls = []
  const focusNode = () => search.hidden ? current.button : search
  function close(focus = false) {
    if (!current) return
    const { button } = current
    focusNode().removeAttribute('aria-activedescendant')
    button.setAttribute('aria-expanded', 'false')
    current = null
    popup.hidePopover()
    onToggle()
    if (focus) button.focus({preventScroll:true})
  }

  function highlight(index) {
    active = index
    list.querySelector('.highlight')?.classList.remove('highlight')
    const item = items[index]
    if (!item) return focusNode().removeAttribute('aria-activedescendant')
    item.classList.add('highlight')
    focusNode().setAttribute('aria-activedescendant', item.id)
    item.scrollIntoView({block:'nearest'})
  }
  function choose(item) {
    if (!item) return
    const { select } = current
    const previous = select.value
    select.value = item.dataset.value
    close(true)
    if (previous !== select.value) select.dispatchEvent(new Event('change', {bubbles:true}))
  }
  function render() {
    const { select } = current
    const query = search.value.trim().toLowerCase()
    items = []
    list.replaceChildren()
    let lastGroup
    for (const option of select.options) {
      if (option.disabled) continue
      const name = option.value
      const scale = select.id === 'scale' && scales.get(name)
      const text = scale && aliases[name] ? name + ' · ' + aliases[name] : option.text
      if (query && !(text + ' ' + scale.group).toLowerCase().includes(query)) continue
      if (scale && scale.group !== lastGroup) {
        const heading = document.createElement('div')
        heading.className = 'family'
        heading.textContent = lastGroup = scale.group
        list.append(heading)
      }
      const item = document.createElement('div')
      item.dataset.value = name
      item.id = 'choice-' + items.length
      item.setAttribute('role','option')
      item.setAttribute('aria-selected', option.selected)
      item.textContent = text
      if (scale) {
        const formula = document.createElement('small')
        formula.textContent = scale.formula
        item.append(formula)
      }
      item.insertAdjacentHTML('beforeend', icon('check'))
      items.push(item)
      list.append(item)
    }
    if (!items.length) list.innerHTML = '<p>No matching scales</p>'
    list.scrollTop = 0
    highlight(query ? 0 : Math.max(0,items.findIndex(i => i.dataset.value === select.value)))
  }
  function open(control) {
    if (current === control) return close(true)
    close()
    current = control
    const { button, select } = control
    const isScale = select.id === 'scale'
    keys = search.value = ''
    search.hidden = !isScale
    button.setAttribute('aria-expanded','true')
    list.setAttribute('aria-label', control.name)
    const rect = button.getBoundingClientRect()
    const above = rect.top - 18
    const below = innerHeight - rect.bottom - 18
    const up = below < 320 && above > below
    popup.classList.toggle('scaleMenu', isScale)
    const width = document.documentElement.clientWidth
    popup.style.width = Math.min(width - 24, Math.max(rect.width, isScale ? 382 : 194)) + 'px'
    popup.style.maxHeight = Math.min(isScale ? 468 : 344, up ? above : below) + 'px'
    popup.style.top = up ? 'auto' : rect.bottom + 7 + 'px'
    popup.style.bottom = up ? innerHeight - rect.top + 7 + 'px' : 'auto'
    popup.style.left = Math.max(12, Math.min(rect.left, width - parseFloat(popup.style.width) - 12)) + 'px'
    const parent = button.closest('dialog') || document.body
    parent.append(popup)
    popup.showPopover()
    onToggle()
    render()
    focusNode().focus({preventScroll:true})
  }

  search.oninput = render
  list.onmousedown = event => event.preventDefault()
  list.onclick = event => choose(event.target.closest('[role=option]'))
  const outside = event => {
    if (current && !current.button.contains(event.target) && !popup.contains(event.target)) close()
  }
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside, true)
  window.addEventListener('resize', () => close())
  document.addEventListener('scroll', e => {
    if (current && !popup.contains(e.target)) close()
  },true)
  document.addEventListener('keydown', event => {
    if (!current || event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key.toLowerCase() === 'g' && event.shiftKey && search.hidden) return
    event.stopPropagation()
    const key = event.key
    if (key === 'Tab') return close(true)
    if (!search.hidden && !['ArrowDown','ArrowUp','Enter','Escape'].includes(key)) return
    event.preventDefault()
    if (key === 'Escape') return close(true)
    if (key === 'Enter' || key === ' ') return choose(items[active])
    if (!items.length) return
    if (key === 'ArrowDown') highlight((active + 1) % items.length)
    if (key === 'ArrowUp') highlight((active + items.length - 1) % items.length)
    if (key === 'Home') highlight(0)
    if (key === 'End') highlight(items.length - 1)
    if (key.length === 1) {
      const now = performance.now()
      keys = (now - typedAt < 700 ? keys : '') + key.toLowerCase()
      typedAt = now
      const match = items.findIndex(i => i.textContent.toLowerCase().startsWith(keys))
      if (match >= 0) highlight(match)
    }
  }, true)

  for (const select of document.querySelectorAll('select')) {
    const wrap = select.closest('.selectBox,.tuning')
    const name = select.getAttribute('aria-label') || select.labels[0].firstChild.textContent.trim()
    const button = document.createElement('button')
    button.type = 'button'
    button.id = wrap?.id || select.id + 'Picker'
    select.hidden = true
    if (wrap) {
      wrap.after(select)
      button.className = wrap.className
      button.append(...wrap.childNodes)
      wrap.replaceWith(button)
    } else {
      const label = document.querySelector('label[for="' + select.id + '"]')
      if (label) label.htmlFor = button.id
      button.className = 'pickerField'
      button.innerHTML = '<span></span>' + icon('down')
      select.before(button)
    }
    button.setAttribute('aria-haspopup','listbox')
    button.setAttribute('aria-expanded','false')
    button.setAttribute('role','combobox')
    button.setAttribute('aria-controls','choicesList')
    const control = { select, name, button }
    const sync = () => {
      const value = select.selectedOptions[0]?.text || 'Choose…'
      if (!wrap) button.firstChild.textContent = value
      button.setAttribute('aria-label', name + ', ' + value)
      button.disabled = select.disabled
      if (current === control) close()
    }
    controls.push(sync)
    select.addEventListener('change',sync)
    new MutationObserver(sync).observe(select, {childList:true,attributeFilter:['disabled']})
    button.onclick = () => open(control)
    button.onkeydown = e => {
      if (['ArrowDown','ArrowUp'].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        open(control)
      }
    }
  }
  return () => controls.forEach(sync => sync())
}
