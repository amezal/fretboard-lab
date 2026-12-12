import { test } from 'node:test'
import assert from 'node:assert/strict'
import { usbCards, findPorts, driverError } from '../scripts/linux.js'
import { constants } from 'node:os'
import { NoteGate } from '../web/tracker.js'

test('exclusive failures name the right side and suggest a specific next step', () => {
  const report = (step, code, period=128) =>
    driverError('failure ' + step + ' ' + constants.errno[code],period)
  assert.match(report('open-output','EBUSY'),/output is in use.*Linux shared/)
  assert.match(report('open-input','EACCES'),/denied access.*input/)
  assert.match(report('setup-input','EINVAL'),/input rejected.*128 frames/)
  assert.match(report('read','EPIPE'),/input broke up.*256 frames/)
  assert.match(report('write','EPIPE',256),/output broke up.*Linux shared/)
  assert.match(report('read','EIO'),/input failed \(read, EIO\)/)
  assert.match(report('reset-output','ENODEV'),/output is missing.*Reconnect/)
  assert.equal(driverError('failure other invalid',128),undefined)
  assert.equal(driverError('[128,0,0,0,0]',128),undefined)
})

test('USB routes need both directions and a real channel 2 on the same interface', () => {
  const cards = usbCards('01-00: USB Audio : USB Audio : playback 1 : capture 1\n02-00: USB Audio : capture 1\n03-00: Built in : playback 1 : capture 1',
    p => p.endsWith('id') ? 'DI' : 'Test USB at usb-example')
  assert.deepEqual(cards, [{label:'Test USB',card:1,id:'DI',device:0}])
  const node = (id,kind,name) => ({id,info:{props:{'alsa.card':1,'media.class':'Audio/'+kind,'node.name':name}}})
  const port = (id,name) => ({info:{props:{'node.id':id,'port.name':name,'port.physical':true}}})
  const data = [node(4,'Source','alsa_input.usb-fixture'),node(5,'Sink','alsa_output.usb-fixture'),
    port(4,'capture_AUX0'),port(5,'playback_AUX0'),port(5,'playback_AUX1')]
  assert.equal(findPorts(data,1),undefined)
  assert.equal(findPorts([...data,port(3,'capture_AUX1')],1),undefined)
  const ports = findPorts([...data,port(4,'capture_AUX1')],1)
  assert.equal(ports.input,'alsa_input.usb-fixture:capture_AUX1')
  assert.equal(ports.left,'alsa_output.usb-fixture:playback_AUX0')
  assert.equal(ports.right,'alsa_output.usb-fixture:playback_AUX1')
  assert.equal(findPorts([...data,port(4,'capture_AUX1'),port(4,'capture_FR')],1),undefined)
})

test('native measurements use the same stability, clipping and repeat gate', () => {
  const gate = new NoteGate(48000)
  const play = (level,peak,hz,clarity) => Array.from({length:15},() =>
    gate.observe(level,peak,() => ({hz,clarity}))).filter(f => f.event).map(f => f.midi)
  assert.deepEqual(play(-15,1,196,1),[])
  assert.deepEqual(play(-15,.2,196,.72),[])
  assert.deepEqual(play(-15,.2,196,.98),[55])
  assert.deepEqual(play(-15,.2,196,.98),[])
  assert.deepEqual(play(-95,0,0,0),[])
  assert.deepEqual(play(-15,.2,196,.98),[55])
})
