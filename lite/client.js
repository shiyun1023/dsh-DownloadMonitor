/**
 * Lite Client: one floating card with the DSH tree upload/download rates.
 *
 * It intentionally contains no sidebar tab, no panel, no history chart and no
 * settings UI. The card is draggable and remembers its position.
 *
 * AI-GENERATED: this file was produced with AI assistance (DeepSeek Harness).
 */
window.__ModuleLoader__.load({
  id: 'dsh-download-monitor-lite',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useRef, useState, useSyncExternalStore } = React

    const NS = 'downloadMonitorLite'
    const STORAGE_KEY = 'dsh.download-monitor-lite.position.v1'
    const POLL_MS = 1000

    const LOCALE = {
      zh: {
        meta: {
          title: 'DSH 上下行（精简版）',
          description: '（AI 生成）只显示 DSH 进程树上行/下行速度的悬浮卡片，无侧边栏、无面板、无设置。',
        },
        title: 'DSH 上下行',
        down: '↓ 下行',
        up: '↑ 上行',
        unavailable: '数据不可用',
        approxHint: 'Windows：进程磁盘 I/O 近似值；真实网速请看完整版的「整机」范围。',
      },
      en: {
        meta: {
          title: 'DSH up/down (lite)',
          description: '(AI-generated) Floating card with DSH-tree upload/download rates only; no sidebar, panel or settings.',
        },
        title: 'DSH up / down',
        down: '↓ down',
        up: '↑ up',
        unavailable: 'No data',
        approxHint: 'Windows: approximate from process disk I/O; use the full bundle\'s machine scope for real network speed.',
      },
    }

    function fmt(bps) {
      if (!Number.isFinite(bps) || bps <= 0) return '0 B/s'
      if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`
      if (bps >= 1024) return `${(bps / 1024).toFixed(1)} KB/s`
      return `${Math.round(bps)} B/s`
    }

    function loadPosition() {
      try {
        const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
        if (value !== null && Number.isFinite(value.x) && Number.isFinite(value.y)) return value
      } catch {
        /* ignore */
      }
      return null
    }

    function createStore() {
      let state = { snapshot: null, error: null }
      const listeners = new Set()
      let timer = null
      const emit = () => listeners.forEach((listener) => listener())
      const poll = async () => {
        try {
          const response = await fetch(new URL('api/download-monitor-lite/snapshot', document.baseURI), {
            cache: 'no-store',
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          state = { snapshot: await response.json(), error: null }
        } catch (error) {
          state = { ...state, error: String(error?.message ?? error) }
        }
        emit()
      }
      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        getSnapshot: () => state,
        start() {
          poll()
          timer = setInterval(poll, POLL_MS)
        },
        stop() {
          if (timer !== null) clearInterval(timer)
          timer = null
        },
      }
    }

    const CSS = `
.dlm-lite{position:fixed;z-index:80;right:22px;bottom:22px;min-width:178px;padding:11px 13px 10px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-elevated) 94%,transparent);color:var(--dsw-alias-text-primary);border:1px solid color-mix(in srgb,var(--dsw-alias-text-primary) 12%,transparent);box-shadow:0 10px 28px rgba(0,0,0,.22);backdrop-filter:blur(14px);font:12px/1.4 var(--dsw-font-sans,system-ui,sans-serif);cursor:grab;user-select:none}
.dlm-lite[data-dragging]{cursor:grabbing}
.dlm-lite-head{display:flex;align-items:center;gap:7px;font-weight:650;font-size:12px;margin-bottom:6px}
.dlm-lite-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}
.dlm-lite-row{display:flex;align-items:baseline;justify-content:space-between;gap:18px;font-variant-numeric:tabular-nums}
.dlm-lite-label{font-size:11px;color:var(--dsw-alias-text-secondary)}
.dlm-lite-down{font-size:16px;font-weight:650;color:var(--dsw-alias-brand-primary)}
.dlm-lite-up{font-size:16px;font-weight:650;color:var(--dsw-alias-state-success-primary)}
.dlm-lite-foot{font-size:10px;color:var(--dsw-alias-text-secondary);margin-top:4px}
`

    function LiteCard({ store, t }) {
      const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
      const [pos, setPos] = useState(loadPosition)
      const [dragging, setDragging] = useState(false)
      const dragRef = useRef(null)
      const nodeRef = useRef(null)
      const snapshot = state.snapshot
      const down = snapshot?.tree?.downBps ?? snapshot?.tree?.bps ?? 0
      const up = snapshot?.tree?.upBps ?? 0
      const approx = snapshot?.tree?.approx === true

      const onPointerDown = (event) => {
        if (event.button !== 0) return
        const node = nodeRef.current
        if (node === null) return
        const rect = node.getBoundingClientRect()
        dragRef.current = { startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top }
        setDragging(true)
        event.preventDefault()
        const onMove = (moveEvent) => {
          const drag = dragRef.current
          if (drag === null) return
          const next = {
            x: Math.max(0, Math.min(window.innerWidth - rect.width, drag.left + moveEvent.clientX - drag.startX)),
            y: Math.max(0, Math.min(window.innerHeight - rect.height, drag.top + moveEvent.clientY - drag.startY)),
          }
          setPos(next)
        }
        const onEnd = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onEnd)
          dragRef.current = null
          setDragging(false)
          setPos((current) => {
            if (current !== null) {
              try {
                window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
              } catch {
                /* ignore */
              }
            }
            return current
          })
        }
        window.addEventListener('pointermove', onMove, { passive: true })
        window.addEventListener('pointerup', onEnd)
      }

      const style = pos === null ? undefined : { left: `${pos.x}px`, top: `${pos.y}px`, right: 'auto', bottom: 'auto' }
      return h(
        'section',
        {
          ref: nodeRef,
          className: 'dlm-lite',
          'data-dragging': dragging ? '' : undefined,
          style,
          onPointerDown,
          'aria-label': t('title'),
        },
        h('style', null, CSS),
        h(
          'div',
          { className: 'dlm-lite-head' },
          h('span', { className: 'dlm-lite-dot' }),
          h('span', null, t('title')),
          h('span', { className: 'dlm-lite-grow', style: { flex: 1 } }),
          approx
            ? h('span', { className: 'dlm-lite-label', title: t('approxHint') }, '≈')
            : null,
        ),
        h(
          'div',
          { className: 'dlm-lite-row' },
          h('span', { className: 'dlm-lite-label' }, t('down')),
          h('span', { className: 'dlm-lite-down' }, fmt(down)),
        ),
        h(
          'div',
          { className: 'dlm-lite-row' },
          h('span', { className: 'dlm-lite-label' }, t('up')),
          h('span', { className: 'dlm-lite-up' }, fmt(up)),
        ),
        state.error !== null ? h('div', { className: 'dlm-lite-foot' }, t('unavailable')) : null,
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, LOCALE), 'download-monitor-lite: locale')
      const t = ctx.locale.bind(NS)
      const store = createStore()
      ctx.effect(() => {
        store.start()
        return () => store.stop()
      }, 'download-monitor-lite: polling')
      ctx.effect(
        () =>
          ctx.slots.inject('shell.overlay', () =>
            ctx.slots.register(
              {
                name: 'shell.overlay',
                id: 'download-monitor-lite.card',
                order: 91,
                locale: NS,
                inject: () => ({ store, t }),
              },
              LiteCard,
            ),
          ),
        'download-monitor-lite: floating card',
      )
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
