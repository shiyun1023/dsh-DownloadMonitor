/**
 * Unit tests for the platform-independent Host contract and the Windows
 * PowerShell frame parser/sampler. Run with `node --test test/`.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createSampler as createLinuxSampler } from '../lib/linux.js'
import { createSampler as createWindowsSampler, parsePowerShellFrame } from '../lib/windows.js'

function fakeChild() {
  const child = new EventEmitter()
  child.stdout = new EventEmitter()
  child.stdout.setEncoding = () => {}
  child.stderr = new EventEmitter()
  child.stderr.setEncoding = () => {}
  child.kill = () => {}
  return child
}

function feed(child, frame) {
  child.stdout.emit('data', `${JSON.stringify(frame)}\n`)
}

const baseProcs = [
  { pid: 1, ppid: 0, name: 'System' },
  { pid: 100, ppid: 1, name: 'electron.exe' },
  { pid: process.pid, ppid: 100, name: 'dsh-host.exe' },
]

test('parsePowerShellFrame normalises a valid JSON line', () => {
  const frame = parsePowerShellFrame(
    JSON.stringify({
      t: 1700000000000,
      adapters: [{ name: 'Ethernet', description: 'Intel', rx: 1234.5 }],
      conns: [
        {
          localAddress: '10.0.0.2',
          localPort: 50000,
          remoteAddress: '203.0.113.5',
          remotePort: 443,
          pid: 4242,
        },
      ],
      procs: baseProcs,
    }),
  )
  assert.equal(frame.t, 1700000000000)
  assert.equal(frame.adapters[0].rx, 1234.5)
  assert.equal(frame.conns[0].remotePort, 443)
  assert.equal(frame.procs.length, 3)
})

test('parsePowerShellFrame rejects malformed input', () => {
  assert.equal(parsePowerShellFrame(''), null)
  assert.equal(parsePowerShellFrame('not json'), null)
  assert.equal(parsePowerShellFrame('{"noTime":1}'), null)
  assert.equal(parsePowerShellFrame('[]'), null)
})

test('Windows sampler reports machine speed, connections and no tree speed', () => {
  const child = fakeChild()
  const sampler = createWindowsSampler({
    spawn: () => child,
    scriptPath: join(tmpdir(), 'dsh-download-monitor-test.ps1'),
  })
  const base = Date.now()
  const procs = [
    { pid: 1, ppid: 0, name: 'System' },
    { pid: 100, ppid: 1, name: 'electron.exe' },
    { pid: process.pid, ppid: 100, name: 'dsh-host.exe' },
    { pid: 4242, ppid: process.pid, name: 'curl.exe' },
  ]
  const external = (pid) => ({
    localAddress: '10.0.0.2',
    localPort: 50000 + (pid % 100),
    remoteAddress: '203.0.113.5',
    remotePort: 443,
    pid,
  })
  feed(child, {
    t: base,
    adapters: [{ name: 'Ethernet', description: 'Intel', rx: 100000 }],
    conns: [external(process.pid), external(4242)],
    procs,
  })
  feed(child, {
    t: base + 1000,
    adapters: [{ name: 'Ethernet', description: 'Intel', rx: 200000 }],
    conns: [external(4242)],
    procs: null,
  })
  feed(child, {
    t: base + 3000,
    adapters: [{ name: 'Ethernet', description: 'Intel', rx: 300000 }],
    conns: [external(4242)],
    procs,
  })
  const snapshot = sampler.snapshot()
  assert.equal(snapshot.platform, 'win32')
  assert.equal(snapshot.support.tree, false)
  assert.equal(snapshot.support.perConnectionBytes, false)
  assert.equal(snapshot.system.bps, 50000)
  assert.equal(snapshot.tree.bps, null)
  assert.equal(snapshot.tree.supported, false)
  assert.equal(snapshot.tree.approx, false)
  assert.equal(snapshot.tree.processes, 3)
  assert.equal(snapshot.tasks.length, 2)
  const childTask = snapshot.tasks.find((task) => task.pid === 4242)
  assert.ok(childTask !== undefined)
  assert.equal(childTask.tree, true)
  assert.equal(childTask.proc, 'curl.exe')
  assert.equal(childTask.bps, null)
  const hostTask = snapshot.tasks.find((task) => task.pid === process.pid)
  assert.ok(hostTask !== undefined)
  assert.equal(hostTask.internal, true)
  sampler.dispose()
})

test('Linux sampler exposes the platform metadata and a numeric snapshot', () => {
  const sampler = createLinuxSampler()
  const snapshot = sampler.snapshot()
  assert.equal(snapshot.platform, 'linux')
  assert.equal(snapshot.support.tree, true)
  assert.equal(snapshot.support.perConnectionBytes, true)
  assert.equal(typeof snapshot.tree.bps, 'number')
  assert.equal(typeof snapshot.system.bps, 'number')
  assert.ok(Array.isArray(snapshot.tasks))
})
