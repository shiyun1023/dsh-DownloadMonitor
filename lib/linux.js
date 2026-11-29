/**
 * Linux (Arch and other /proc-based distributions) sampler.
 *
 * Reads `/proc/net/dev` for whole-machine receive speed, the process table for
 * the DSH tree, and `ss -H -tinp` for per-socket `bytes_received`. Everything is
 * local, read-only sampling: this module never starts a download.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import { execFile } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const SAMPLE_MS = 1000
const HISTORY_LEN = 120
const TASKS_TTL_MS = 8000
const TREE_TTL_MS = 2000
const MIN_TASK_BYTES = 32 * 1024
const MIN_TASK_BPS = 8 * 1024
const MAX_TASKS = 40

/** Interfaces that do not represent the physical link (loopback, TUN, bridges...). */
const VIRTUAL_IFACE = /^(lo|meta|tun\d*|tap\d*|wg\d*|docker|veth|br-|virbr|vmnet|dummy|zt)/i

function round(value) {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value)
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

/** Parse one socket address column such as `192.168.1.2%wlan0:443` or `[::1]:80`. */
function splitAddress(value) {
  const match = /^\[(.*)\]:(\d+)$/.exec(value) ?? /^(.*):(\d+)$/.exec(value)
  if (match === null) return { host: value, port: '' }
  return { host: match[1].replace(/%.*$/, ''), port: match[2] }
}

function isLoopback(host) {
  if (host === '' || host === '*' || host === '0.0.0.0' || host === '::') return true
  if (host === '::1' || host === 'localhost') return true
  if (host.startsWith('127.')) return true
  if (host.startsWith('::ffff:127.')) return true
  return false
}

/** Full process table as pid -> { ppid, comm }. Missing processes are skipped. */
function readProcessTable() {
  const table = new Map()
  let entries
  try {
    entries = readdirSync('/proc')
  } catch {
    return table
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue
    const pid = Number(entry)
    const stat = readText(`/proc/${pid}/stat`)
    const close = stat.lastIndexOf(')')
    const open = stat.indexOf('(')
    if (close < 0 || open < 0) continue
    const comm = stat.slice(open + 1, close)
    const fields = stat.slice(close + 2).split(' ')
    const ppid = Number(fields[1])
    if (!Number.isFinite(ppid)) continue
    table.set(pid, { ppid, comm })
  }
  return table
}

function commandLineOf(pid) {
  return readText(`/proc/${pid}/cmdline`).replace(/\0/g, ' ').trim()
}

function looksLikeHarness(entry, pid) {
  if (/deepseek|electron|dsh/i.test(entry.comm)) return true
  const line = commandLineOf(pid)
  return /deepseek-harness|dsh-desktop-host|resources\/app\/dsh/i.test(line)
}

function readInterfaceCounters() {
  const text = readText('/proc/net/dev')
  const rows = []
  for (const line of text.split('\n').slice(2)) {
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const name = line.slice(0, colon).trim()
    if (name === '') continue
    const numbers = line
      .slice(colon + 1)
      .trim()
      .split(/\s+/)
      .map(Number)
    if (numbers.length < 9 || !Number.isFinite(numbers[0])) continue
    rows.push({ name, rx: numbers[0], tx: numbers[8] })
  }
  return rows
}

/**
 * Parse `ss -H -tinp` output. Each ESTAB entry is a two-line block: the socket
 * header and a `tcp_info` detail line carrying `bytes_received`.
 */
