/**
 * Client half of the download monitor bundle.
 *
 * Renders two surfaces from one shared store:
 *  - a floating card in `shell.overlay` that appears while a download is active;
 *  - a `downloads` tab type in the right sidebar with the full breakdown and
 *    fine-grained display settings (persisted in localStorage).
 *
 * All numbers come from the Host snapshot route; this module only renders.
 */
window.__ModuleLoader__.load({
  id: 'dsh-download-monitor',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState, useSyncExternalStore } = React

    const NS = 'downloadMonitor'
    const TAB_ID = 'dsh-download-monitor'
    const TAB_KIND = 'downloads'
    const STORAGE_KEY = 'dsh.download-monitor.settings.v1'

    const DEFAULTS = {
      enabled: true,
      autoShow: true,
      alwaysShow: false,
      scope: 'dsh',
      position: 'center',
      customPosition: null,
      thresholdKBps: 128,
      showDelayMs: 600,
      hideDelayMs: 2500,
      pollMs: 1000,
      historySeconds: 60,
      maxTasks: 6,
      units: 'auto',
      showTasks: true,
      showSparkline: true,
      showSystemSpeed: true,
      showInternal: false,
      triggerOnTasks: true,
    }

    const SCENES = [
      { value: 'dsh', labelKey: 'scope.dsh' },
      { value: 'system', labelKey: 'scope.system' },
      { value: 'both', labelKey: 'scope.both' },
    ]

    const LOCALE = {
      zh: {
        'meta.title': '下载监控',
        'meta.description':
          '在界面右侧实时显示 DeepSeek Harness 与整机的下载速度、活动连接和累计下载量。',
        'card.title': '下载监控',
        'card.idle': '空闲',
        'card.live': '下载中',
        'card.open': '打开完整面板',
        'card.settings': '显示设置',
        'card.close': '本次不再弹出',
        'card.tree': 'DSH',
        'card.system': '整机',
        'card.episode': '本次',
        'card.average': '平均',
        'card.connections': '个连接',
        'card.connecting': '正在采集…',
        'panel.title': '下载监控',
        'panel.subtitle': '按秒采样本机网络接收速度与活动连接，不发起任何下载。',
        'panel.speed': '当前下载速度',
        'panel.downSpeed': '当前下行速度',
        'panel.upSpeed': '当前上行速度',
        'panel.treeDown': 'DSH 下行',
        'panel.treeUp': 'DSH 上行',
        'panel.systemDown': '整机下行',
        'panel.systemUp': '整机上行',
        'task.speedDownUp': '下行 / 上行',
        'speed.down': '↓ 下行',
        'speed.up': '↑ 上行',
        'panel.treeSpeed': 'DSH 进程树',
        'panel.systemSpeed': '整机网卡',
        'panel.episodeTotal': '本次累计',
        'panel.connections': '活动连接',
        'panel.processes': '进程树进程',
        'panel.sampleRate': '采样间隔',
        'panel.tasks': '活动连接',
        'panel.noTasks': '当前没有达到阈值的下载连接。',
        'panel.tasksNote':
          '连接数据来自 TCP 套接字，不含 QUIC/UDP；整机速度来自网卡计数。DSH 主进程自身的模型流式连接默认隐藏，但仍计入整机速度。',
        'panel.settings': '显示设置',
        'panel.limits': '说明：这里显示的是网络下载速度与已接收字节数，不是文件级百分比进度。',
        'panel.hostUnavailable': 'Host 采集不可用，请确认插件 Host 部分已启用。',
        'panel.ssUnavailable': '系统缺少 ss 命令，连接明细不可用，仅显示整机速度。',
        'panel.stale': '数据已停止更新',
        'panel.refresh': '刷新',
        'panel.scope': '监控范围',
        'scope.dsh': '仅 DSH',
        'scope.system': '整机',
        'scope.both': '两者',
        'panel.systemTotal': '整机累计接收',
        'settings.scope': '监控范围',
        'task.process': '进程',
        'task.remote': '远端',
        'task.speed': '速度',
        'card.more': '还有 {n} 条连接',
        'card.retry': '重试',
        'card.errorPrefix': '数据不可用',
        'panel.disabled': '监控已关闭；开启「启用监控」后恢复采样。',
        'panel.showCard': '显示悬浮卡片',
        'panel.approx': '（近似值）',
        'panel.treeUnsupported': '不可用',
        'panel.windowsNote':
          'Windows 的「仅 DSH」为近似值：取 DSH 进程树的进程 I/O 计数（下载落盘计为下行、上传读取计为上行，含磁盘 I/O），纯 socket 流式流量不计入；「整机」速度精确。',
        'panel.resetConfirm': '再点一次确认恢复默认',
        'panel.downloading': '下载中',
        'panel.idle': '空闲',
        'panel.guide.title': '下载监控',
        'panel.guide.description': '查看 DSH 进程树的下载/上传速度与活动连接',
        'settings.enabled': '启用监控',
        'settings.autoShow': '下载时自动弹出卡片',
        'settings.alwaysShow': '常驻显示卡片',
        'settings.triggerOnTasks': '有连接流量时也算活动',
        'settings.threshold': '触发阈值',
        'settings.showDelay': '弹出延迟',
        'settings.hideDelay': '空闲收起延迟',
        'settings.poll': '刷新间隔',
        'settings.history': '曲线时长',
        'settings.maxTasks': '卡片最多连接',
        'settings.units': '速度单位',
        'settings.showTasks': '显示连接列表',
        'settings.showSparkline': '显示速度曲线',
        'settings.showSystemSpeed': '显示整机速度',
        'settings.showInternal': '显示主进程连接（模型流式输出）',
        'settings.position': '卡片位置',
        'settings.reset': '恢复默认设置',
        'settings.hint': '设置保存在本机浏览器中，立即生效。',
        'position.top': '右上',
        'position.center': '右侧居中',
        'position.bottom': '右下',
        'position.custom': '自定义',
        'settings.dragHint': '拖动卡片顶部标题栏可移动位置，位置会自动保存；选回预设位置可复位。',
        'settings.resetPos': '重置卡片位置',
        'units.auto': '自动',
        'units.mbs': 'MB/s',
        'units.mbps': 'Mbps',
        'task.system': '系统进程',
        'task.downloaded': '已接收',
        'seconds': '秒',
        'time.minutes': '{m} 分 {s} 秒',
        'time.seconds': '{s} 秒',
      },
      en: {
        'meta.title': 'Download monitor',
        'meta.description':
          'Shows live download speed, active connections, and totals for DeepSeek Harness and the whole machine on the right side of the interface.',
        'card.title': 'Download monitor',
        'card.idle': 'Idle',
        'card.live': 'Downloading',
        'card.open': 'Open full panel',
        'card.settings': 'Display settings',
        'card.close': 'Hide until next download',
        'card.tree': 'DSH',
        'card.system': 'System',
        'card.episode': 'This download',
        'card.average': 'Avg',
        'card.connections': 'connections',
        'card.connecting': 'Sampling…',
        'panel.title': 'Download monitor',
        'panel.subtitle':
          'Samples local receive speed and active connections every second; it never starts a download.',
        'panel.speed': 'Current download speed',
        'panel.downSpeed': 'Current download speed',
        'panel.upSpeed': 'Current upload speed',
        'panel.treeDown': 'DSH download',
        'panel.treeUp': 'DSH upload',
        'panel.systemDown': 'Machine download',
        'panel.systemUp': 'Machine upload',
        'task.speedDownUp': 'Download / upload',
        'speed.down': '↓ down',
        'speed.up': '↑ up',
        'panel.treeSpeed': 'DSH process tree',
        'panel.systemSpeed': 'Physical interfaces',
        'panel.episodeTotal': 'This download',
        'panel.connections': 'Active connections',
        'panel.processes': 'Tree processes',
        'panel.sampleRate': 'Sample rate',
        'panel.tasks': 'Active connections',
        'panel.noTasks': 'No connection is above the reporting threshold right now.',
        'panel.tasksNote':
          'Connection rows come from TCP sockets and exclude QUIC/UDP; the machine total comes from interface counters. The Host\'s own model-stream sockets are hidden by default and still count in the machine total.',
        'panel.settings': 'Display settings',
        'panel.limits':
          'Note: these are network receive speeds and received byte counts, not per-file percentage progress.',
        'panel.hostUnavailable':
          'Host sampling is unavailable. Make sure the plugin Host half is enabled.',
        'panel.ssUnavailable': 'The `ss` command is missing, so connection rows are unavailable.',
        'panel.stale': 'Live updates stopped',
        'panel.refresh': 'Refresh',
        'panel.scope': 'Scope',
        'scope.dsh': 'DSH only',
        'scope.system': 'Machine',
        'scope.both': 'Both',
        'panel.systemTotal': 'Machine received',
        'settings.scope': 'Scope',
        'task.process': 'Process',
        'task.remote': 'Remote',
        'task.speed': 'Speed',
        'card.more': '{n} more connections',
        'card.retry': 'Retry',
        'card.errorPrefix': 'Data unavailable',
        'panel.disabled': 'Monitoring is off. Turn on Enable monitoring to resume sampling.',
        'panel.showCard': 'Show floating card',
        'panel.approx': ' (approximate)',
        'panel.treeUnsupported': 'Unavailable',
        'panel.windowsNote':
          'The DSH scope on Windows is approximate: it uses the tree processes\' I/O counters (writes count as download, reads as upload, disk I/O included); pure socket streaming is not counted. The machine-wide speed is exact.',
        'panel.resetConfirm': 'Click again to restore defaults',
        'panel.downloading': 'Downloading',
        'panel.idle': 'Idle',
        'panel.guide.title': 'Download monitor',
        'panel.guide.description': 'Live DSH tree download/upload speed and connections',
        'settings.enabled': 'Enable monitoring',
        'settings.autoShow': 'Show the card automatically while downloading',
        'settings.alwaysShow': 'Keep the card visible',
        'settings.triggerOnTasks': 'Treat connection traffic as activity',
        'settings.threshold': 'Trigger threshold',
        'settings.showDelay': 'Show delay',
        'settings.hideDelay': 'Idle hide delay',
        'settings.poll': 'Refresh interval',
        'settings.history': 'Chart window',
        'settings.maxTasks': 'Connections in the card',
        'settings.units': 'Speed unit',
        'settings.showTasks': 'Show connection list',
        'settings.showSparkline': 'Show speed chart',
        'settings.showSystemSpeed': 'Show machine speed',
        'settings.showInternal': 'Show Host model-stream connections',
        'settings.position': 'Card position',
        'settings.reset': 'Restore defaults',
        'settings.hint': 'Settings are stored in this browser and apply immediately.',
        'position.top': 'Top right',
        'position.center': 'Right center',
        'position.bottom': 'Bottom right',
        'position.custom': 'Custom',
        'settings.dragHint':
          'Drag the card header to move it; the position is saved and presets reset it.',
        'settings.resetPos': 'Reset card position',
        'units.auto': 'Auto',
        'units.mbs': 'MB/s',
        'units.mbps': 'Mbps',
        'task.system': 'System process',
        'task.downloaded': 'received',
        'seconds': 's',
        'time.minutes': '{m} min {s} s',
        'time.seconds': '{s} s',
      },
    }

    // ---------------------------------------------------------------- helpers

    function loadSettings() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (raw === null) return { ...DEFAULTS }
        const parsed = JSON.parse(raw)
        if (parsed === null || typeof parsed !== 'object') return { ...DEFAULTS }
        const migrated = { ...DEFAULTS, ...parsed }
        // v1.4.0 dropped the connection filter and made "DSH only" the default;
        // settings written by older builds still carry the filter key.
        if ('connectionFilter' in migrated) {
          delete migrated.connectionFilter
          migrated.scope = 'dsh'
        }
        return migrated
      } catch {
        return { ...DEFAULTS }
      }
    }

    function saveSettings(settings) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
      } catch {
        /* storage unavailable: settings stay in memory */
      }
    }

    function formatNumber(value) {
      if (!Number.isFinite(value) || value < 0) return '0'
      if (value >= 100) return String(Math.round(value))
      if (value >= 10) return value.toFixed(1).replace(/\.0$/, '')
      return value.toFixed(2).replace(/\.?0+$/, '')
    }

    function formatBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
      const units = ['B', 'KB', 'MB', 'GB', 'TB']
      let value = bytes
      let index = 0
      while (value >= 1024 && index < units.length - 1) {
        value /= 1024
        index += 1
      }
      return `${formatNumber(value)} ${units[index]}`
    }

    // Auto unit sticks across decimals: MB/s is kept until the value really
    // drops below 0.7 MB/s, instead of flapping MB/s <-> KB/s at the boundary.
    let autoSpeedUnit = 'KB'
    function autoUnitFor(bps) {
      const MIB = 1024 * 1024
      if (bps >= MIB * 1.25) autoSpeedUnit = 'MB'
      else if (bps < MIB * 0.7) autoSpeedUnit = bps < 768 ? 'B' : 'KB'
      return autoSpeedUnit
    }

    function formatSpeed(bps, units) {
      if (bps === null || bps === undefined) return '—'
      if (!Number.isFinite(bps) || bps <= 0) {
        if (units === 'mbps') return '0 Mbps'
        if (units === 'mbs') return '0 MB/s'
        return '0 ' + autoSpeedUnit + '/s'
      }
      if (units === 'mbps') return `${formatNumber((bps * 8) / 1e6)} Mbps`
      if (units === 'mbs') return `${formatNumber(bps / 1e6)} MB/s`
      const unit = autoUnitFor(bps)
      if (unit === 'MB') return `${formatNumber(bps / (1024 * 1024))} MB/s`
      if (unit === 'KB') return `${formatNumber(bps / 1024)} KB/s`
      return `${formatNumber(bps)} B/s`
    }

    function formatDuration(ms, t) {
      const seconds = Math.max(0, Math.round(ms / 1000))
      if (seconds < 60) return t('time.seconds', { s: String(seconds) })
      const minutes = Math.floor(seconds / 60)
      return t('time.minutes', { m: String(minutes), s: String(seconds % 60) })
    }

    function treeSupported(snapshot) {
      return snapshot === null || snapshot.support?.tree !== false
    }

    /** Windows cannot attribute bytes per process, so only the machine scope exists there. */
    function effectiveScope(snapshot, scope) {
      return treeSupported(snapshot) ? scope : 'system'
    }

    function rateOf(snapshot, scope) {
      if (snapshot === null) return { down: 0, up: 0 }
      const resolved = effectiveScope(snapshot, scope)
      const treeDown = snapshot.tree?.downBps ?? snapshot.tree?.bps ?? 0
      const treeUp = snapshot.tree?.upBps ?? 0
      const systemDown = snapshot.system?.downBps ?? snapshot.system?.bps ?? 0
      const systemUp = snapshot.system?.upBps ?? 0
      if (resolved === 'system') return { down: systemDown, up: systemUp }
      if (resolved === 'both') {
        return { down: Math.max(treeDown, systemDown), up: Math.max(treeUp, systemUp) }
      }
      return { down: treeDown, up: treeUp }
    }

    function speedOf(snapshot, scope) {
      const rate = rateOf(snapshot, scope)
      return rate.down + rate.up
    }

    function tasksOf(snapshot, scope, settings) {
      if (snapshot === null) return []
      const tasks = (snapshot.tasks ?? []).filter(
        (task) => task.internal !== true || settings?.showInternal === true,
      )
      if (scope === 'dsh') return tasks.filter((task) => task.tree)
      return tasks
    }

    function remoteLabel(value) {
      if (typeof value !== 'string' || value === '') return ''
      return value
    }

    // ------------------------------------------------------------------ store

    function createStore(t) {
      let settings = loadSettings()
      let lastSampleAt = 0
      let state = {
        snapshot: null,
        error: null,
        settings,
        visible: settings.alwaysShow === true && settings.enabled !== false,
        hovered: false,
        dismissed: false,
        panelOpen: false,
        activeSince: 0,
        lastActive: 0,
        episodeBytes: 0,
        episodeStartedAt: 0,
        displaySpeed: 0,
        panelAvailable: false,
      }
      const listeners = new Set()
      let stopped = true
      let timer = null

      const publish = (next) => {
        state = next
        for (const listener of listeners) listener()
      }
      const patch = (fields) => publish({ ...state, ...fields })

      async function refresh() {
        const url = new URL('api/download-monitor/snapshot', document.baseURI)
        const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const snapshot = await response.json()
        if (snapshot === null || snapshot.ok !== true) {
          throw new Error(snapshot?.error ?? snapshot?.message ?? 'unavailable')
        }
        applySnapshot(snapshot)
      }

      function applySnapshot(snapshot) {
        const now = Date.now()
        const previousSample = lastSampleAt === 0 ? now : lastSampleAt
        const deltaSeconds = Math.max(0.2, (now - previousSample) / 1000)
        lastSampleAt = now

        const current = state.settings
        const activeSpeed = speedOf(snapshot, current.scope)
        const previousShown = state.displaySpeed ?? 0
        const eased =
          activeSpeed > 0
            ? previousShown + (activeSpeed - previousShown) * 0.55
            : previousShown * 0.45
        const displaySpeed = eased < 64 ? 0 : eased
        const scopeTasks = tasksOf(snapshot, current.scope, current)
        const taskActive = scopeTasks.some(
          (task) => task.bps >= Math.max(8192, current.thresholdKBps * 512),
        )
        const active =
          activeSpeed >= current.thresholdKBps * 1024 || (current.triggerOnTasks && taskActive)

        let { activeSince, lastActive, dismissed, visible, episodeBytes, episodeStartedAt } = state
        if (active) {
          if (activeSince === 0) {
            activeSince = now
            dismissed = false
            episodeBytes = 0
            episodeStartedAt = now
          }
          lastActive = now
          episodeBytes += activeSpeed * deltaSeconds
        }

        if (!current.enabled) {
          visible = false
        } else if (current.alwaysShow) {
          visible = !dismissed
        } else if (active && current.autoShow) {
          if (activeSince !== 0 && !dismissed && now - activeSince >= current.showDelayMs) {
            visible = true
          }
        } else if (visible && now - lastActive >= current.hideDelayMs) {
          visible = false
          activeSince = 0
          dismissed = false
          episodeBytes = 0
          episodeStartedAt = 0
        }

        patch({
          snapshot,
          error: null,
          visible,
          dismissed,
          activeSince,
          lastActive,
          episodeBytes,
          episodeStartedAt,
          activeSpeed,
          displaySpeed,
        })
      }

      function schedule(delay) {
        if (stopped) return
        timer = window.setTimeout(loop, Math.max(250, delay))
      }

      async function loop() {
        if (stopped) return
        if (state.settings.enabled !== true) {
          if (state.visible === true) patch({ visible: false })
          schedule(state.settings.pollMs)
          return
        }
        const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
        if (!hidden) {
          try {
            await refresh()
          } catch (error) {
            patch({
              error: String(error?.message ?? error),
              ...(state.settings.alwaysShow === true && state.settings.enabled !== false
                ? { visible: true }
                : {}),
            })
          }
        }
        schedule(state.settings.pollMs)
      }

      const onVisibility = () => {
        if (document.visibilityState === 'visible' && !stopped) {
          refresh().catch((error) => patch({ error: String(error?.message ?? error) }))
        }
      }

      const store = {
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        getSnapshot() {
          return state
        },
        getDefaults() {
          return { ...DEFAULTS }
        },
        start() {
          if (!stopped) return
          stopped = false
          document.addEventListener('visibilitychange', onVisibility)
          schedule(50)
        },
        stop() {
          stopped = true
          if (timer !== null) window.clearTimeout(timer)
          timer = null
          document.removeEventListener('visibilitychange', onVisibility)
        },
        refresh() {
          refresh().catch((error) => patch({ error: String(error?.message ?? error) }))
        },
        dismiss() {
          patch({ visible: false, dismissed: true })
        },
        showCard() {
          patch({ dismissed: false, visible: state.settings.alwaysShow === true || state.lastActive > 0 })
        },
        setPanelOpen(open) {
          if (state.panelOpen === open) return
          patch({ panelOpen: open })
        },
        openPanel() {
          /* replaced by apply when the right sidebar service is available */
        },
        updateSettings(fields) {
          settings = { ...state.settings, ...fields }
          saveSettings(settings)
          const next = { ...state, settings }
          if (fields.enabled === false) next.visible = false
          if (fields.alwaysShow === true) {
            next.dismissed = false
            next.visible = next.enabled === true
          }
          publish(next)
        },
        resetSettings() {
          settings = { ...DEFAULTS }
          saveSettings(settings)
          publish({ ...state, settings, dismissed: false, visible: settings.alwaysShow === true })
        },
      }
      return store
    }

    // ------------------------------------------------------------- components

    const CSS = `
.dlm-card{user-select:none;-webkit-user-select:none;position:fixed;right:18px;z-index:70;box-sizing:border-box;width:326px;max-width:calc(100vw - 36px);padding:12px 12px 10px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary);box-shadow:0 14px 36px rgba(0,0,0,.22);font:inherit;font-size:12.5px;line-height:1.45;pointer-events:auto;display:flex;flex-direction:column;gap:8px;animation:dlm-pop .16s ease-out}
.dlm-card[data-pos=top]{top:76px}
.dlm-card[data-pos=center]{top:50%;transform:translateY(-50%)}
.dlm-card[data-pos=bottom]{bottom:96px}
.dlm-card-head{cursor:grab;-webkit-user-select:none;touch-action:none}
.dlm-grip{display:inline-flex;align-items:center;color:var(--dsw-alias-label-tertiary);opacity:.85;flex:none}
.dlm-card-head:active{cursor:grabbing}
.dlm-card[data-dragging]{opacity:.97}
.dlm-card[data-dragging] .dlm-card-head{cursor:grabbing}
@keyframes dlm-pop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
.dlm-card[data-pos=center]{animation:dlm-pop-center .16s ease-out}
@keyframes dlm-pop-center{from{opacity:0;transform:translateY(calc(-50% + 6px))}to{opacity:1;transform:translateY(-50%)}}
@media (prefers-reduced-motion:reduce){.dlm-card,.dlm-card[data-pos=center]{animation:none}}
.dlm-row{display:flex;align-items:center;gap:8px;min-width:0}
.dlm-grow{flex:1;min-width:0}
.dlm-title{display:flex;align-items:center;gap:6px;font-weight:600;font-size:12.5px;color:var(--dsw-alias-label-primary);white-space:nowrap}
.dlm-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-brand-primary);flex:none;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 22%,transparent)}
.dlm-dot[data-idle]{background:var(--dsw-alias-state-idle-primary);box-shadow:none}
.dlm-speed{font-variant-numeric:tabular-nums;font-weight:650;font-size:17px;letter-spacing:-.01em;color:var(--dsw-alias-brand-primary);white-space:nowrap}
.dlm-speed-pair{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
.dlm-speed[data-dir=up]{color:var(--dsw-alias-state-success-primary)}
.dlm-hero-pair{display:flex;align-items:flex-end;gap:26px;flex-wrap:wrap}
.dlm-stat dd .dlm-sub{font-size:11px}
.dlm-sub{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.dlm-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px;white-space:nowrap}
.dlm-icon{border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;width:24px;height:24px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;padding:0;flex:none}
.dlm-icon:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dlm-icon:focus-visible,.dlm-button:focus-visible,.dlm-seg button:focus-visible,.dlm-toggle:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dlm-button{border:.5px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:8px;height:26px;padding:0 10px;font:inherit;font-size:11.5px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.dlm-button:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dlm-button[data-primary]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent);border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,transparent);color:var(--dsw-alias-brand-primary)}
.dlm-button[data-primary]:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 24%,transparent)}
.dlm-livebar{position:relative;height:3px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent);overflow:hidden}
.dlm-livebar::after{content:"";position:absolute;inset:0 auto 0 0;width:38%;border-radius:999px;background:var(--dsw-alias-brand-primary);animation:dlm-slide 1.5s ease-in-out infinite}
@keyframes dlm-slide{0%{transform:translateX(-110%)}100%{transform:translateX(300%)}}
@media (prefers-reduced-motion:reduce){.dlm-livebar::after{animation:none;width:100%;opacity:.55}}
.dlm-spark{display:block;width:100%;height:46px;overflow:visible}
.dlm-legend{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dlm-legend-dot{width:6px;height:6px;border-radius:50%;flex:none}
.dlm-legend-dot[data-tone=dsh]{background:var(--dsw-alias-brand-primary)}
.dlm-legend-dot[data-tone=system]{background:var(--dsw-alias-state-success-primary)}
.dlm-status{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dlm-tasks{display:flex;flex-direction:column;gap:6px;max-height:190px;overflow:auto}
.dlm-task{border:.5px solid var(--dsw-alias-border-l1);border-radius:9px;padding:6px 8px;background:var(--dsw-alias-bg-layer-1);display:flex;flex-direction:column;gap:4px;min-width:0}
.dlm-task-main{display:flex;align-items:baseline;gap:8px;min-width:0}
.dlm-task-name{font-weight:550;font-size:12px;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:45%}
.dlm-task-remote{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
.dlm-task-speed{font-size:12px;font-weight:600;color:var(--dsw-alias-brand-primary);font-variant-numeric:tabular-nums;white-space:nowrap}
.dlm-meter{height:3px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.dlm-meter>i{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .3s ease}
.dlm-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dlm-empty{padding:10px 4px;color:var(--dsw-alias-label-secondary);font-size:12px}
.dlm-error{color:var(--dsw-alias-state-warn-primary);font-size:11.5px;overflow-wrap:anywhere}
.dlm-panel{height:100%;min-height:0;overflow:auto;box-sizing:border-box;padding:16px 18px 28px;display:flex;flex-direction:column;gap:16px;color:var(--dsw-alias-label-primary);font-size:12.5px;line-height:1.5}
.dlm-hero{border:.5px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.dlm-hero-top{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}
.dlm-hero-label{font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dlm-hero-speed{font-size:30px;font-weight:650;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--dsw-alias-brand-primary);line-height:1.1}
.dlm-hero-speed[data-dir=up]{color:var(--dsw-alias-state-success-primary)}
.dlm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.dlm-stat{border:.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:8px 10px;display:flex;flex-direction:column;gap:2px;min-width:0}
.dlm-stat dt{font-size:11px;color:var(--dsw-alias-label-secondary)}
.dlm-stat dd{margin:0;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.dlm-section-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);margin:0}
.dlm-section-note{font-size:11px;color:var(--dsw-alias-label-secondary);margin:0}
.dlm-card-section{border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;display:flex;flex-direction:column;gap:10px;min-width:0}
.dlm-table{display:flex;flex-direction:column;gap:4px}
.dlm-table-row{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) 74px;gap:8px;align-items:center;padding:6px 2px;border-bottom:.5px solid var(--dsw-alias-border-l1);font-size:12px;min-width:0}
.dlm-table-row:last-child{border-bottom:0}
.dlm-table-head{color:var(--dsw-alias-label-secondary);font-size:11px}
.dlm-cell-cut{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.dlm-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.dlm-seg{display:inline-flex;padding:2px;gap:2px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1);width:fit-content}
.dlm-seg button{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;height:24px;padding:0 10px;border-radius:7px;cursor:pointer;white-space:nowrap}
.dlm-seg button[aria-pressed=true]{background:var(--dsw-alias-bg-overlay,var(--dsw-alias-bg-base));color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.12)}
.dlm-field{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:28px}
.dlm-field-label{display:flex;flex-direction:column;gap:1px;min-width:0}
.dlm-field-label>span:first-child{font-size:12px;color:var(--dsw-alias-label-primary)}
.dlm-field-value{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dlm-field-control{display:flex;align-items:center;gap:8px;flex:none}
.dlm-toggle{width:34px;height:20px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);position:relative;cursor:pointer;padding:0;flex:none;transition:background .15s}
.dlm-toggle[aria-checked=true]{background:var(--dsw-alias-brand-primary);border-color:transparent}
.dlm-toggle>i{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-overlay,#fff);box-shadow:0 1px 2px rgba(0,0,0,.28);transition:transform .15s}
.dlm-toggle[aria-checked=true]>i{transform:translateX(14px)}
.dlm-range{width:118px;accent-color:var(--dsw-alias-brand-primary)}
.dlm-select{font:inherit;font-size:11.5px;height:26px;border-radius:7px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);padding:0 6px;max-width:150px}
.dlm-settings{display:flex;flex-direction:column;gap:2px}
.dlm-settings>.dlm-field{border-bottom:.5px solid var(--dsw-alias-border-l1);padding:5px 0}
.dlm-settings>.dlm-field:last-child{border-bottom:0}
.dlm-note{font-size:11px;color:var(--dsw-alias-label-secondary);display:flex;flex-direction:column;gap:4px;overflow-wrap:anywhere}
.dlm-banner{border:.5px solid color-mix(in srgb,var(--dsw-alias-state-warn-primary) 35%,transparent);border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 10%,transparent);padding:7px 9px;font-size:11.5px;color:var(--dsw-alias-state-warn-primary)}
`

    function StyleTag() {
      return h('style', null, CSS)
    }

    function CloseGlyph({ size = 14, className }) {
      return h(
        'svg',
        { className, width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('path', {
          d: 'M4 4l8 8M12 4l-8 8',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
        }),
      )
    }

    function GripGlyph({ size = 12, className }) {
      return h(
        'svg',
        { className, width: size, height: size, viewBox: '0 0 12 12', fill: 'currentColor', 'aria-hidden': true },
        [2, 6, 10].map((y) => h('circle', { key: `a${y}`, cx: 3.5, cy: y, r: 1.1 })),
        [2, 6, 10].map((y) => h('circle', { key: `b${y}`, cx: 8.5, cy: y, r: 1.1 })),
      )
    }

    function GearGlyph({ size = 14, className }) {
      return h(
        'svg',
        { className, width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 2.2, stroke: 'currentColor', strokeWidth: 1.5 }),
        h('path', {
          d: 'M8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M12.4 3.6l-1.2 1.2M4.8 11.2l-1.2 1.2',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
        }),
      )
    }

    function DownloadGlyph({ size = 18, className }) {
      return h(
        'svg',
        {
          className,
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': true,
        },
        h('path', {
          d: 'M12 4v9.2',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
        }),
        h('path', {
          d: 'm8 9.4 4 4 4-4',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M5.5 16.4v1.7c0 1.05.85 1.9 1.9 1.9h9.2c1.05 0 1.9-.85 1.9-1.9v-1.7',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
        }),
      )
    }

    function useStore(store) {
      return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    function Sparkline({ values, secondValues, height, colorA, colorB, showSecond }) {
      const gradientId = React.useId().replace(/[^a-zA-Z0-9_-]/g, '')
      const width = 280
      const data = Array.isArray(values) ? values : []
      const seriesA = data
      const seriesB = showSecond && Array.isArray(secondValues) ? secondValues : null
      const max = Math.max(1, ...seriesA, ...(seriesB ?? []))
      const build = (series, top) => {
        if (series.length === 0) return null
        const step = series.length === 1 ? width : width / (series.length - 1)
        const points = series.map((value, index) => {
          const x = index * step
          const y = height - 3 - (Math.max(0, value) / max) * (height - 8)
          return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        return {
          line: `M${points.join(' L')}`,
          area: `M0,${height} L${points.join(' L')} L${width},${height} Z`,
          top,
        }
      }
      const first = build(seriesA, 0)
      const second = seriesB === null ? null : build(seriesB, 1)
      return h(
        'svg',
        {
          className: 'dlm-spark',
          viewBox: `0 0 ${width} ${height}`,
          preserveAspectRatio: 'none',
          'aria-hidden': true,
        },
        h(
          'defs',
          null,
          h(
            'linearGradient',
            { id: gradientId, x1: '0', y1: '0', x2: '1', y2: '1' },
            h('stop', { offset: '0', stopColor: colorA, stopOpacity: '0.28' }),
            h('stop', { offset: '1', stopColor: colorA, stopOpacity: '0.02' }),
          ),
        ),
        second !== null
          ? h('path', { d: second.line, fill: 'none', stroke: colorB, strokeWidth: '1.4', opacity: '0.75', strokeLinejoin: 'round', strokeLinecap: 'round' })
          : null,
        first !== null
          ? h('path', { d: first.area, fill: `url(#${gradientId})`, stroke: 'none' })
          : null,
        first !== null
          ? h('path', { d: first.line, fill: 'none', stroke: colorA, strokeWidth: '1.6', strokeLinejoin: 'round', strokeLinecap: 'round' })
          : null,
      )
    }

    function localPortOf(local) {
      if (typeof local !== 'string') return ''
      const match = /:(\d+)$/.exec(local)
      return match === null ? '' : match[1]
    }

    function TaskRow({ task, maxBps, t }) {
      const hasSpeed = task.bps !== null && task.bps !== undefined
      const hasBytes = task.bytes !== null && task.bytes !== undefined
      const percent = hasSpeed && maxBps > 0 ? Math.max(2, Math.round((task.bps / maxBps) * 100)) : 0
      const name = task.proc !== '' ? task.proc : t('task.system')
      const localPort = localPortOf(task.local)
      return h(
        'div',
        { className: 'dlm-task', title: `${name} ${task.local} -> ${task.remote}` },
        h(
          'div',
          { className: 'dlm-task-main' },
          h('span', { className: 'dlm-task-name' }, name),
          task.tree
            ? h('span', { className: 'dlm-chip' }, t('card.tree'))
            : null,
          h(
            'span',
            { className: 'dlm-task-remote' },
            remoteLabel(task.remote),
            localPort === '' ? '' : ` · :${localPort}`,
          ),
          h(
            'span',
            { className: 'dlm-task-speed' },
            `↓ ${formatSpeed(task.bps, task.units)}${
              task.upBps !== undefined && task.upBps !== null
                ? ` ↑ ${formatSpeed(task.upBps, task.units)}`
                : ''
            }`,
          ),
        ),
        hasSpeed || hasBytes
          ? h(
              'div',
              { className: 'dlm-row' },
              hasSpeed
                ? h(
                    'div',
                    { className: 'dlm-meter', style: { flex: '1' } },
                    h('i', { style: { width: `${percent}%` } }),
                  )
                : h('span', { className: 'dlm-grow' }),
              hasBytes
                ? h(
                    'span',
                    { className: 'dlm-sub' },
                    `↓ ${formatBytes(task.bytes)}${
                      task.upBytes !== undefined && task.upBytes !== null
                        ? ` · ↑ ${formatBytes(task.upBytes)}`
                        : ''
                    }`,
                  )
                : null,
            )
          : null,
      )
    }

    function Field({ label, value, children }) {
      return h(
        'div',
        { className: 'dlm-field' },
        h(
          'div',
          { className: 'dlm-field-label' },
          h('span', null, label),
          value === undefined ? null : h('span', { className: 'dlm-field-value' }, value),
        ),
        h('div', { className: 'dlm-field-control' }, children),
      )
    }

    function Toggle({ checked, onChange, label }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          className: 'dlm-toggle',
          onClick: () => onChange(!checked),
        },
        h('i', null),
      )
    }

    function Segmented({ options, value, onChange, label }) {
      return h(
        'div',
        { className: 'dlm-seg', role: 'group', 'aria-label': label },
        options.map((option) =>
          h(
            'button',
            {
              key: option.value,
              type: 'button',
              'aria-pressed': option.value === value ? 'true' : 'false',
              onClick: () => onChange(option.value),
            },
            option.label,
          ),
        ),
      )
    }

    function RangeRow({ label, value, min, max, step, format, onChange }) {
      return h(
        Field,
        { label, value: format(value) },
        h('input', {
          type: 'range',
          className: 'dlm-range',
          min,
          max,
          step,
          value,
          'aria-label': label,
          onChange: (event) => onChange(Number(event.target.value)),
        }),
      )
    }

    function SelectRow({ label, value, options, onChange }) {
      return h(
        Field,
        { label },
        h(
          'select',
          {
            className: 'dlm-select',
            value,
            'aria-label': label,
            onChange: (event) => onChange(event.target.value),
          },
          options.map((option) =>
            h('option', { key: option.value, value: option.value }, option.label),
          ),
        ),
      )
    }

    function SettingsForm({ store, t, compact }) {
      const state = useStore(store)
      const [resetArmed, setResetArmed] = useState(false)
      const scopeSupported = treeSupported(state.snapshot)
      const settings = state.settings
      const update = store.updateSettings
      return h(
        'div',
        { className: 'dlm-settings' },
        h(
          Field,
          { label: t('settings.enabled') },
          h(Toggle, {
            checked: settings.enabled,
            label: t('settings.enabled'),
            onChange: (checked) => update({ enabled: checked }),
          }),
        ),
        compact
          ? null
          : h(
              Field,
              { label: t('settings.autoShow') },
              h(Toggle, {
                checked: settings.autoShow,
                label: t('settings.autoShow'),
                onChange: (checked) => update({ autoShow: checked }),
              }),
            ),
        h(
          Field,
          { label: t('settings.alwaysShow') },
          h(Toggle, {
            checked: settings.alwaysShow,
            label: t('settings.alwaysShow'),
            onChange: (checked) => update({ alwaysShow: checked }),
          }),
        ),
        compact
          ? null
          : h(
              Field,
              { label: t('settings.triggerOnTasks') },
              h(Toggle, {
                checked: settings.triggerOnTasks,
                label: t('settings.triggerOnTasks'),
                onChange: (checked) => update({ triggerOnTasks: checked }),
              }),
            ),
        compact
          ? h(
              Field,
              { label: t('settings.scope') },
              h(Segmented, {
                label: t('settings.scope'),
                value: scopeSupported ? settings.scope : 'system',
                options: (scopeSupported
                  ? SCENES
                  : SCENES.filter((scene) => scene.value === 'system')
                ).map((scene) => ({
                  value: scene.value,
                  label: t(scene.labelKey),
                })),
                onChange: (value) => update({ scope: value }),
              }),
            )
          : null,
        compact
          ? null
          : h(RangeRow, {
              label: t('settings.threshold'),
              value: settings.thresholdKBps,
              min: 16,
              max: 2048,
              step: 16,
              format: (value) => `${value} KB/s`,
              onChange: (value) => update({ thresholdKBps: value }),
            }),
        compact
          ? null
          : h(RangeRow, {
              label: t('settings.showDelay'),
              value: settings.showDelayMs,
              min: 0,
              max: 5000,
              step: 200,
              format: (value) => `${(value / 1000).toFixed(1)} s`,
              onChange: (value) => update({ showDelayMs: value }),
            }),
        compact
          ? null
          : h(RangeRow, {
              label: t('settings.hideDelay'),
              value: settings.hideDelayMs,
              min: 0,
              max: 15000,
              step: 500,
              format: (value) => `${(value / 1000).toFixed(1)} s`,
              onChange: (value) => update({ hideDelayMs: value }),
            }),
        h(SelectRow, {
          label: t('settings.poll'),
          value: String(settings.pollMs),
          options: ['500', '1000', '2000', '3000', '5000'].map((value) => ({
            value,
            label: `${Number(value)} ms`,
          })),
          onChange: (value) => update({ pollMs: Number(value) }),
        }),
        compact
          ? null
          : h(SelectRow, {
              label: t('settings.history'),
              value: String(settings.historySeconds),
              options: ['30', '60', '120'].map((value) => ({
                value,
                label: `${value} s`,
              })),
              onChange: (value) => update({ historySeconds: Number(value) }),
            }),
        compact
          ? null
          : h(RangeRow, {
              label: t('settings.maxTasks'),
              value: settings.maxTasks,
              min: 3,
              max: 20,
              step: 1,
              format: (value) => `${value}`,
              onChange: (value) => update({ maxTasks: value }),
            }),
        h(SelectRow, {
          label: t('settings.units'),
          value: settings.units,
          options: [
            { value: 'auto', label: t('units.auto') },
            { value: 'mbs', label: t('units.mbs') },
            { value: 'mbps', label: t('units.mbps') },
          ],
          onChange: (value) => update({ units: value }),
        }),
        compact
          ? null
          : h(
              Field,
              { label: t('settings.position') },
              h(Segmented, {
                label: t('settings.position'),
                value: settings.position,
                options: [
                  { value: 'top', label: t('position.top') },
                  { value: 'center', label: t('position.center') },
                  { value: 'bottom', label: t('position.bottom') },
                  ...(settings.customPosition === null
                    ? []
                    : [{ value: 'custom', label: t('position.custom') }]),
                ],
                onChange: (value) =>
                  update({
                    position: value,
                    ...(value === 'custom' ? {} : { customPosition: null }),
                  }),
              }),
            ),
        compact
          ? null
          : h('p', { className: 'dlm-section-note' }, t('settings.dragHint')),
        compact || settings.customPosition === null
          ? null
          : h(
              'div',
              { className: 'dlm-row', style: { justifyContent: 'flex-end' } },
              h(
                'button',
                {
                  type: 'button',
                  className: 'dlm-button',
                  onClick: () => update({ position: 'center', customPosition: null }),
                },
                t('settings.resetPos'),
              ),
            ),
        compact
          ? null
          : h(
              Field,
              { label: t('settings.showTasks') },
              h(Toggle, {
                checked: settings.showTasks,
                label: t('settings.showTasks'),
                onChange: (checked) => update({ showTasks: checked }),
              }),
            ),
        compact
          ? null
          : h(
              Field,
              { label: t('settings.showSparkline') },
              h(Toggle, {
                checked: settings.showSparkline,
                label: t('settings.showSparkline'),
                onChange: (checked) => update({ showSparkline: checked }),
              }),
            ),
        h(
          Field,
          { label: t('settings.showSystemSpeed') },
          h(Toggle, {
            checked: settings.showSystemSpeed,
            label: t('settings.showSystemSpeed'),
            onChange: (checked) => update({ showSystemSpeed: checked }),
          }),
        ),
        h(
          Field,
          { label: t('settings.showInternal') },
          h(Toggle, {
            checked: settings.showInternal,
            label: t('settings.showInternal'),
            onChange: (checked) => update({ showInternal: checked }),
          }),
        ),
        h(
          'div',
          { className: 'dlm-row', style: { justifyContent: 'flex-end', paddingTop: '6px' } },
          h(
            'button',
            {
              type: 'button',
              className: 'dlm-button',
              onClick: () => {
                if (resetArmed) {
                  setResetArmed(false)
                  store.resetSettings()
                } else {
                  setResetArmed(true)
                  window.setTimeout(() => setResetArmed(false), 4000)
                }
              },
            },
            resetArmed ? t('panel.resetConfirm') : t('settings.reset'),
          ),
        ),
      )
    }

    function clampCardPosition(node, left, top) {
      const width = node?.offsetWidth ?? 326
      const height = node?.offsetHeight ?? 180
      const maxLeft = Math.max(8, (window.innerWidth ?? 1280) - width - 8)
      const maxTop = Math.max(8, (window.innerHeight ?? 800) - height - 8)
      return {
        x: Math.min(Math.max(8, Math.round(left)), maxLeft),
        y: Math.min(Math.max(8, Math.round(top)), maxTop),
      }
    }

    function DownloadCard({ store, t }) {
      const state = useStore(store)
      const [settingsOpen, setSettingsOpen] = useState(false)
      const cardRef = useRef(null)
      const dragRef = useRef(null)
      const dragPosRef = useRef(null)
      const [dragging, setDragging] = useState(false)
      const [dragPos, setDragPos] = useState(null)

      const settings = state.settings
      const customPosition = settings.position === 'custom' ? settings.customPosition : null
      const effectivePosition = dragging && dragPos !== null ? dragPos : customPosition

      const onPointerDown = (event) => {
        if (event.button !== 0) return
        const target = event.target
        if (
          target instanceof Element &&
          target.closest(
            'button, a, input, select, textarea, label, .dlm-tasks, .dlm-settings, .dlm-range',
          )
        ) {
          return
        }
        const node = cardRef.current
        if (node === null) return
        const rect = node.getBoundingClientRect()
        const start = clampCardPosition(node, rect.left, rect.top)
        dragRef.current = {
          startX: event.clientX,
          startY: event.clientY,
          left: start.x,
          top: start.y,
        }
        dragPosRef.current = start
        setDragPos(start)
        setDragging(true)
        event.preventDefault()
        try {
          node.setPointerCapture(event.pointerId)
        } catch {
          /* synthetic or already-released pointer */
        }

        // Attach the move/end listeners synchronously: a pointer that starts
        // moving in the same frame as the press must already be tracked.
        const onMove = (moveEvent) => {
          const drag = dragRef.current
          if (drag === null) return
          const next = clampCardPosition(
            node,
            drag.left + moveEvent.clientX - drag.startX,
            drag.top + moveEvent.clientY - drag.startY,
          )
          dragPosRef.current = next
          setDragPos(next)
        }
        const onEnd = (endEvent) => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onEnd)
          window.removeEventListener('pointercancel', onEnd)
          try {
            node.releasePointerCapture(endEvent.pointerId)
          } catch {
            /* nothing captured */
          }
          dragRef.current = null
          setDragging(false)
          if (dragPosRef.current !== null) {
            store.updateSettings({ position: 'custom', customPosition: dragPosRef.current })
          }
        }
        window.addEventListener('pointermove', onMove, { passive: true })
        window.addEventListener('pointerup', onEnd)
        window.addEventListener('pointercancel', onEnd)
      }

      if (state.visible !== true || (state.panelOpen === true && settings.alwaysShow !== true)) return null
      const snapshot = state.snapshot
      const supported = treeSupported(snapshot)
      const taskScope = supported ? settings.scope : 'dsh'
      const speed =
        state.displaySpeed > 0 ? state.displaySpeed : speedOf(snapshot, settings.scope)
      const rates = rateOf(snapshot, settings.scope)
      const treeRates = rateOf(snapshot, 'dsh')
      const systemRates = rateOf(snapshot, 'system')
      const tasks = tasksOf(snapshot, taskScope, settings)
        .slice(0, settings.maxTasks)
        .map((task) => ({ ...task, units: settings.units }))
      const maxBps = Math.max(1, ...tasks.map((task) => Math.max(task.bps ?? 0, task.upBps ?? 0)))
      const historyLength = Math.max(10, settings.historySeconds)
      const treeHistory = (snapshot?.history?.tree ?? []).slice(-historyLength)
      const treeHistoryUp = (snapshot?.history?.treeUp ?? []).slice(-historyLength)
      const systemHistory = (snapshot?.history?.system ?? []).slice(-historyLength)
      const systemHistoryUp = (snapshot?.history?.systemUp ?? []).slice(-historyLength)
      const episodeDuration =
        state.episodeStartedAt === 0 ? 0 : Math.max(0, Date.now() - state.episodeStartedAt)
      const average = episodeDuration > 0 ? (state.episodeBytes / episodeDuration) * 1000 : 0
      const hasData = snapshot !== null
      const active = speed > 0 || tasks.length > 0

      return h(
        'section',
        {
          ref: cardRef,
          className: 'dlm-card',
          'data-pos': effectivePosition === null ? settings.position : undefined,
          'data-dragging': dragging ? '' : undefined,
          onPointerDown,
          style:
            effectivePosition === null
              ? undefined
              : {
                  left: `${effectivePosition.x}px`,
                  top: `${effectivePosition.y}px`,
                  right: 'auto',
                  bottom: 'auto',
                  transform: 'none',
                },
          'aria-label': t('card.title'),
        },
        h(StyleTag),
        h(
          'div',
          { className: 'dlm-row dlm-card-head' },
          h(
            'span',
            { className: 'dlm-title' },
            h('i', { className: 'dlm-dot', 'data-idle': active ? undefined : '' }),
            h('span', { className: 'dlm-grip', title: t('settings.dragHint') }, h(GripGlyph)),
            t('card.title'),
          ),
          h('span', { className: 'dlm-grow' }),
          h(
            'button',
            {
              type: 'button',
              className: 'dlm-icon',
              title: t('card.settings'),
              'aria-label': t('card.settings'),
              onClick: () => setSettingsOpen((open) => !open),
            },
            h(GearGlyph),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dlm-icon',
              title: t('card.close'),
              'aria-label': t('card.close'),
              onClick: () => store.dismiss(),
            },
            h(CloseGlyph),
          ),
        ),
        settingsOpen
          ? h(
              'div',
              { className: 'dlm-card-section' },
              h(
                'div',
                { className: 'dlm-row' },
                h('span', { className: 'dlm-section-title' }, t('card.settings')),
                h('span', { className: 'dlm-grow' }),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dlm-button',
                    onClick: () => store.openPanel(),
                  },
                  t('card.open'),
                ),
              ),
              h(SettingsForm, { store, t, compact: true }),
              h('p', { className: 'dlm-note' }, t('settings.hint')),
            )
          : [
              h(
                'div',
                { className: 'dlm-row', key: 'speed' },
                h(
                  'div',
                  { style: { display: 'flex', flexDirection: 'column', gap: '1px', minWidth: 0 } },
                  h(
                    'div',
                    { className: 'dlm-speed-pair' },
                    h(
                      'span',
                      { className: 'dlm-speed' },
                      hasData ? formatSpeed(rates.down, settings.units) : '—',
                    ),
                    h(
                      'span',
                      { className: 'dlm-speed', 'data-dir': 'up' },
                      hasData ? `↑ ${formatSpeed(rates.up, settings.units)}` : '',
                    ),
                  ),
                  h(
                    'span',
                    { className: 'dlm-sub' },
                    hasData
                      ? supported
                        ? `${t('card.tree')}${snapshot?.tree?.approx ? t('panel.approx') : ''} ↓ ${formatSpeed(treeRates.down, settings.units)} ↑ ${formatSpeed(treeRates.up, settings.units)}${
                            settings.showSystemSpeed
                              ? ` · ${t('card.system')} ↓ ${formatSpeed(systemRates.down, settings.units)} ↑ ${formatSpeed(systemRates.up, settings.units)}`
                              : ''
                          }`
                        : `${t('card.system')} ↓ ${formatSpeed(systemRates.down, settings.units)} ↑ ${formatSpeed(systemRates.up, settings.units)}`
                      : t('card.connecting'),
                  ),
                ),
                h('span', { className: 'dlm-grow' }),
                h(
                  'span',
                  { className: 'dlm-chip' },
                  `${tasks.length} ${t('card.connections')}`,
                ),
              ),
              hasData
                ? h('div', { className: 'dlm-livebar', key: 'bar' })
                : null,
              settings.showSparkline && hasData
                ? h(
                    'div',
                    { key: 'spark' },
                    h(Sparkline, {
                      values: supported ? treeHistory : systemHistory,
                      height: 40,
                      colorA: 'var(--dsw-alias-brand-primary)',
                      colorB: 'var(--dsw-alias-state-success-primary)',
                      showSecond: true,
                      secondValues: supported ? treeHistoryUp : systemHistoryUp,
                    }),
                    h(
                      'div',
                      { className: 'dlm-legend' },
                      h('i', { className: 'dlm-legend-dot', 'data-tone': 'dsh' }),
                      h('span', null, t('speed.down')),
                      h('i', { className: 'dlm-legend-dot', 'data-tone': 'system' }),
                      h('span', null, t('speed.up')),
                    ),
                  )
                : null,
              h(
                'div',
                { className: 'dlm-foot', key: 'episode' },
                h(
                  'span',
                  null,
                  `${t('card.episode')} ${formatBytes(state.episodeBytes)} · ${formatDuration(
                    episodeDuration,
                    t,
                  )} · ${t('card.average')} ${formatSpeed(average, settings.units)}`,
                ),
              ),
              settings.showTasks && tasks.length > 0
                ? h(
                    'div',
                    { className: 'dlm-tasks', key: 'tasks' },
                    tasks.map((task) =>
                      h(TaskRow, { key: task.key, task, maxBps, t }),
                    ),
                  )
                : null,
              state.error !== null
                ? h(
                    'div',
                    { className: 'dlm-error', key: 'error' },
                    `${t('card.errorPrefix')}：${state.error}`,
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dlm-button',
                        style: { marginLeft: '8px', height: '22px' },
                        onClick: () => store.refresh(),
                      },
                      t('card.retry'),
                    ),
                  )
                : null,
              h(
                'div',
                { className: 'dlm-row', key: 'open' },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dlm-button',
                    'data-primary': true,
                    onClick: () => store.openPanel(),
                  },
                  t('card.open'),
                ),
                h('span', { className: 'dlm-grow' }),
                tasks.length < tasksOf(snapshot, taskScope, settings).length
                  ? h(
                      'span',
                      { className: 'dlm-sub' },
                      t('card.more', {
                        n: String(tasksOf(snapshot, taskScope, settings).length - tasks.length),
                      }),
                    )
                  : h(
                      'span',
                      { className: 'dlm-sub' },
                      `${t('panel.systemTotal')} ${formatBytes(snapshot?.system?.totalBytes ?? 0)}`,
                    ),
              ),
            ],
      )
    }

    function DownloadPanel({ store, t }) {
      const state = useStore(store)
      useEffect(() => {
        store.setPanelOpen(true)
        return () => store.setPanelOpen(false)
      }, [store])
      const snapshot = state.snapshot
      const settings = state.settings
      const supported = treeSupported(snapshot)
      const taskScope = supported ? settings.scope : 'dsh'
      const speed =
        state.displaySpeed > 0 ? state.displaySpeed : speedOf(snapshot, settings.scope)
      const rates = rateOf(snapshot, settings.scope)
      const treeRates = rateOf(snapshot, 'dsh')
      const systemRates = rateOf(snapshot, 'system')
      const tasks = tasksOf(snapshot, taskScope, settings).slice(0, 40)
      const maxBps = Math.max(1, ...tasks.map((task) => Math.max(task.bps ?? 0, task.upBps ?? 0)))
      const historyLength = Math.max(10, settings.historySeconds)
      const treeHistory = (snapshot?.history?.tree ?? []).slice(-historyLength)
      const treeHistoryUp = (snapshot?.history?.treeUp ?? []).slice(-historyLength)
      const systemHistory = (snapshot?.history?.system ?? []).slice(-historyLength)
      const systemHistoryUp = (snapshot?.history?.systemUp ?? []).slice(-historyLength)
      const episodeDuration =
        state.episodeStartedAt === 0 ? 0 : Math.max(0, Date.now() - state.episodeStartedAt)
      const average = episodeDuration > 0 ? (state.episodeBytes / episodeDuration) * 1000 : 0
      const hostUnavailable = snapshot === null && state.error !== null
      const ssUnavailable = snapshot !== null && snapshot.ss?.ok === false

      return h(
        'section',
        { className: 'dlm-panel', 'aria-label': t('panel.title') },
        h(StyleTag),
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h(
            'div',
            { className: 'dlm-row' },
            h('i', { className: 'dlm-dot', 'data-idle': speed > 0 ? undefined : '' }),
            h('h2', { className: 'dlm-title', style: { fontSize: '14px' } }, t('panel.title')),
            h('span', { className: 'dlm-grow' }),
            state.visible !== true
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dlm-button',
                    onClick: () => store.showCard(),
                  },
                  t('panel.showCard'),
                )
              : null,
            h(
              'button',
              {
                type: 'button',
                className: 'dlm-button',
                disabled: settings.enabled !== true,
                onClick: () => store.refresh(),
              },
              t('panel.refresh'),
            ),
          ),
          h('p', { className: 'dlm-section-note' }, t('panel.subtitle')),
          settings.enabled !== true
            ? h('div', { className: 'dlm-banner' }, t('panel.disabled'))
            : null,
        ),
        h(
          'div',
          { className: 'dlm-hero' },
          h(
            'div',
            { className: 'dlm-hero-top' },
            h(
              'div',
              { className: 'dlm-hero-pair' },
              h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
                h('span', { className: 'dlm-hero-label' }, t('panel.downSpeed')),
                h(
                  'span',
                  { className: 'dlm-hero-speed' },
                  snapshot === null ? '—' : formatSpeed(rates.down, settings.units),
                ),
              ),
              h(
                'div',
                { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
                h('span', { className: 'dlm-hero-label' }, t('panel.upSpeed')),
                h(
                  'span',
                  { className: 'dlm-hero-speed', 'data-dir': 'up' },
                  snapshot === null ? '—' : formatSpeed(rates.up, settings.units),
                ),
              ),
            ),
            h(
              'span',
              { className: 'dlm-chip' },
              snapshot === null
                ? t('card.connecting')
                : speed > 0
                  ? `${t('panel.downloading')} · ${tasks.length} ${t('card.connections')}`
                  : `${t('panel.idle')} · ${tasks.length} ${t('card.connections')}`,
            ),
          ),
          settings.showSparkline
            ? h(Sparkline, {
                values: supported ? treeHistory : systemHistory,
                height: 56,
                colorA: 'var(--dsw-alias-brand-primary)',
                colorB: 'var(--dsw-alias-state-success-primary)',
                showSecond: true,
                secondValues: supported ? treeHistoryUp : systemHistoryUp,
              })
            : null,
          settings.showSparkline
            ? h(
                'div',
                { className: 'dlm-legend' },
                h(
                  'span',
                  null,
                  h('i', { className: 'dlm-legend-dot', 'data-tone': 'dsh' }),
                  h('span', null, t('speed.down')),
                ),
                h(
                  'span',
                  null,
                  h('i', { className: 'dlm-legend-dot', 'data-tone': 'system' }),
                  h('span', null, t('speed.up')),
                ),
              )
            : null,
          h(
            'dlm-row',
            { style: { gap: '4px 14px', flexWrap: 'wrap' } },
            h('span', { className: 'dlm-sub' }, `${t('card.episode')} ${formatBytes(state.episodeBytes)}`),
            h('span', { className: 'dlm-sub' }, `· ${formatDuration(episodeDuration, t)}`),
            h(
              'span',
              { className: 'dlm-sub' },
              `· ${t('card.average')} ${formatSpeed(average, settings.units)}`,
            ),
          ),
        ),
        hostUnavailable
          ? h('div', { className: 'dlm-banner' }, `${t('panel.hostUnavailable')} (${state.error})`)
          : null,
        ssUnavailable ? h('div', { className: 'dlm-banner' }, t('panel.ssUnavailable')) : null,
        snapshot !== null && snapshot.support?.treeApprox === true
          ? h('div', { className: 'dlm-banner' }, t('panel.windowsNote'))
          : null,
        snapshot !== null && state.error !== null
          ? h('div', { className: 'dlm-banner' }, `${t('panel.stale')}: ${state.error}`)
          : null,
        h(
          'div',
          { className: 'dlm-card-section' },
          h('p', { className: 'dlm-section-title' }, t('panel.scope')),
          h(Segmented, {
            label: t('panel.scope'),
            value: supported ? settings.scope : 'system',
            options: (supported ? SCENES : SCENES.filter((scene) => scene.value === 'system')).map(
              (scene) => ({ value: scene.value, label: t(scene.labelKey) }),
            ),
            onChange: (value) => store.updateSettings({ scope: value }),
          }),
        ),
        h(
          'div',
          { className: 'dlm-grid' },
          h(
            'div',
            { className: 'dlm-stat' },
            h(
              'dt',
              null,
              `${t('panel.treeDown')} / ${t('panel.treeUp')}${snapshot?.tree?.approx ? t('panel.approx') : ''}`,
            ),
            h(
              'dd',
              null,
              `↓ ${formatSpeed(treeRates.down, settings.units)} · ↑ ${formatSpeed(treeRates.up, settings.units)}`,
            ),
          ),
          h(
            'div',
            { className: 'dlm-stat' },
            h('dt', null, `${t('panel.systemDown')} / ${t('panel.systemUp')}`),
            h(
              'dd',
              null,
              `↓ ${formatSpeed(systemRates.down, settings.units)} · ↑ ${formatSpeed(systemRates.up, settings.units)}`,
            ),
          ),
          h(
            'div',
            { className: 'dlm-stat' },
            h('dt', null, t('panel.episodeTotal')),
            h('dd', null, formatBytes(state.episodeBytes)),
          ),
          h(
            'div',
            { className: 'dlm-stat' },
            h('dt', null, t('panel.processes')),
            h('dd', null, `${snapshot?.tree?.processes ?? 0}`),
          ),
          h(
            'div',
            { className: 'dlm-stat' },
            h('dt', null, t('panel.sampleRate')),
            h('dd', null, `${snapshot?.sampleMs ?? '—'} ms`),
          ),
          h(
            'div',
            { className: 'dlm-stat' },
            h('dt', null, t('panel.systemTotal')),
            h('dd', null, formatBytes(snapshot?.system?.totalBytes ?? 0)),
          ),
        ),
        h(
          'div',
          { className: 'dlm-card-section' },
          h('p', { className: 'dlm-section-title' }, t('panel.tasks')),
          tasks.length === 0
            ? h('p', { className: 'dlm-section-note' }, t('panel.noTasks'))
            : h(
                'div',
                { className: 'dlm-table' },
                h(
                  'div',
                  { className: 'dlm-table-row dlm-table-head' },
                  h('span', null, t('task.process')),
                  h('span', null, t('task.remote')),
                  h('span', { className: 'dlm-num' }, t('task.speedDownUp')),
                ),
                tasks.map((task) =>
                  h(
                    'div',
                    { className: 'dlm-table-row', key: task.key, title: `${task.local} -> ${task.remote}` },
                    h(
                      'span',
                      { className: 'dlm-cell-cut' },
                      (task.proc !== '' ? task.proc : t('task.system')) +
                        (task.tree ? ` · ${t('card.tree')}` : ''),
                    ),
                    h(
                      'span',
                      { className: 'dlm-cell-cut dlm-sub' },
                      `${task.remote}${localPortOf(task.local) === '' ? '' : ` · :${localPortOf(task.local)}`} · ↓ ${formatBytes(task.bytes)}${
                        task.upBytes !== undefined && task.upBytes !== null
                          ? ` ↑ ${formatBytes(task.upBytes)}`
                          : ''
                      }`,
                    ),
                    h(
                      'span',
                      { className: 'dlm-num' },
                      h(
                        'span',
                        { className: 'dlm-task-speed' },
                        `↓ ${formatSpeed(task.bps, settings.units)}${
                          task.upBps !== undefined && task.upBps !== null
                            ? ` ↑ ${formatSpeed(task.upBps, settings.units)}`
                            : ''
                        }`,
                      ),
                    ),
                  ),
                ),
              ),
          h('p', { className: 'dlm-section-note' }, t('panel.tasksNote')),
          tasksOf(snapshot, taskScope, settings).length > tasks.length
            ? h(
                'p',
                { className: 'dlm-section-note' },
                t('card.more', {
                  n: String(tasksOf(snapshot, taskScope, settings).length - tasks.length),
                }),
              )
            : null,
        ),
        h(
          'div',
          { className: 'dlm-card-section' },
          h('p', { className: 'dlm-section-title' }, t('panel.settings')),
          h(SettingsForm, { store, t }),
          h('p', { className: 'dlm-section-note' }, t('settings.hint')),
        ),
        h('div', { className: 'dlm-note' }, h('p', { className: 'dlm-section-note' }, t('panel.limits'))),
      )
    }

    // ------------------------------------------------------------------- apply

    function apply(ctx) {
      const registerLocale = ctx.effect(
        () => ctx.locale.register(NS, LOCALE),
        'download-monitor: locale dictionaries',
      )
      void registerLocale
      const t = ctx.locale.bind(NS)
      const store = createStore(t)

      ctx.effect(() => {
        store.start()
        return () => store.stop()
      }, 'download-monitor: snapshot polling')

      ctx.effect(
        () =>
          ctx.slots.inject('shell.overlay', () =>
            ctx.slots.register(
              {
                name: 'shell.overlay',
                id: 'download-monitor.card',
                order: 90,
                locale: NS,
                inject: () => ({ store, t }),
              },
              DownloadCard,
            ),
          ),
        'download-monitor: floating card',
      )

      ctx.effect(
        () =>
          ctx.sidebarRightTabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            keepMounted: true,
            title: () => t('panel.title'),
            guide: [
              {
                id: 'download-monitor',
                order: 40,
                title: () => t('panel.guide.title'),
                description: () => t('panel.guide.description'),
                icon: DownloadGlyph,
              },
            ],
          }),
        'download-monitor: sidebar tab type',
      )

      ctx.effect(
        () =>
          ctx.slots.inject('sidebar.right.pane.tab', () =>
            ctx.slots.register(
              {
                name: 'sidebar.right.pane.tab',
                key: TAB_ID,
                locale: NS,
                inject: () => ({ store, t }),
              },
              DownloadPanel,
            ),
          ),
        'download-monitor: sidebar tab body',
      )

      store.openPanel = () => {
        try {
          ctx.sidebarRight.openTab(TAB_KIND)
        } catch (error) {
          console.warn('[download-monitor] opening the sidebar tab failed', error)
        }
      }


    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight'],
      apply,
    }
  },
})
