/**
 * Host half of the download monitor bundle.
 *
 * The bundle contains one platform-independent Host entry (this file), one
 * Client module, and two samplers:
 *
 *  - `lib/linux.js`  – `/proc` + `ss` based sampling (Arch, Ubuntu, …);
 *  - `lib/windows.js` – PowerShell/CIM based sampling.
 *
 * Every sampler exposes the same contract: `sample()` (periodic, may be a
 * no-op), `snapshot()` (the JSON served to the Client) and optional
 * `dispose()`. The Client only speaks the snapshot JSON shape.
 *
 * The Host serves one read-only JSON snapshot at
 * `/api/download-monitor/snapshot`. It never initiates a download itself.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import { createSampler as createLinuxSampler } from './lib/linux.js'
import { createSampler as createWindowsSampler } from './lib/windows.js'

const SAMPLE_MS = 1000
const ROUTE_PATH = '/api/download-monitor/snapshot'

/** Fallback for platforms without a sampler: keeps the route and UI alive. */
function createUnsupportedSampler(reason) {
  const startedAt = Date.now()
  return {
    async sample() {},
    dispose() {},
    snapshot() {
      return {
        ok: true,
        version: 1,
        now: Date.now(),
        startedAt,
        sampleMs: SAMPLE_MS,
        platform: process.platform,
        support: { tree: false, perConnectionBytes: false, reason },
        tree: {
          rootPid: 0,
          rootName: '',
          processes: 0,
          bps: null,
          upBps: 0,
          downBps: null,
          totalBytes: null,
          upTotalBytes: null,
          downTotalBytes: null,
          supported: false,
          approx: false,
        },
        system: {
          bps: 0,
          upBps: 0,
          downBps: 0,
          totalBytes: 0,
          upTotalBytes: 0,
          downTotalBytes: 0,
          interfaces: [],
        },
        tasks: [],
        history: { tree: [], treeUp: [], system: [], systemUp: [] },
        error: reason,
      }
    },
  }
}

/** Pick the sampler for the platform this Host is running on. */
export function createSampler() {
  if (process.platform === 'linux') return createLinuxSampler()
  if (process.platform === 'win32') return createWindowsSampler()
  return createUnsupportedSampler(`unsupported-platform:${process.platform}`)
}

export const inject = ['connection']

export function apply(ctx) {
  const sampler = createSampler()

  ctx.effect(() => {
    let stopped = false
    let timer = null
    const tick = async () => {
      if (stopped) return
      try {
        await sampler.sample()
      } catch (error) {
        sampler.lastError = String(error?.message ?? error)
      }
      if (!stopped) timer = setTimeout(tick, SAMPLE_MS)
    }
    timer = setTimeout(tick, 0)
    return () => {
      stopped = true
      if (timer !== null) clearTimeout(timer)
      sampler.dispose?.()
    }
  }, 'download-monitor: one-second sampler')

  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: ROUTE_PATH,
        methods: ['GET', 'HEAD'],
        requestBody: 'buffered',
        fetch: () => {
          return new Response(JSON.stringify(sampler.snapshot()), {
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
            },
          })
        },
      }),
    'download-monitor: snapshot fetch route',
  )
}
