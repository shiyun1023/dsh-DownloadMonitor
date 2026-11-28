/**
 * Windows sampler for the download monitor bundle.
 *
 * A long-lived PowerShell child process samples the machine once per second and
 * prints one compact JSON object per line (JSON Lines protocol):
 *
 *   { t, adapters: [{ name, description, rx }], conns: [{ localAddress,
 *     localPort, remoteAddress, remotePort, pid }], procs?: [{ pid, ppid,
 *     name, read }] }
 *
 * Node consumes that stream, keeps a 1 s receive-byte delta per adapter for the
 * whole-machine speed, and maps established TCP connections onto the DSH
 * process tree (a descendant walk of the Host process, with the DSH desktop
 * process as the root when it can be identified).
 *
 * Windows exposes no unprivileged per-socket byte counters, so connection rows
 * carry no speed. For the DSH scope the sampler derives an *approximate* tree
 * speed from the per-process I/O read counters (`Win32_Process.ReadTransferCount`),
 * counting only tree processes that own an established non-loopback TCP
 * connection and clamping the value to the machine-wide rate. Those counters
 * also include file/device reads, so the value is labelled approximate in the
 * UI; exact per-process network accounting would need administrator-level
 * ETW/WFP, which a plugin must not demand.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import { spawn } from 'node:child_process'
import { unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SAMPLE_MS = 1000
const HISTORY_LEN = 120
const TASKS_TTL_MS = 8000
const TASK_VISIBLE_MS = 2500
const TREE_TTL_MS = 3500
const MAX_TASKS = 40

/** Adapters that would double-count tunnelled traffic or are not the link. */
const EXCLUDED_ADAPTER =
  /loopback|pseudo|vethernet|virtual|vpn|tap|wireguard|tailscale|zerotier|hyper-v|bluetooth/i

const LOOPBACK = /^(127\.|::1$|::$|0\.0\.0\.0$|\*$|localhost$)/i

const PS_SCRIPT = String.raw`$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$i = 0
while ($true) {
  $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $ad = @()
  foreach ($a in @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' })) {
    $s = Get-NetAdapterStatistics -Name $a.Name
    if ($null -ne $s) {
      $ad += [pscustomobject]@{
        name = $a.Name
        description = $a.InterfaceDescription
        rx = [double]$s.ReceivedBytes
      }
    }
  }
  $tc = @(Get-NetTCPConnection -State Established | ForEach-Object {
      [pscustomobject]@{
        localAddress = [string]$_.LocalAddress
        localPort = [int]$_.LocalPort
        remoteAddress = [string]$_.RemoteAddress
        remotePort = [int]$_.RemotePort
        pid = [int]$_.OwningProcess
      }
    })
  $prs = $null
  if (($i % 3) -eq 0) {
    $prs = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, ReadTransferCount | ForEach-Object {
        [pscustomobject]@{
          pid = [int]$_.ProcessId
          ppid = [int]$_.ParentProcessId
          name = [string]$_.Name
          read = [double]$_.ReadTransferCount
        }
      })
  }
  [pscustomobject]@{ t = $t; adapters = $ad; conns = $tc; procs = $prs } |
    ConvertTo-Json -Compress -Depth 6
  $i++
  Start-Sleep -Milliseconds 1000
}
`

function round(value) {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value)
}

/**
 * Normalise one PowerShell JSON line into the sampler frame shape.
 * Exported for the unit tests; malformed lines return `null`.
 */