function parseSockets(stdout) {
  const sockets = []
  let current = null
  const close = () => {
    if (current !== null) {
      sockets.push(current)
      current = null
    }
  }
  for (const line of stdout.split('\n')) {
    if (line.trim() === '') continue
    if (/^\s/.test(line)) {
      if (current !== null) {
        const down = /bytes_received:(\d+)/.exec(line)
        if (down !== null) current.bytes = Number(down[1])
        const up = /bytes_acked:(\d+)/.exec(line)
        if (up !== null) current.upBytes = Number(up[1])
        close()
      }
      continue
    }
    close()
    const columns = line.trim().split(/\s+/)
    if (columns.length < 5) continue
    const processes = []
    for (const match of line.matchAll(/\(\("([^"]+)",pid=(\d+)/g)) {
      processes.push({ name: match[1], pid: Number(match[2]) })
    }
    current = {
      state: columns[0],
      local: columns[3],
      peer: columns[4],
      processes,
      bytes: 0,
      upBytes: 0,
    }
  }
  close()
  return sockets.filter((socket) => socket.state === 'ESTAB')
}

class Sampler {
  constructor() {
    this.lastAt = 0
    this.startedAt = Date.now()
    this.prevIfaces = new Map()
    this.prevSockets = new Map()
    this.tasks = new Map()
    /* The DSH host itself streams model output; those sockets are marked
       internal and left out of the tree totals so chatting is not shown as a
       download. System interface counters still include them. */
    this.selfPid = process.pid
    this.scopeMarker = `/dsh-subprocess-${process.pid}-`
    /* A socket that stopped appearing in `ss` is gone: hide its task promptly
       instead of showing a stale speed while the smoothed value decays. */
    this.taskVisibleMs = 1500
    this.nameCache = new Map()
    this.tree = { rootPid: 0, rootName: '', pids: new Set(), at: 0 }
    this.ssError = null
    this.lastError = null
    this.treeBps = 0
    this.treeUpBps = 0
    this.treeDownBps = 0
    this.systemBps = 0
    this.systemUpBps = 0
    this.systemDownBps = 0
    this.treeTotal = 0
    this.treeUpTotal = 0
    this.treeDownTotal = 0
    this.systemTotal = 0
    this.systemUpTotal = 0
    this.systemDownTotal = 0
    this.historyTree = []
    this.historyTreeUp = []
    this.historySystem = []
    this.historySystemUp = []
    this.rcharPrev = { at: 0, total: 0, up: 0 }
    this.ifaceRows = []
  }

  /** Resolve the DSH desktop root process and every descendant, reusing a 2 s cache. */
  refreshTree(now) {
    if (now - this.tree.at < TREE_TTL_MS && this.tree.pids.size > 0) return
    const table = readProcessTable()
    if (table.size === 0) return
    const chain = []
    const seen = new Set()
    let cursor = process.pid
    while (cursor > 1 && !seen.has(cursor)) {
      seen.add(cursor)
      const entry = table.get(cursor)
      if (entry === undefined) break
      const systemManager = /^(systemd|init)$/i.test(entry.comm)
      if (!systemManager) chain.push({ pid: cursor, ...entry })
      if (systemManager) break
      cursor = entry.ppid
    }
    let root = chain.length > 0 ? chain[chain.length - 1] : undefined
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      const candidate = chain[index]
      if (looksLikeHarness(candidate, candidate.pid)) {
        root = candidate
        break
      }
    }
    if (root === undefined) return
    const children = new Map()
    for (const [pid, info] of table) {
      if (!children.has(info.ppid)) children.set(info.ppid, [])
      children.get(info.ppid).push(pid)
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
    // Tool, job and subagent commands run in `systemd-run --scope` cgroups
    // (`dsh-subprocess-<host>-<hash>.scope`). They stay DSH's children by
    // cgroup even after a double fork reparents them away from the process
    // tree, so add every process whose cgroup carries this host's marker.
    for (const pid of table.keys()) {
      if (pids.has(pid)) continue
      const cgroup = readText(`/proc/${pid}/cgroup`)
      if (cgroup.includes(this.scopeMarker)) pids.add(pid)
    }
    this.tree = { rootPid: root.pid, rootName: root.comm, pids, at: now }
  }

  /** Friendly process label: basename of argv[0], with a few product names. */
  processName(pid) {
    const cached = this.nameCache.get(pid)
    if (cached !== undefined) return cached
    let name = ''
    const line = readText(`/proc/${pid}/cmdline`).replace(/\0$/, '')
    if (line !== '') {
      const first = line.split('\0')[0]
      const base = first.slice(first.lastIndexOf('/') + 1)
      if (base === 'node' && line.includes('dsh-desktop-host')) name = 'dsh-host'
      else if (base.length <= 40 && !base.includes(' ')) name = base
    }
    if (name === '') {
      const stat = readText(`/proc/${pid}/stat`)
      const open = stat.indexOf('(')
      const close = stat.lastIndexOf(')')
      if (open >= 0 && close > open) name = stat.slice(open + 1, close)
    }
    this.nameCache.set(pid, name)
    return name
  }

  /** Sum of read/write syscall counters across the tree, used only when `ss` is unavailable. */
  readTreeRchar() {
    let total = 0
    let up = 0
    for (const pid of this.tree.pids) {
      if (pid === this.selfPid) continue
      const io = readText(`/proc/${pid}/io`)
      const down = /^rchar:\s*(\d+)/m.exec(io)
      if (down !== null) total += Number(down[1])
      const sent = /^wchar:\s*(\d+)/m.exec(io)
      if (sent !== null) up += Number(sent[1])
    }
    return { down: total, up }
  }

  async sample() {
    const now = Date.now()
    const dt = this.lastAt === 0 ? 0 : Math.max(0.2, (now - this.lastAt) / 1000)
    this.lastAt = now
    this.refreshTree(now)

    // Whole-machine receive speed from the physical interfaces.
    const rows = readInterfaceCounters()
    let rxDelta = 0
    let txDelta = 0
    const nextIfaces = new Map()
    const interfaceRows = []
    for (const row of rows) {
      const previous = this.prevIfaces.get(row.name)
      nextIfaces.set(row.name, { rx: row.rx, tx: row.tx })
      if (VIRTUAL_IFACE.test(row.name)) continue
      const rx = previous === undefined ? 0 : Math.max(0, row.rx - previous.rx)
      const tx = previous === undefined ? 0 : Math.max(0, row.tx - previous.tx)
      rxDelta += rx
      txDelta += tx
      interfaceRows.push({
        name: row.name,
        bps: dt > 0 ? round(rx / dt) : 0,
        downBps: dt > 0 ? round(rx / dt) : 0,
        upBps: dt > 0 ? round(tx / dt) : 0,
      })
    }
    this.prevIfaces = nextIfaces
    this.ifaceRows = interfaceRows
    this.systemDownBps = dt > 0 ? rxDelta / dt : 0
    this.systemUpBps = dt > 0 ? txDelta / dt : 0
    this.systemBps = this.systemDownBps
    this.systemDownTotal += rxDelta
    this.systemUpTotal += txDelta
    this.systemTotal += rxDelta + txDelta

    // Per-connection receive bytes from ss, grouped into live download tasks.
    let stdout = null
    try {
      const result = await execFileAsync('ss', ['-H', '-tinp'], {
        timeout: 3000,
        maxBuffer: 8 * 1024 * 1024,
      })
      stdout = typeof result.stdout === 'string' ? result.stdout : String(result.stdout)
      this.ssError = null
    } catch (error) {
      this.ssError = error?.code === 'ENOENT' ? 'ss-unavailable' : 'ss-failed'
      this.lastError = String(error?.message ?? error)
    }

    if (stdout !== null) {
      let treeDownDelta = 0
      let treeUpDelta = 0
      const nextSockets = new Map()
      for (const socket of parseSockets(stdout)) {
        const peer = splitAddress(socket.peer)
        const local = splitAddress(socket.local)
        if (isLoopback(peer.host) || isLoopback(local.host)) continue
        const processes = socket.processes
        const pid = processes.length > 0 ? processes[0].pid : 0
        const proc = pid > 0 ? this.processName(pid) : ''
        const inTree = processes.some((entry) => this.tree.pids.has(entry.pid))
        const internal = processes.some((entry) => entry.pid === this.selfPid)
        const key = `${pid}|${socket.local}|${socket.peer}`
        const previous = this.prevSockets.get(key)
        const down = previous === undefined ? 0 : Math.max(0, socket.bytes - previous.bytes)
        const up = previous === undefined ? 0 : Math.max(0, socket.upBytes - previous.upBytes)
        const instant = dt > 0 ? down / dt : 0
        const instantUp = dt > 0 ? up / dt : 0
        nextSockets.set(key, { bytes: socket.bytes, upBytes: socket.upBytes })
        if (inTree && !internal) {
          treeDownDelta += down
          treeUpDelta += up
        }

        const existing = this.tasks.get(key)
        const bps = existing === undefined ? instant : existing.bps * 0.55 + instant * 0.45
        const upBps = existing === undefined ? instantUp : (existing.upBps ?? 0) * 0.55 + instantUp * 0.45
        this.tasks.set(key, {
          key,
          pid,
          proc,
          local: socket.local,
          remote: socket.peer,
          tree: inTree && !internal,
          internal,
          bytes: socket.bytes,
          upBytes: socket.upBytes,
          bps,
          upBps,
          firstSeen: existing === undefined ? now : existing.firstSeen,
          lastSeen: now,
          lastGrowth: down + up > 0 ? now : (existing?.lastGrowth ?? 0),
        })
      }
      this.prevSockets = nextSockets
      this.treeDownTotal += treeDownDelta
      this.treeUpTotal += treeUpDelta
      this.treeTotal += treeDownDelta + treeUpDelta
      this.treeDownBps = dt > 0 ? treeDownDelta / dt : 0
      this.treeUpBps = dt > 0 ? treeUpDelta / dt : 0
      this.treeBps = this.treeDownBps + this.treeUpBps
    } else {
      // `ss` is missing: approximate the tree speed from read syscall counters.
      const counters = this.readTreeRchar()
      const previous = this.rcharPrev
      const down = previous.at === 0 ? 0 : Math.max(0, counters.down - previous.total)
      const up = previous.at === 0 ? 0 : Math.max(0, counters.up - (previous.up ?? 0))
      this.rcharPrev = { at: now, total: counters.down, up: counters.up }
      this.treeDownBps = dt > 0 ? down / dt : 0
      this.treeUpBps = dt > 0 ? up / dt : 0
      this.treeBps = this.treeDownBps + this.treeUpBps
      this.treeDownTotal += down
      this.treeUpTotal += up
      this.treeTotal += down + up
    }

    for (const [key, task] of this.tasks) {
      if (now - task.lastSeen > TASKS_TTL_MS) this.tasks.delete(key)
    }

    this.historyTree.push(round(this.treeDownBps))
    this.historyTreeUp.push(round(this.treeUpBps))
    this.historySystem.push(round(this.systemDownBps))
    this.historySystemUp.push(round(this.systemUpBps))
    if (this.historyTree.length > HISTORY_LEN) this.historyTree.shift()
    if (this.historyTreeUp.length > HISTORY_LEN) this.historyTreeUp.shift()
    if (this.historySystem.length > HISTORY_LEN) this.historySystem.shift()
    if (this.historySystemUp.length > HISTORY_LEN) this.historySystemUp.shift()
  }

  snapshot() {
    const cutoff = Date.now() - this.taskVisibleMs
    const tasks = [...this.tasks.values()]
      .filter((task) => task.pid > 0)
      .filter((task) => task.lastSeen >= cutoff)
      .filter((task) => task.lastGrowth >= Date.now() - 2500)
      .filter((task) => task.bytes >= MIN_TASK_BYTES || task.bps >= MIN_TASK_BPS)
      .sort(
        (left, right) =>
          Number(right.tree) - Number(left.tree) ||
          Number(left.internal) - Number(right.internal) ||
          right.bps - left.bps,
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
        bytes: task.bytes,
        bps: round(task.bps),
        upBytes: task.upBytes ?? null,
        upBps: round(task.upBps ?? 0),
        ageMs: Date.now() - task.firstSeen,
      }))
    return {
      ok: true,
      version: 1,
      now: Date.now(),
      startedAt: this.startedAt,
      sampleMs: SAMPLE_MS,
      platform: 'linux',
      support: { tree: true, perConnectionBytes: true },
      ss: { ok: this.ssError === null, reason: this.ssError },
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
        /* True when `ss` is missing and the tree speed comes from read counters. */
        approx: this.ssError !== null,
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
}

/** Create one Linux sampler instance (see `snapshot()` for the wire shape). */
export function createSampler() {
  return new Sampler()
}
