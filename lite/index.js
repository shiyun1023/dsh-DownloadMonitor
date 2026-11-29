/**
 * Host half of the lite download monitor bundle.
 *
 * Serves one JSON snapshot at `/api/download-monitor-lite/snapshot`. The lite
 * Client only renders a floating card with the DSH tree upload/download rates;
 * no sidebar, no panel and no settings are registered.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
import { createSampler as createLinuxSampler } from './lib/linux.js'
import { createSampler as createWindowsSampler } from './lib/windows.js'

const SAMPLE_MS = 1000
const ROUTE_PATH = '/api/download-monitor-lite/snapshot'

function unsupported(reason) {
  const startedAt = Date.now()
  return {
    sample() {},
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

export function createSampler() {
  if (process.platform === 'linux') return createLinuxSampler()
  if (process.platform === 'win32') return createWindowsSampler()
  return unsupported(`unsupported-platform:${process.platform}`)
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
  }, 'download-monitor-lite: one-second sampler')

  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: ROUTE_PATH,
        methods: ['GET', 'HEAD'],
        requestBody: 'buffered',
        fetch: () =>
          new Response(JSON.stringify(sampler.snapshot()), {
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
            },
          }),
      }),
    'download-monitor-lite: snapshot route',
  )
}
