/**
 * Windows sampler for the download monitor bundle.
 *
 * A long-lived PowerShell child process samples the machine once per second and
 * prints one compact JSON object per line (JSON Lines protocol):
 *
 *   { t, adapters: [{ name, description, rx }], conns: [{ localAddress,
 *     localPort, remoteAddress, remotePort, pid }], procs?: [{ pid, ppid,
 *     name }], err?: string }
 *
 * Node consumes that stream, keeps a 1 s receive-byte delta per adapter for the
 * whole-machine speed, and maps established TCP connections onto the DSH
 * process tree (a descendant walk of the Host process, with the DSH desktop
 * process as the root when it can be identified).
 *
 * Windows exposes no unprivileged per-socket byte counters. The DSH scope is
 * therefore approximated from the tree processes' I/O counters (reads count as
 * upload, writes as download, both include disk I/O); pure socket streaming is
 * not visible. Per-connection counters would require an ETW provider running
 * with administrator rights, which a plugin must not demand.
 *
 * Local hardening (v1.3.2, on top of upstream v1.3.1):
 *  - the sampler self-heals: a dead or stalled PowerShell child is killed and
 *    respawned with exponential back-off instead of freezing the card forever;
 *  - adapter sampling and connection enumeration fall back to built-in .NET /
 *    netstat paths when the NetAdapter / NetTCPIP modules are missing or fail;
 *  - one failing section no longer kills the JSON stream (per-section try/catch
 *    plus an err field on the frame);
 *  - adapters are filtered by description as well as name (TUN/Wintun/WireGuard
 *    tunnels would otherwise double-count tunnelled traffic);
 *  - temp scripts left behind by a crashed host are cleaned up on start.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import { spawn } from 'node:child_process'
import { readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const SAMPLE_MS = 1000
const HISTORY_LEN = 120
const TASKS_TTL_MS = 8000
const TASK_VISIBLE_MS = 2500
const TREE_TTL_MS = 3500
const MAX_TASKS = 40
/** A child that produced no frame for this long is considered hung. */
const STALL_MS = 15000
/** Restart back-off: 3 s, 6 s, 12 s, 24 s ... capped. */
const RESTART_BASE_MS = 3000
const RESTART_MAX_MS = 24000
const SCRIPT_PREFIX = 'dsh-download-monitor-'

/** Adapters that would double-count tunnelled traffic or are not the link. */
const EXCLUDED_ADAPTER =
  /loopback|pseudo|vethernet|virtual|vpn|tap|wireguard|tailscale|zerotier|hyper-v|bluetooth|wintun|tunnel|hamachi|radmin/i

/**
 * True when an adapter is virtual, tunnelled or otherwise not the physical link.
 * The description is checked too: TUN/TAP stacks usually hide there while the
 * connection name looks like an ordinary 'Ethernet 2'.
 */
export function isExcludedAdapter(name, description = '') {
  const label = String(name ?? '')
  const detail = String(description ?? '')
  // A Hyper-V guest's synthetic NIC is reported as "Microsoft Hyper-V Network
  // Adapter"; it *is* the physical uplink seen by the guest, so keep it. The
  // virtual switch/adapter entries still match the generic filters below.
  if (/microsoft hyper-v network adapter/i.test(detail)) return false
  return EXCLUDED_ADAPTER.test(label) || EXCLUDED_ADAPTER.test(detail)
}

const LOOPBACK = /^(127\.|::1$|::$|0\.0\.0\.0$|\*$|localhost$)/i

const PS_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DlmIo {
  [StructLayout(LayoutKind.Sequential)]
  public struct IO_COUNTERS {
    public ulong ReadOperationCount; public ulong WriteOperationCount; public ulong OtherOperationCount;
    public ulong ReadTransferCount; public ulong WriteTransferCount; public ulong OtherTransferCount;
  }
  [DllImport("kernel32.dll", SetLastError=true)]
  public static extern bool GetProcessIoCounters(IntPtr hProcess, out IO_COUNTERS counters);
}
"@ -ErrorAction SilentlyContinue

