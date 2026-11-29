/**
 * Unit tests for the platform-independent Host contract and the Windows
 * PowerShell frame parser/sampler. Run with `node --test test/`.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createSampler as createLinuxSampler } from '../lib/linux.js'
import {
  cleanupStaleScripts,
  createSampler as createWindowsSampler,
  isExcludedAdapter,
  parsePowerShellFrame,
} from '../lib/windows.js'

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
      adapters: [{ name: 'Ethernet', description: 'Intel', rx: 1234.5, tx: 234.5 }],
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
  assert.equal(frame.adapters[0].tx, 234.5)
  assert.equal(frame.conns[0].remotePort, 443)
  assert.equal(frame.procs.length, 3)
})

test('parsePowerShellFrame rejects malformed input', () => {
  assert.equal(parsePowerShellFrame(''), null)
  assert.equal(parsePowerShellFrame('not json'), null)
  assert.equal(parsePowerShellFrame('{"noTime":1}'), null)
  assert.equal(parsePowerShellFrame('[]'), null)
})

test('Windows sampler reports machine speed, approximate tree speed and connections', () => {
  const child = fakeChild()
  const sampler = createWindowsSampler({
    spawn: () => child,
    scriptPath: join(tmpdir(), 'dsh-download-monitor-test.ps1'),
  })
  const base = Date.now()
  const procs = [
    { pid: 1, ppid: 0, name: 'System', read: 0, write: 0 },
    { pid: 100, ppid: 1, name: 'electron.exe', read: 0, write: 0 },
    { pid: process.pid, ppid: 100, name: 'dsh-host.exe', read: 0, write: 0 },
    { pid: 4242, ppid: process.pid, name: 'curl.exe', read: 0, write: 0 },
  ]
  const procsWithIo = procs.map((entry) => ({
    ...entry,
    read: entry.pid === 4242 ? 600000 : 0,
    write: entry.pid === 4242 ? 2400000 : 0,
  }))
  const external = (pid) => ({
    localAddress: '10.0.0.2',
    localPort: 50000 + (pid % 100),
    remoteAddress: '203.0.113.5',
    remotePort: 443,
    pid,
  })
  feed(child, {
    t: base,
    adapters: [{ name: 'Ethernet', description: 'Intel', rx: 100000, tx: 10000 }],
    conns: [external(process.pid), external(4242)],
    procs,
    io: [{ pid: 4242, read: 0, write: 0 }],
  })
  feed(child, {
    t: base + 1000,
    adapters: [{ name: 'Ethernet', description: 'Intel', rx: 200000, tx: 30000 }],
    conns: [external(4242)],
    procs: null,
  })
  feed(child, {
    t: base + 3000,
    adapters: [{ name: 'Ethernet', description: 'Intel', rx: 300000, tx: 50000 }],
    conns: [external(4242)],
    procs,
    io: [{ pid: 4242, read: 600000, write: 2400000 }],
  })
  const snapshot = sampler.snapshot()
  assert.equal(snapshot.platform, 'win32')
  assert.equal(snapshot.support.tree, true)
  assert.equal(snapshot.support.perConnectionBytes, false)
  assert.equal(snapshot.support.treeApprox, true)
  assert.equal(snapshot.system.bps, 50000)
  assert.equal(snapshot.system.downBps, 50000)
  assert.equal(snapshot.system.upBps, 10000)
  assert.equal(snapshot.system.downTotalBytes, 200000)
  assert.equal(snapshot.system.upTotalBytes, 40000)
  assert.ok(snapshot.tree.bps > 0)
  assert.ok(snapshot.tree.downBps > snapshot.tree.upBps)
  assert.ok(snapshot.tree.upBps > 0)
  assert.ok(Array.isArray(snapshot.history.treeUp))
  assert.ok(Array.isArray(snapshot.history.systemUp))
  assert.equal(snapshot.tree.supported, true)
  assert.equal(snapshot.tree.approx, true)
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

test('lite samplers stay byte-identical to the full-bundle samplers', () => {
  for (const name of ['linux.js', 'windows.js']) {
    const full = readFileSync(new URL(`../lib/${name}`, import.meta.url), 'utf8')
    const lite = readFileSync(new URL(`../lite/lib/${name}`, import.meta.url), 'utf8')
    assert.equal(lite, full, `lite/lib/${name} drifted from lib/${name}`)
  }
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

test('isExcludedAdapter filters tunnels by name and description', () => {
  assert.equal(isExcludedAdapter('Ethernet', 'Intel(R) I219-V'), false)
  assert.equal(isExcludedAdapter('WLAN', 'Intel(R) Wi-Fi 6 AX201'), false)
  assert.equal(isExcludedAdapter('以太网', 'Realtek PCIe GbE Family Controller'), false)
  assert.equal(isExcludedAdapter('vEthernet (WSL)', 'Hyper-V Virtual Ethernet Adapter'), true)
  assert.equal(isExcludedAdapter('Ethernet 3', 'Wintun Userspace Tunnel'), true)
  assert.equal(isExcludedAdapter('Ethernet 4', 'TAP-Windows Adapter V9'), true)
  assert.equal(isExcludedAdapter('Loopback Pseudo-Interface 1', ''), true)
})

test('Windows sampler ignores tunnel adapters and surfaces frame errors', () => {
  const child = fakeChild()
  const sampler = createWindowsSampler({
    spawn: () => child,
    scriptPath: join(tmpdir(), 'dsh-download-monitor-test-tunnel.ps1'),
  })
  const base = Date.now()
  feed(child, {
    t: base,
    adapters: [
      { name: 'Ethernet', description: 'Intel', rx: 1000 },
      { name: 'Ethernet 3', description: 'Wintun Userspace Tunnel', rx: 1000 },
    ],
    conns: [],
    procs: null,
  })
  feed(child, {
    t: base + 1000,
    adapters: [
      { name: 'Ethernet', description: 'Intel', rx: 3000 },
      { name: 'Ethernet 3', description: 'Wintun Userspace Tunnel', rx: 9000 },
    ],
    conns: [],
    procs: null,
    err: 'procs: access denied',
  })
  const snapshot = sampler.snapshot()
  assert.equal(snapshot.system.bps, 2000)
  assert.equal(snapshot.system.interfaces.length, 1)
  assert.equal(snapshot.error, 'procs: access denied')
  sampler.dispose()
})

test('cleanupStaleScripts removes scripts whose host is gone', () => {
  const file = join(tmpdir(), 'dsh-download-monitor-999999.ps1')
  writeFileSync(file, '# stale')
  const old = new Date(Date.now() - 120000)
  utimesSync(file, old, old)
  assert.equal(existsSync(file), true)
  cleanupStaleScripts()
  assert.equal(existsSync(file), false)
})