export function parsePowerShellFrame(line) {
  if (typeof line !== 'string' || line.trim() === '') return null
  let value
  try {
    value = JSON.parse(line)
  } catch {
    return null
  }
  if (value === null || typeof value !== 'object' || typeof value.t !== 'number') return null
  const adapters = Array.isArray(value.adapters)
    ? value.adapters
        .filter((entry) => entry !== null && typeof entry === 'object')
        .map((entry) => ({
          name: String(entry.name ?? ''),
          description: String(entry.description ?? ''),
          rx: Number(entry.rx),
        }))
        .filter((entry) => Number.isFinite(entry.rx))
    : []
  const conns = Array.isArray(value.conns)
    ? value.conns
        .filter((entry) => entry !== null && typeof entry === 'object')
        .map((entry) => ({
          localAddress: String(entry.localAddress ?? ''),
          localPort: Number(entry.localPort) || 0,
          remoteAddress: String(entry.remoteAddress ?? ''),
          remotePort: Number(entry.remotePort) || 0,
          pid: Number(entry.pid) || 0,
        }))
    : []
  const procs = Array.isArray(value.procs)
    ? value.procs
        .filter((entry) => entry !== null && typeof entry === 'object')
        .map((entry) => ({
          pid: Number(entry.pid) || 0,
          ppid: Number(entry.ppid) || 0,
          name: String(entry.name ?? ''),
          read: Number(entry.read) || 0,
        }))
        .filter((entry) => entry.pid > 0)
    : null
  return { t: value.t, adapters, conns, procs }
}

/** Spawn the long-lived PowerShell sampler. */
function defaultSpawn(scriptPath) {
  return spawn(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      scriptPath,
    ],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  )
}

class WindowsSampler {
  constructor(options = {}) {
    this.startedAt = Date.now()
    this.spawn = options.spawn ?? defaultSpawn
    this.child = null
    this.stopped = false
    this.buffer = ''
    this.lastError = null
    this.lastFrameAt = 0
    this.prevFrame = null
    this.procTable = new Map()
    this.tree = { rootPid: 0, rootName: '', pids: new Set(), updatedAt: 0 }
    this.prevProcReads = new Map()
    this.prevProcAt = 0
    this.treeBps = 0
    this.treeTotal = 0
    this.activePids = new Set()
    this.tasks = new Map()
    this.systemBps = 0
    this.systemTotal = 0
    this.ifaceRows = []
    this.historyTree = []
    this.historySystem = []
    this.scriptPath = options.scriptPath ?? join(tmpdir(), `dsh-download-monitor-${process.pid}.ps1`)
    try {
      writeFileSync(this.scriptPath, PS_SCRIPT, 'utf8')
    } catch (error) {
      this.scriptPath = null
      this.lastError = `powershell-script-unwritable: ${String(error?.message ?? error)}`
    }
    this.ensureChild()
  }

  ensureChild() {
    if (this.child !== null || this.stopped || this.scriptPath === null) return
    let child
    try {
      child = this.spawn(this.scriptPath)
    } catch (error) {
      this.lastError = `powershell-spawn-failed: ${String(error?.message ?? error)}`
      this.scheduleRestart()
      return
    }
    this.child = child
    child.stdout?.setEncoding?.('utf8')
    child.stdout?.on?.('data', (chunk) => this.consume(String(chunk)))
    child.stderr?.setEncoding?.('utf8')
    child.stderr?.on?.('data', (chunk) => {
      const text = String(chunk).trim()
      if (text !== '') this.lastError = `powershell: ${text.slice(0, 300)}`
    })
    child.on?.('error', (error) => {
      this.lastError = `powershell-error: ${String(error?.message ?? error)}`
      this.child = null
      this.scheduleRestart()
    })
    child.on?.('exit', () => {
      this.child = null
      if (!this.stopped) this.scheduleRestart()
    })
  }

  scheduleRestart() {
    if (this.stopped) return
    setTimeout(() => {
      if (!this.stopped) this.ensureChild()
    }, 3000).unref?.()
  }

  consume(chunk) {
    this.buffer += chunk
    let index = this.buffer.indexOf('\n')
    while (index >= 0) {
      const line = this.buffer.slice(0, index).replace(/\r$/, '')
      this.buffer = this.buffer.slice(index + 1)
      const frame = parsePowerShellFrame(line)
      if (frame !== null) this.handleFrame(frame)
      index = this.buffer.indexOf('\n')
    }
    if (this.buffer.length > 4 * 1024 * 1024) this.buffer = ''
  }