$hasAdapterCmdlet = $null -ne (Get-Command Get-NetAdapter -ErrorAction SilentlyContinue)
$hasTcpCmdlet = $null -ne (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue)
$i = 0
while ($true) {
  $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $err = $null

  # --- adapter receive counters (NetAdapter, then .NET fallback) ---
  $ad = @()
  if ($hasAdapterCmdlet) {
    try {
      foreach ($a in @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' })) {
        $s = Get-NetAdapterStatistics -Name $a.Name
        if ($null -ne $s) {
          $ad += [pscustomobject]@{
            name = [string]$a.Name
            description = [string]$a.InterfaceDescription
            rx = [double]$s.ReceivedBytes
            tx = [double]$s.SentBytes
          }
        }
      }
    } catch {
      $err = "adapter-cmdlet: $($_.Exception.Message)"
    }
  }
  if ($ad.Count -eq 0) {
    try {
      foreach ($if in [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        if ($if.OperationalStatus -ne [System.Net.NetworkInformation.OperationalStatus]::Up) { continue }
        $rx = 0
        $tx = 0
        try { $rx += [double]$if.GetIPv4Statistics().BytesReceived; $tx += [double]$if.GetIPv4Statistics().BytesSent } catch {}
        try { $rx += [double]$if.GetIPv6Statistics().BytesReceived; $tx += [double]$if.GetIPv6Statistics().BytesSent } catch {}
        if ($rx -le 0) { try { $rx = [double]$if.GetIPStatistics().BytesReceived } catch {} }
        if ($tx -le 0) { try { $tx = [double]$if.GetIPStatistics().BytesSent } catch {} }
        $ad += [pscustomobject]@{
          name = [string]$if.Name
          description = [string]$if.Description
          rx = $rx
          tx = $tx
        }
      }
    } catch {
      $err = "adapter-dotnet: $($_.Exception.Message)"
    }
  }

  # --- established TCP connections (NetTCPIP, then netstat fallback) ---
  $tc = @()
  if ($hasTcpCmdlet) {
    try {
      $tc = @(Get-NetTCPConnection -State Established | ForEach-Object {
          [pscustomobject]@{
            localAddress = [string]$_.LocalAddress
            localPort = [int]$_.LocalPort
            remoteAddress = [string]$_.RemoteAddress
            remotePort = [int]$_.RemotePort
            pid = [int]$_.OwningProcess
          }
        })
    } catch {
      $err = "tcp-cmdlet: $($_.Exception.Message)"
    }
  }
  if (-not $hasTcpCmdlet) {
    try {
      foreach ($line in @(netstat -ano -p tcp)) {
        $cols = @($line -split '\s+' | Where-Object { $_ -ne '' })
        if ($cols.Count -lt 5) { continue }
        if ($cols[0] -ne 'TCP') { continue }
        $local = [string]$cols[1]
        $remote = [string]$cols[2]
        if ($remote -match '^(0\.0\.0\.0:0|\[::\]:0|\*:\*)$') { continue }
        $state = [string]$cols[3]
        if ($state -match 'LISTEN|TIME_WAIT|CLOSE_WAIT|FIN_WAIT|SYN_SENT|SYN_RCVD|SYN_RECEIVED|LAST_ACK|CLOSING|侦听|等待|中断') { continue }
        $lp = $local.LastIndexOf(':')
        $rp = $remote.LastIndexOf(':')
        if ($lp -lt 1 -or $rp -lt 1) { continue }
        $tc += [pscustomobject]@{
          localAddress = ($local.Substring(0, $lp) -replace '^\[|\]$', '')
          localPort = [int]$local.Substring($lp + 1)
          remoteAddress = ($remote.Substring(0, $rp) -replace '^\[|\]$', '')
          remotePort = [int]$remote.Substring($rp + 1)
          pid = [int]$cols[$cols.Count - 1]
        }
      }
    } catch {
      $err = "tcp-netstat: $($_.Exception.Message)"
    }
  }

  # --- native I/O counters for processes that own a connection ---
  $io = @()
  foreach ($pid0 in @($tc | ForEach-Object { [int]$_.pid } | Sort-Object -Unique)) {
    try {
      $proc = [System.Diagnostics.Process]::GetProcessById($pid0)
      $c = New-Object DlmIo+IO_COUNTERS
      if ([DlmIo]::GetProcessIoCounters($proc.Handle, [ref]$c)) {
        $io += [pscustomobject]@{ pid = $pid0; read = [double]$c.ReadTransferCount; write = [double]$c.WriteTransferCount }
      }
    } catch {}
  }

  # --- process table for DSH tree attribution (every third frame) ---
  $prs = $null
  if (($i % 3) -eq 0) {
    try {
      $prs = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name | ForEach-Object {
          [pscustomobject]@{
            pid = [int]$_.ProcessId
            ppid = [int]$_.ParentProcessId
            name = [string]$_.Name
          }
        })
    } catch {
      $err = "procs: $($_.Exception.Message)"
    }
  }

  try {
    [pscustomobject]@{ t = $t; adapters = $ad; conns = $tc; io = $io; procs = $prs; err = $err } |
      ConvertTo-Json -Compress -Depth 6
  } catch {
    [pscustomobject]@{ t = $t; adapters = @(); conns = @(); procs = $null; err = "json: $($_.Exception.Message)" } |
      ConvertTo-Json -Compress -Depth 4
  }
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
 * Exported for the unit tests; malformed lines return null.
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
          tx: Number(entry.tx) || 0,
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
          write: Number(entry.write) || 0,
        }))
        .filter((entry) => entry.pid > 0)
    : null
  const io = Array.isArray(value.io)
    ? value.io
        .filter((entry) => entry !== null && typeof entry === 'object')
        .map((entry) => ({
          pid: Number(entry.pid) || 0,
          read: Number(entry.read) || 0,
          write: Number(entry.write) || 0,
        }))
        .filter((entry) => entry.pid > 0)
    : []
  const err = typeof value.err === 'string' && value.err.trim() !== '' ? value.err : null
  return { t: value.t, adapters, conns, io, procs, err }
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

