/**
 * Real-Windows smoke test for the Windows sampler.
 *
 * Runs on GitHub Actions `windows-latest` (and can be run manually on any
 * Windows machine with Node 18+). It starts the real long-lived PowerShell
 * sampler, generates a real download in a child process, and asserts:
 *
 *  - the PowerShell backend is alive and adapters/process tree are sampled;
 *  - the machine-wide speed rises while the download runs;
 *  - the downloader appears in the connection list as a DSH-tree task;
 *  - the approximate DSH-tree speed is produced (process I/O read counters).
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSampler } from '../lib/windows.js'

if (process.platform !== 'win32') {
  console.log(`[skip] windows-smoke only runs on win32 (current: ${process.platform})`)
  process.exit(0)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const downloadPath = join(tmpdir(), `dsh-download-monitor-smoke-${process.pid}.bin`)
const DOWNLOAD_URL = 'https://speed.cloudflare.com/__down?bytes=20971520'

const sampler = createSampler()

/** Wait until the sampler produced `frames` new frames (or the deadline). */
async function waitFrames(frames, timeoutMs = 30_000) {
  const target = sampler.snapshot().history.system.length + frames
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await sleep(1000)
    if (sampler.snapshot().history.system.length >= target) return true
  }
  return false
}

/** Average the last `count` history samples of one kind. */
function averageHistory(kind, count) {
  const values = sampler.snapshot().history[kind].slice(-count)
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

let downloader = null
try {
  // Phase A: the sampler must come up on real Windows.
  const ready = await waitFrames(3, 60_000)
  assert.ok(ready, 'sampler produced fewer than 3 frames')
  const warm = sampler.snapshot()
  assert.equal(warm.platform, 'win32')
  assert.equal(warm.support.tree, true)
  assert.equal(warm.support.treeApprox, true)
  assert.equal(warm.support.perConnectionBytes, false)
  assert.equal(warm.backend.ok, true, `PowerShell sampler unavailable: ${warm.error}`)
  assert.ok(warm.system.interfaces.length > 0, 'no physical adapters detected')
  assert.ok(warm.tree.processes > 0, 'process tree is empty (Win32_Process unavailable?)')
  const baselineTree = averageHistory('tree', 3)
  const baselineSystem = averageHistory('system', 3)
  console.log('baseline:', JSON.stringify({ baselineTree, baselineSystem, treeProcesses: warm.tree.processes }))

  // Phase B: generate real traffic in a child process so it belongs to the tree.
  const startFrames = sampler.snapshot().history.system.length
  let downloaderStderr = ''
  downloader = spawn(
    'curl.exe',
    ['-L', '-sS', '--limit-rate', '2M', '--max-time', '60', '-o', downloadPath, DOWNLOAD_URL],
    { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true },
  )
  downloader.on('error', (error) => console.log('downloader error:', String(error)))
  downloader.stderr?.on?.('data', (chunk) => {
    downloaderStderr += String(chunk)
  })
  await waitFrames(6, 40_000)

  const during = sampler.snapshot()
  const after = during.history
  const systemWindow = after.system.slice(startFrames)
  const treeWindow = after.tree.slice(startFrames)
  const peakTree = Math.max(0, ...treeWindow)
  const peakSystem = Math.max(0, ...systemWindow)
  const pid = downloader.pid
  const childTask = during.tasks.find((task) => task.pid === pid)
  const summary = {
    downloaderPid: pid,
    downloaderExitCode: downloader.exitCode,
    downloaderStderr: downloaderStderr.trim().slice(0, 200),
    peakSystem,
    peakTree,
    baselineTree,
    baselineSystem,
    childTask: childTask === undefined ? null : { proc: childTask.proc, tree: childTask.tree, remote: childTask.remote },
    treeBps: during.tree.bps,
    systemBps: during.system.bps,
    tasks: during.tasks.length,
    error: during.error,
  }
  console.log('during download:', JSON.stringify(summary, null, 2))

  assert.ok(peakSystem > 200_000, `machine speed did not rise during the download (peak ${peakSystem} B/s, stderr: ${summary.downloaderStderr})`)
  assert.ok(during.tree.approx === true)
  assert.ok(
    peakTree > baselineTree + 32_000,
    `approximate tree speed did not rise (baseline ${baselineTree}, peak ${peakTree}); process I/O counters may not include network reads`,
  )
  assert.ok(childTask !== undefined, 'downloader child process did not appear in the connection list')
  assert.equal(childTask.tree, true, 'downloader was not attributed to the DSH tree')
} finally {
  if (downloader !== null) {
    try {
      downloader.kill()
    } catch {
      /* already gone */
    }
  }
  sampler.dispose()
  try {
    if (existsSync(downloadPath)) unlinkSync(downloadPath)
  } catch {
    /* best effort */
  }
}

console.log('[ok] windows sampler smoke test passed')
process.exit(0)