  updateProcTable(procs, now) {
    this.procTable = new Map()
    for (const process of procs) this.procTable.set(process.pid, process)
    this.updateTree(now)
  }

  /**
   * Approximate the DSH tree receive rate from cumulative per-process read
   * counters. Only tree processes that currently own an established
   * non-loopback TCP connection contribute, and the result is clamped to the
   * machine-wide rate so file/device reads cannot dominate indefinitely.
   */
  updateTreeSpeed(now) {
    if (this.prevProcAt === 0) {
      this.prevProcAt = now
      for (const [pid, entry] of this.procTable) this.prevProcReads.set(pid, entry.read ?? 0)
      return
    }
    const dt = Math.max(0.5, (now - this.prevProcAt) / 1000)
    let delta = 0
    for (const pid of this.tree.pids) {
      if (pid === process.pid) continue
      if (this.activePids.has(pid) === false) continue
      const entry = this.procTable.get(pid)
      if (entry === undefined) continue
      const read = entry.read ?? 0
      const before = this.prevProcReads.get(pid)
      if (before !== undefined && read >= before) delta += read - before
    }
    const raw = delta / dt
    const machine = this.systemBps
    const cap = Math.max(machine * 2, 128 * 1024)
    this.treeBps = machine < 4 * 1024 ? 0 : Math.min(raw, cap)
    this.treeTotal += delta
    this.prevProcAt = now
    this.prevProcReads = new Map()
    for (const [pid, entry] of this.procTable) this.prevProcReads.set(pid, entry.read ?? 0)
  }

