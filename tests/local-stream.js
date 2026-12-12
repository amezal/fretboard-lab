// A real localhost bridge, limited to the generated driver by construction.
import { createServer } from 'node:http'
import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.LAB_AUDIO_TEST = '1'
const { localAudio } = await import('../scripts/linux.js')

test('USB simulator starts only with a local request and releases on stop or disconnect', async () => {
  const server = createServer((req,res) => localAudio(req,res,server.address().port))
  await new Promise(done => server.listen(0,'127.0.0.1',done))
  const origin = 'http://127.0.0.1:'+server.address().port
  const request = (path,data={},site=origin) => fetch(origin+'/usb/'+path,{
    method:'POST', headers:{'Content-Type':'application/json','X-Fretboard':'1',Origin:site},
    body:JSON.stringify(data),signal:AbortSignal.timeout(4500)
  })
  async function start() {
    const response = await request('start',{key:'fixture',period:128})
    assert.equal(response.status,200)
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let text = ''
    while ((text.match(/\n/g)?.length || 0) < 10) {
      const part = await reader.read()
      assert.equal(part.done,false)
      text += part.value
    }
    const [session,...frames] = text.trim().split('\n').map(s=>JSON.parse(s))
    assert.ok(session.id)
    assert.ok(frames.every(f => f.length===5 && f[0]===128))
    assert.ok(Math.abs(frames[8][3]-196)<.1)
    return {reader,id:session.id}
  }
  try {
    assert.equal((await request('start',{key:'fixture',period:128},'https://example.org')).status,403)
    assert.equal((await request('start',{key:'not-a-device',period:128})).status,404)
    assert.equal((await request('start',{key:'fixture',period:1})).status,400)
    const first = await start()
    assert.equal((await request('start',{key:'fixture',period:128})).status,409)
    assert.equal((await request('controls',{id:first.id,drive:50,tone:50,volume:10,seq:1})).status,204)
    assert.equal((await request('controls',{id:first.id,drive:50,tone:50,volume:110,seq:2})).status,400)
    assert.equal((await request('stop',{id:first.id})).status,204)
    await first.reader.cancel()
    const second = await start()
    await second.reader.cancel()
    await new Promise(r=>setTimeout(r,100))
    assert.equal((await request('stop',{id:second.id})).status,204)
    const third = await start()
    assert.equal((await request('stop',{id:second.id})).status,204)
    assert.equal((await request('controls',{id:third.id,drive:15,tone:58,volume:0,seq:1})).status,204)
    assert.equal((await request('stop',{id:third.id})).status,204)
    await third.reader.cancel()
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
