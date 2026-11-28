/**
 * Real-Windows smoke test for the Windows sampler.
 *
 * Runs on GitHub Actions `windows-latest` (and can be run manually on any
 * Windows machine with Node 18+): it starts the real long-lived PowerShell
 * sampler, waits for a few frames and asserts the snapshot contract.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import assert from 'node:assert/strict'
import { createSampler } from '../lib/windows.js'

if (process.platform !== 'win32') {
  console.log(`[skip] windows-smoke only runs on win32 (current: ${process.platform})`)
  process.exit(0)
}

const sampler = createSampler()
let snapshot = sampler.snapshot()
const deadline = Date.now() + 60_000

while (Date.now() < deadline) {
  await new Promise((resolve) => setTimeout(resolve, 1000))
  snapshot = sampler.snapshot()
  if (snapshot.backend?.ok === true && snapshot.history.system.length >= 3) break
}

const summary = {
  platform: snapshot.platform,
  support: snapshot.support,
  backend: snapshot.backend,
  treeProcesses: snapshot.tree.processes,
  treeBps: snapshot.tree.bps,
  treeApprox: snapshot.tree.approx,
  systemBps: snapshot.system.bps,
  adapters: snapshot.system.interfaces.map((entry) => entry.name),
  tasks: snapshot.tasks.length,
  historyFrames: snapshot.history.system.length,
  error: snapshot.error,
}
console.log('snapshot summary:', JSON.stringify(summary, null, 2))

assert.equal(snapshot.platform, 'win32')
assert.equal(snapshot.support.tree, true)
assert.equal(snapshot.support.treeApprox, true)
assert.equal(snapshot.support.perConnectionBytes, false)
assert.equal(snapshot.backend.ok, true, `PowerShell sampler unavailable: ${snapshot.error}`)
assert.ok(snapshot.history.system.length >= 3, 'sampler produced fewer than 3 frames')
assert.ok(snapshot.system.interfaces.length > 0, 'no physical adapters detected')
assert.ok(Array.isArray(snapshot.tasks))
assert.ok(snapshot.tree.processes > 0, 'process tree is empty (Win32_Process unavailable?)')

sampler.dispose()
console.log('[ok] windows sampler smoke test passed')
process.exit(0)