/** True when the pid still exists (EPERM means it exists but is not ours). */
function isPidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code !== 'ESRCH'
  }
}

/**
 * Remove dsh-download-monitor-<pid>.ps1 files whose owning host is gone.
 * A crashed host cannot clean up after itself, so stale scripts would pile up
 * in the temp directory otherwise.
 */
export function cleanupStaleScripts() {
  let entries
  try {
    entries = readdirSync(tmpdir())
  } catch {
    return 0
  }
  let removed = 0
  for (const entry of entries) {
    const match = /^dsh-download-monitor-(\d+)\.ps1$/.exec(entry)
    if (match === null) continue
    const pid = Number(match[1])
    if (!Number.isFinite(pid) || pid === process.pid) continue
    const file = join(tmpdir(), entry)
    let ageMs = 0
    try {
      ageMs = Date.now() - statSync(file).mtimeMs
    } catch {
      continue
    }
    if (ageMs < 30000) continue
    if (isPidAlive(pid)) continue
    try {
      unlinkSync(file)
      removed += 1
    } catch {
      /* best effort */
    }
  }
  return removed
}

class WindowsSampler {
  constructor(options = {}) {
    this.startedAt = Date.now()
    this.spawn = options.spawn ?? defaultSpawn
    this.child = null
    this.childStartedAt = 0
    this.stopped = false
    this.buffer = ''
    this.lastError = null
    this.lastFrameAt = 0
    this.prevFrame = null
    this.procTable = new Map()
    this.tree = { rootPid: 0, rootName: '', pids: new Set(), updatedAt: 0 }
    this.tasks = new Map()
    this.systemBps = 0
    this.systemUpBps = 0
    this.systemDownBps = 0
    this.systemTotal = 0
    this.systemUpTotal = 0
    this.systemDownTotal = 0
    this.ifaceRows = []
    this.historyTree = []
    this.historyTreeUp = []
    this.historySystem = []
    this.historySystemUp = []
    this.treeBps = 0
    this.treeUpBps = 0
    this.treeDownBps = 0
    this.treeTotal = 0
    this.treeUpTotal = 0
    this.treeDownTotal = 0
    this.ioPrev = new Map()
    this.ioAt = 0
    this.restarts = 0
    this.stallMs = options.stallMs ?? STALL_MS
    this.scriptPath =
      options.scriptPath ?? join(tmpdir(), SCRIPT_PREFIX + String(process.pid) + '.ps1')
    cleanupStaleScripts()
    try {
      writeFileSync(this.scriptPath, PS_SCRIPT, 'utf8')
    } catch (error) {
      this.scriptPath = null
      this.lastError = 'powershell-script-unwritable: ' + String(error?.message ?? error)
    }
    this.ensureChild()
  }

