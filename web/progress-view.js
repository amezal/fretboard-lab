import { notes } from './music.js'
import { skills, report, recommend, summarize } from './progress.js'

const $ = id => document.getElementById(id)
const percent = fraction => fraction === null ? '—' : Math.floor(fraction * 100 + 1e-8) + '%'
const time = ms => ms === null ? '—' : (ms / 1000).toFixed(1) + ' s'
const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

export function progressView(log, launch) {
  let source = 'live', selected, drill, sessions
  function detail(row) {
    const { skill, history, coverage, roots } = row
    const unit = skill.id === 'notes' ? 'notes' : 'roots'
    $('skillName').textContent = skill.name
    $('skillCounts').textContent = row.hits + ' of ' + row.attempts + ' first tries · ' +
      row.solved + ' timed · ' + row.assisted + ' assisted'
    const chart = $('trend')
    chart.replaceChildren()
    for (const session of history.slice(-5)) {
      const col = document.createElement('div')
      const label = session.done ? date.format(session.at) : 'Partial'
      col.title = date.format(session.at) + ' · ' + session.hits + '/' + session.attempts +
        ' first tries · ' + time(session.typical) + ' · ' + session.hints + ' hints'
      col.innerHTML = `<b>${percent(session.accuracy)}</b><div><i style="height:${(session.accuracy ?? 0)*100}%"></i></div><small>${label}</small>`
      chart.append(col)
    }
    if (!history.length) chart.textContent = 'Your first session will appear here.'
    $('rootLabel').textContent = 'First-try ' + unit
    $('coverage').innerHTML = notes.map((note, i) => `<span class="${roots.includes(i) ? 'hit' : ''}" aria-label="${note} ${roots.includes(i) ? 'hit' : 'unseen'}">${note}</span>`).join('')
    $('coverageGoal').textContent = source === 'manual' ? 'Manual practice stays separate from guitar mastery.' :
      'Last two qualifying rounds · ' + coverage.roots.length + ' ' + unit + ' (goal ' + skill.roots + ')' +
      (skill.intervals ? ' · ' + coverage.intervals.length + ' common intervals (goal 3)' : '')
  }

  function render() {
    for (const button of $('sources').children) button.setAttribute('aria-pressed', button.value === source)
    $('storageWarning').hidden = log.saved
    $('progressRows').replaceChildren()
    for (const skill of skills) {
      const row = report(log.sessions, skill, source)
      const button = document.createElement('button')
      button.value = skill.id
      button.className = 'skillRow'
      button.setAttribute('aria-pressed', selected === skill.id)
      const goal = source === 'manual' ? '—' : row.mastered ? 'Mastered' :
        row.passes < 2 ? row.passes + ' / 2' :
          row.coverage.roots.length < skill.roots ? 'Vary roots' : 'Vary steps'
      button.innerHTML = `<b>${skill.name}</b><span>${percent(row.accuracy)}</span>
        <span>${time(row.typical)}</span><span>${row.hints}</span><span>${row.roots.length}/12</span>
        <span class="${row.mastered ? 'mastered' : ''}">${goal}</span>`
      button.onclick = () => {
        selected = skill.id
        for (const el of $('progressRows').children) el.setAttribute('aria-pressed', el === button)
        detail(row)
      }
      $('progressRows').append(button)
      if (selected === skill.id) detail(row)
    }
  }

  function open() {
    drill = recommend(log.sessions)
    const last = log.sessions.at(-1)
    source = last?.trials.at(-1)?.source || 'live'
    selected = last?.skill ?? drill.skill.id
    $('nextTitle').textContent = drill.title
    $('nextWhy').textContent = drill.reason
    $('nextCaption').textContent = (drill.review ? 'Review' : 'Next drill') + (sessions ? ' · 10 notes' : ' · Continuous')
    render()
    $('progressDialog').showModal()
  }

  for (const button of $('sources').children) button.onclick = () => {
    source = button.value
    render()
  }
  $('startDrill').onclick = () => {
    $('progressDialog').close()
    launch(drill.settings)
  }
  $('progressButton').onclick = $('nextLink').onclick = $('review').onclick = open
  return {
    open,
    draw(complete, guided, sessionsEnabled) {
      sessions = sessionsEnabled
      $('nextLink').textContent = guided && !complete ? 'View progress' : 'Next drill · ' + recommend(log.sessions).title
      $('review').hidden = !complete
      $('returnFree').hidden = !guided
      $('sessionSummary').hidden = !complete
      if (complete) {
        const lines = []
        for (const [key, name] of [['live', 'Guitar'], ['manual', 'Manual']]) {
          const items = log.session.trials.filter(t => t.source === key)
          if (!items.length) continue
          const s = summarize(items)
          lines.push(name + ' · ' + (s.attempts ? s.hits + '/' + s.attempts + ' first tries' : 'No unaided tries') +
            (s.typical === null ? '' : ' · ' + time(s.typical) + ' typical') + ' · ' + s.hints + ' hints')
        }
        $('sessionSummary').textContent = lines.join('   /   ')
      }
      $('progressButton').classList.toggle('unsaved', !log.saved)
    }
  }
}
