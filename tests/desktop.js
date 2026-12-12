// Runs only against the generated input inside the isolated GTK test profile.
window.desktopResult = 'running'
;(async () => {
  const $ = id => document.getElementById(id)
  const click = id => $(id).click()
  const check = (ok, message) => { if (!ok) throw Error(message) }
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
  async function until(ok, message) {
    for (let i=0; i<280 && !ok(); i++) await wait(30)
    check(ok(),message + ' · ' + [$('message'),$('score'),$('pitch'),document.querySelector('h1')].map(el => el.textContent).join(' • '))
  }
  await until(() => $('source').value === 'linux:fixture','Generated device missing')
  check(document.documentElement.hasAttribute('data-desktop'), 'Desktop marker')
  check($('ampState').textContent === 'Off' && !document.body.classList.contains('live'), 'Input must start off')
  const key = 'lab.progress.v1'
  const history = () => JSON.parse(localStorage.getItem(key) || '[]')
  if (window.reopen) {
    check(history().some(s => s.done && s.trials.length === 5), 'Saved round missing on relaunch')
    check($('goal').value === '5', 'Goal missing on relaunch')
    check($('sessions').getAttribute('aria-checked') === 'true' && !$('session').hidden, 'Session choice missing on relaunch')
    return
  }
  check(!history().length, 'Expected a new test profile')
  click('settings')
  check($('transfer').textContent.includes('Import'), 'Import button missing')
  const example = {id:'demo',at:1,skill:'notes',done:false,trials:[
    {source:'manual',root:0,interval:0,first:true,hint:false,helpedFirst:false,mixed:false,ms:1500}]}
  const copy = new DataTransfer()
  copy.items.add(new File([JSON.stringify({format:key,sessions:[example]})], 'practice.json', {type:'application/json'}))
  $('historyFile').files = copy.files
  $('historyFile').dispatchEvent(new Event('change'))
  await until(() => $('transferStatus').textContent === 'Added 1 session.', 'Import browser history')
  check($('session').hidden && $('goalRow').hidden, 'Expected continuous play by default')
  click('settingsSessions')
  click('goalPicker')
  document.querySelector('#choicesList [data-value="5"]').click()
  $('optionsDialog').close()
  click('intervals')
  for (const item of $('checks').querySelectorAll('input')) item.checked = item.value === '7'
  $('intervalForm').requestSubmit()
  window.desktopResult = 'pluck'
  await until(() => $('score').textContent === '1 / 5', 'Manual fret and pitch analysis')
  click('reset')
  click('playAmp')
  const connected = () => $('ampState').textContent === 'On' && document.body.classList.contains('live')
  await until(() => connected() && $('pitch').textContent === 'G3','Simulated USB amp')
  for (const name of ['Note','Changes','Scale','Interval']) {
    document.querySelector('[data-mode="' + name + '"]').click()
    check(connected(),'Amp lost on trainer change')
  }
  click('tunerButton')
  await until(() => $('tunerNote').textContent === 'G3','Tuner')
  $('tunerDialog').close()
  await until(() => !$('again').hidden, 'Round did not finish')
  check(connected() && $('score').textContent === '5 / 5','Round cut off audio')
  const saved = localStorage.getItem(key)
  await wait(1250)
  check(localStorage.getItem(key) === saved && history().at(-1).trials.every(t => t.source === 'manual'), 'Incorrect scoring')
  click('again')
  check(connected() && $('score').textContent === '0 / 5','Play again')
  click('sessions')
  check($('session').hidden && $('goalRow').hidden, 'Counters visible with sessions off')
  const lastId = history().at(-1).id
  await until(() => history().at(-1).id !== lastId && history().at(-1).done, 'Continuous group missing')
  check(connected() && $('again').hidden && $('sessionSummary').hidden, 'Continuous practice paused')
  await until(() => !history().at(-1).done, 'Sixth note did not score')
  click('sessions')
  check(connected() && !$('session').hidden && $('score').textContent === '1 / 5','Lost position on toggle')
  click('playAmp')
  check($('ampState').textContent === 'Off' && document.body.classList.contains('live'),'Mute')
  click('listen')
  check(!document.body.classList.contains('live'),'Stop')
  await wait(200)
  click('playAmp')
  await until(connected,'Restart for window close test')
})().then(() => { window.desktopResult = 'passed' }, e => { window.desktopResult = e.message })