  ensureChild() {
    if (this.child !== null || this.stopped || this.scriptPath === null) return
    let child
    try {
      child = this.spawn(this.scriptPath)
    } catch (error) {
      this.lastError = 'powershell-spawn-failed: ' + String(error?.message ?? error)
      this.restarts += 1
      this.scheduleRestart()
      return
    }
    this.child = child
    this.childStartedAt = Date.now()
    child.stdout?.setEncoding?.('utf8')
    child.stdout?.on?.('data', (chunk) => this.consume(String(chunk)))
    child.stderr?.setEncoding?.('utf8')
    child.stderr?.on?.('data', (chunk) => {
      const text = String(chunk).trim()
      if (text !== '') this.lastError = 'powershell: ' + text.slice(0, 300)
    })
    child.on?.('error', (error) => {
      this.lastError = 'powershell-error: ' + String(error?.message ?? error)
      this.child = null
      this.restarts += 1
      this.scheduleRestart()
    })
    child.on?.('exit', () => {
      this.child = null
      if (!this.stopped) {
        this.restarts += 1
        this.scheduleRestart()
      }
    })
  }

  scheduleRestart() {
    if (this.stopped) return
    const attempt = Math.min(this.restarts, 4)
    const delay = Math.min(RESTART_BASE_MS * 2 ** Math.max(0, attempt - 1), RESTART_MAX_MS)
    setTimeout(() => {
      if (!this.stopped) this.ensureChild()
    }, delay).unref?.()
  }