  /** Resolve the DSH desktop root and its descendants from the CIM snapshot. */
  updateTree(now) {
    if (this.procTable.size === 0) return
    const chain = []
    const seen = new Set()
    let cursor = process.pid
    while (cursor > 0 && !seen.has(cursor)) {
      seen.add(cursor)
      const entry = this.procTable.get(cursor)
      if (entry === undefined) break
      chain.push(entry)
      if (entry.ppid <= 0) break
      cursor = entry.ppid
    }
    let root = chain.length > 0 ? chain[chain.length - 1] : undefined
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      if (/deepseek|electron|dsh/i.test(chain[index].name)) {
        root = chain[index]
        break
      }
    }
    if (root === undefined) return
    const children = new Map()
    for (const [pid, entry] of this.procTable) {
      if (!children.has(entry.ppid)) children.set(entry.ppid, [])
      children.get(entry.ppid).push(pid)
    }
    const pids = new Set([root.pid])
    const queue = [root.pid]
    while (queue.length > 0) {
      const pid = queue.pop()
      const kids = children.get(pid)
      if (kids === undefined) continue
      for (const kid of kids) {
        if (pids.has(kid)) continue
        pids.add(kid)
        queue.push(kid)
      }
    }
    this.tree = { rootPid: root.pid, rootName: root.name, pids, updatedAt: now }
  }

  handleFrame(frame) {
    const now = frame.t
    const previous = this.prevFrame
    const dt = previous === null ? 0 : Math.max(0.2, (now - previous.t) / 1000)
    this.prevFrame = frame
    this.lastFrameAt = now

    // Whole-machine receive speed from the non-virtual adapters.
    let rxDelta = 0
    const nextAdapters = new Map()
    const ifaceRows = []
    for (const adapter of frame.adapters) {
      if (EXCLUDED_ADAPTER.test(adapter.name)) continue
      nextAdapters.set(adapter.name, adapter.rx)
      const before = previous?.adapters?.get(adapter.name)
      const delta = before === undefined ? 0 : Math.max(0, adapter.rx - before)
      rxDelta += delta
      ifaceRows.push({ name: adapter.name, bps: dt > 0 ? round(delta / dt) : 0 })
    }
    frame.adapters = nextAdapters
    this.systemBps = dt > 0 ? rxDelta / dt : 0
    this.systemTotal += rxDelta
    this.ifaceRows = ifaceRows

    if (frame.procs !== null) this.updateProcTable(frame.procs, now)
    if (now - this.tree.updatedAt > TREE_TTL_MS) this.updateTree(now)

    const activePids = new Set()
    for (const conn of frame.conns) {
      if (LOOPBACK.test(conn.remoteAddress) || LOOPBACK.test(conn.localAddress)) continue
      const pid = conn.pid
      if (pid > 0) activePids.add(pid)
      const local = `${conn.localAddress}:${conn.localPort}`
      const remote = `${conn.remoteAddress}:${conn.remotePort}`
      const key = `${pid}|${local}|${remote}`
      const internal = pid === process.pid
      const inTree = this.tree.pids.has(pid)
      const existing = this.tasks.get(key)
      this.tasks.set(key, {
        key,
        pid,
        proc: this.procTable.get(pid)?.name ?? '',
        local,
        remote,
        tree: inTree && !internal,
        internal,
        firstSeen: existing === undefined ? now : existing.firstSeen,
        lastSeen: now,
      })
    }
    this.activePids = activePids
    if (frame.procs !== null) this.updateTreeSpeed(now)

    for (const [key, task] of this.tasks) {
      if (now - task.lastSeen > TASKS_TTL_MS) this.tasks.delete(key)
    }

    this.historySystem.push(round(this.systemBps))
    this.historyTree.push(round(this.treeBps))
    if (this.historySystem.length > HISTORY_LEN) this.historySystem.shift()
    if (this.historyTree.length > HISTORY_LEN) this.historyTree.shift()
  }

  async sample() {
    this.ensureChild()
  }

  snapshot() {
    const now = Date.now()
    const cutoff = now - TASK_VISIBLE_MS
    const tasks = [...this.tasks.values()]
      .filter((task) => task.pid > 0 && task.lastSeen >= cutoff)
      .sort(
        (left, right) =>
          Number(right.tree) - Number(left.tree) ||
          Number(left.internal) - Number(right.internal) ||
          left.proc.localeCompare(right.proc),
      )
      .slice(0, MAX_TASKS)
      .map((task) => ({
        key: task.key,
        pid: task.pid,
        proc: task.proc,
        local: task.local,
        remote: task.remote,
        tree: task.tree,
        internal: task.internal,
        bytes: null,
        bps: null,
        ageMs: now - task.firstSeen,
      }))
    return {
      ok: true,
      version: 1,
      now,
      startedAt: this.startedAt,
      sampleMs: SAMPLE_MS,
      platform: 'win32',
      support: {
        tree: true,
        perConnectionBytes: false,
        treeApprox: true,
        reason: 'windows-tree-speed-from-process-io',
      },
      backend: {
        name: 'powershell',
        ok: this.child !== null && now - this.lastFrameAt < SAMPLE_MS * 5,
      },
      tree: {
        rootPid: this.tree.rootPid,
        rootName: this.tree.rootName,
        processes: this.tree.pids.size,
        bps: round(this.treeBps),
        totalBytes: this.treeTotal,
        supported: true,
        approx: true,
      },
      system: {
        bps: round(this.systemBps),
        totalBytes: this.systemTotal,
        interfaces: this.ifaceRows,
      },
      tasks,
      history: { tree: this.historyTree, system: this.historySystem },
      error: this.lastError,
    }
  }

  dispose() {
    this.stopped = true
    try {
      this.child?.kill()
    } catch {
      /* already gone */
    }
    this.child = null
    try {
      if (this.scriptPath !== null) unlinkSync(this.scriptPath)
    } catch {
      /* best effort */
    }
  }
}

/** Create one Windows sampler instance. */
export function createSampler(options = {}) {
  return new WindowsSampler(options)
}