  /** Kill and respawn a child that stopped producing frames. */
  checkHealth() {
    if (this.stopped || this.child === null) return
    const reference = this.lastFrameAt > 0 ? this.lastFrameAt : this.childStartedAt
    const silentMs = Date.now() - reference
    if (silentMs <= this.stallMs) return
    this.lastError = 'powershell-stalled: no frame for ' + Math.round(silentMs / 1000) + 's'
    this.restarts += 1
    const dead = this.child
    this.child = null
    try {
      dead.kill()
    } catch {
      /* already gone */
    }
    this.scheduleRestart()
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

  /**
   * Approximate DSH traffic from the per-process I/O counters of the tree.
   *
   * Windows exposes no unprivileged per-socket byte counters, so this is the
   * only signal that stays inside the DSH tree: receive-side traffic that lands
   * on disk shows up as WriteTransferCount, upload-side traffic read from disk
   * shows up as ReadTransferCount. Pure socket streaming (model tokens) does
   * not appear; the value is labelled approximate in the UI.
   */
  updateTreeIo(entries, now) {
    if (!Array.isArray(entries) || entries.length === 0) return
    const dt = this.ioAt === 0 ? 0 : Math.max(0.5, (now - this.ioAt) / 1000)
    let readDelta = 0
    let writeDelta = 0
    const next = new Map()
    for (const entry of entries) {
      next.set(entry.pid, { read: entry.read, write: entry.write })
      if (!this.tree.pids.has(entry.pid)) continue
      // The Electron/DSH host processes do plenty of disk I/O (session logs,
      // caches) that has nothing to do with traffic; counting them would swamp
      // the signal. Only tool/agent descendants feed the DSH number.
      const name = this.procTable.get(entry.pid)?.name ?? ''
      if (entry.pid === this.tree.rootPid || /deepseek|electron/i.test(name)) continue
      const before = this.ioPrev.get(entry.pid)
      if (before === undefined) continue
      readDelta += Math.max(0, entry.read - before.read)
      writeDelta += Math.max(0, entry.write - before.write)
    }
    this.ioPrev = next
    this.ioAt = now
    if (dt === 0) return
    const down = writeDelta / dt
    const up = readDelta / dt
    this.treeDownBps = this.treeDownBps * 0.5 + down * 0.5
    this.treeUpBps = this.treeUpBps * 0.5 + up * 0.5
    this.treeBps = this.treeUpBps + this.treeDownBps
    this.treeUpTotal += readDelta
    this.treeDownTotal += writeDelta
    this.treeTotal += readDelta + writeDelta
  }

  handleFrame(frame) {
    const now = frame.t
    const previous = this.prevFrame
    const dt = previous === null ? 0 : Math.max(0.2, (now - previous.t) / 1000)
    this.prevFrame = frame
    this.lastFrameAt = now
    this.restarts = 0
    this.lastError = frame.err ?? null

    // Whole-machine receive speed from the non-virtual adapters.
    let rxDelta = 0
    let txDelta = 0
    const nextAdapters = new Map()
    const ifaceRows = []
    for (const adapter of frame.adapters) {
      if (isExcludedAdapter(adapter.name, adapter.description)) continue
      nextAdapters.set(adapter.name, { rx: adapter.rx, tx: adapter.tx })
      const before = previous?.adapters?.get(adapter.name)
      const rx = before === undefined ? 0 : Math.max(0, adapter.rx - before.rx)
      const tx = before === undefined ? 0 : Math.max(0, adapter.tx - before.tx)
      rxDelta += rx
      txDelta += tx
      ifaceRows.push({
        name: adapter.name,
        bps: dt > 0 ? round(rx / dt) : 0,
        downBps: dt > 0 ? round(rx / dt) : 0,
        upBps: dt > 0 ? round(tx / dt) : 0,
      })
    }
    frame.adapters = nextAdapters
    this.systemDownBps = dt > 0 ? rxDelta / dt : 0
    this.systemUpBps = dt > 0 ? txDelta / dt : 0
    this.systemBps = this.systemDownBps
    this.systemDownTotal += rxDelta
    this.systemUpTotal += txDelta
    this.systemTotal += rxDelta + txDelta
    this.ifaceRows = ifaceRows

    if (frame.procs !== null) this.updateProcTable(frame.procs, now)
    this.updateTreeIo(frame.io, now)
    if (now - this.tree.updatedAt > TREE_TTL_MS) this.updateTree(now)

    for (const conn of frame.conns) {
      if (LOOPBACK.test(conn.remoteAddress) || LOOPBACK.test(conn.localAddress)) continue
      const pid = conn.pid
      const local = conn.localAddress + ':' + conn.localPort
      const remote = conn.remoteAddress + ':' + conn.remotePort
      const key = pid + '|' + local + '|' + remote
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
    for (const [key, task] of this.tasks) {
      if (now - task.lastSeen > TASKS_TTL_MS) this.tasks.delete(key)
    }

    this.historySystem.push(round(this.systemDownBps))
    this.historySystemUp.push(round(this.systemUpBps))
    this.historyTree.push(round(this.treeDownBps))
    this.historyTreeUp.push(round(this.treeUpBps))
    if (this.historySystem.length > HISTORY_LEN) this.historySystem.shift()
    if (this.historySystemUp.length > HISTORY_LEN) this.historySystemUp.shift()
    if (this.historyTree.length > HISTORY_LEN) this.historyTree.shift()
    if (this.historyTreeUp.length > HISTORY_LEN) this.historyTreeUp.shift()
  }

  async sample() {
    this.checkHealth()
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
        reason: 'windows-tree-approx-from-process-io',
      },
      backend: {
        name: 'powershell',
        ok: this.child !== null && now - this.lastFrameAt < SAMPLE_MS * 5,
        restarts: this.restarts,
        lastFrameAgeMs: this.lastFrameAt === 0 ? null : now - this.lastFrameAt,
      },
      tree: {
        rootPid: this.tree.rootPid,
        rootName: this.tree.rootName,
        processes: this.tree.pids.size,
        bps: round(this.treeUpBps + this.treeDownBps),
        upBps: round(this.treeUpBps),
        downBps: round(this.treeDownBps),
        totalBytes: round(this.treeUpTotal + this.treeDownTotal),
        upTotalBytes: round(this.treeUpTotal),
        downTotalBytes: round(this.treeDownTotal),
        supported: true,
        approx: true,
      },
      system: {
        bps: round(this.systemBps),
        upBps: round(this.systemUpBps),
        downBps: round(this.systemDownBps),
        totalBytes: round(this.systemUpTotal + this.systemDownTotal),
        upTotalBytes: round(this.systemUpTotal),
        downTotalBytes: round(this.systemDownTotal),
        interfaces: this.ifaceRows,
      },
      tasks,
      history: {
        tree: this.historyTree,
        treeUp: this.historyTreeUp,
        system: this.historySystem,
        systemUp: this.historySystemUp,
      },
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
