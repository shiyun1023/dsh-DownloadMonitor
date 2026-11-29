# dsh-DownloadMonitor

[![AI-GENERATED](https://img.shields.io/badge/Project-AI--generated-8b5cf6)](#ai-生成声明) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE) [![Windows smoke](https://github.com/shiyun1023/dsh-DownloadMonitor/actions/workflows/windows-smoke.yml/badge.svg)](https://github.com/shiyun1023/dsh-DownloadMonitor/actions/workflows/windows-smoke.yml)

仓库：<https://github.com/shiyun1023/dsh-DownloadMonitor>

> [!WARNING]
> **AI-GENERATED / AI 生成内容**
> 本仓库的代码、文档、图标与截图素材均由 **AI（DeepSeek Harness 会话中的编码 Agent）生成**，仅经过自动测试与运行时验证，**未经人工逐行审阅**。使用前请自行审查代码、评估风险，并在你的环境中验证行为。本仓库不代表任何官方产品。

DeepSeek Harness（DSH）的下载/上传监控插件：在悬浮卡片与右侧边栏中**分别显示下行、上行速度**，以及活动连接与累计字节。

## 四个发布版本（v2.0.0）

| 版本 | 目标系统 | 内容 |
|---|---|---|
| **[Arch Linux 完整版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.0-arch-full)** | Linux / Arch | 悬浮卡片 + 右侧面板 + 设置；精确的整机/DSH 上下行、逐连接上下行 |
| **[Windows 11 完整版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.0-windows-full)** | Windows 11 | 悬浮卡片 + 右侧面板 + 设置；精确整机上下行、近似 DSH 进程树上下行、连接列表 |
| **[Arch Linux 精简版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.0-arch-lite)** | Linux / Arch | 只保留悬浮卡片，只显示 DSH 进程树下行/上行；无侧边栏、无面板、无设置 |
| **[Windows 11 精简版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.0-windows-lite)** | Windows 11 | 只保留悬浮卡片，只显示 DSH 进程树下行/上行（近似值，卡片带 `≈`） |

四个版本的发布包见 [GitHub Releases](https://github.com/shiyun1023/dsh-DownloadMonitor/releases)。

- 悬浮卡片：有下载时出现在界面右侧，**可拖动、位置自动保存**，空闲自动收起。
- 右侧边栏「下载监控」标签页：完整明细、逐连接表格、监控范围切换、约 17 项显示设置。
- Linux/Arch 版：`/proc` + `ss`，提供 **DSH 进程树速度**、逐连接已接收字节与速度；
- Windows 版：PowerShell `Get-NetAdapterStatistics` + `Get-NetTCPConnection` + CIM，提供 **整机速度与连接列表**（普通权限下 Windows 无法逐进程统计网络字节，见[支持矩阵](#支持平台与能力)）。

> 截图只截取插件自身界面（Linux 版）。Windows 版界面相同：只显示整机速度，连接列表可过滤为「仅 DSH 连接」，连接速度列显示「—」。

| 悬浮卡片（下载中） | 右侧边栏面板 |
|---|---|
| ![floating card, cropped](docs/screenshots/card.png) | ![right sidebar panel, cropped](docs/screenshots/panel.png) |

---

## 功能

- **整机上下行**：所有非虚拟网卡的接收/发送字节增量（含 QUIC/UDP 流量），分别显示。
- **DSH 进程树上下行**：Linux 精确（下行 `bytes_received`、上行 `bytes_acked`，覆盖 Electron/Node 主进程全部后代与 `dsh-subprocess-<host pid>-*.scope` cgroup 进程）；Windows 为**近似值**（进程 I/O 读=上行、写=下行，见矩阵）。
- **监控范围**：`仅 DSH`（默认）/ `整机` / `两者`；连接列表随范围过滤，Windows 的 `仅 DSH` 速度标注「近似值」。
- **逐连接明细**：进程名、远端地址、已接收/已发送字节与上下行速度（Linux 由 `ss` 的 `bytes_received` / `bytes_acked` 计算）。
- **悬浮卡片**：阈值触发自动出现、可拖动、位置持久化、空闲自动收起，支持常驻显示。
- **设置**：范围、阈值、弹出/收起延迟、刷新间隔、曲线时长、单位、卡片位置、恢复默认等，保存在浏览器 `localStorage`。

## 支持平台与能力

| 能力 | Linux / Arch | Windows |
|---|---|---|
| 整机下行 / 上行 | ✅ `/proc/net/dev` rx/tx | ✅ `Get-NetAdapterStatistics` ReceivedBytes/SentBytes |
| DSH 进程树下行 / 上行 | ✅ 逐 socket `bytes_received` / `bytes_acked` | ⚠️ 近似：进程 I/O 读=上行、写=下行（含磁盘 I/O） |
| 逐连接上下行字节 / 速度 | ✅ | ❌（仅连接列表：进程、远端、状态） |
| 连接列表 | ✅ | ✅（随监控范围过滤） |
| 悬浮卡片 / 侧边栏面板 / 设置 | ✅ | ✅ |
| 运行验证 | ✅ Arch Linux + DSH Desktop 0.2.3-alpha.2 | ✅ Windows 11 DSH Desktop 0.2.2-rc.5 真机虚拟机验证（完整版 + 精简版卡片、下载/上传、面板、设置）；采样器另有 GitHub Actions `windows-latest` 冒烟测试 |

Windows 版能力说明：整机速度精确；普通权限下没有逐 socket 字节计数，因此 `仅 DSH` 速度取自 DSH 进程树的进程 I/O 读写计数——下载落盘计入下行、上传读取计入上行，含磁盘 I/O，纯 socket 流式（模型 token）不计入，UI 标注「近似值」。逐连接速度仍不可用。这是操作系统限制，不是插件故障。

## 安装

要求：DeepSeek Harness Desktop（web profile），Node.js 内置于 DSH，插件无第三方运行时依赖。

1. 打开 DSH 的 **插件（Plugins）** 页面 → **添加插件 / Add plugin** → 选择本地目录（本仓库根目录）。
2. 或在 DSH profile 的 `cordis.patch.yml` 中插入（安装器会完成这一步，一般无需手写）：
   ```yaml
   - insert:
       - id: download-monitor
         name: 'dsh-download-monitor'
   ```
3. 启用后无需重启：Host 每秒采样并在 `/api/download-monitor/snapshot` 提供快照，Client 卡片与右侧边栏标签自动出现。

> 首次在 Windows 上运行时，插件会向系统临时目录写入一个 `.ps1` 采样脚本并由 `powershell.exe` 常驻执行；插件卸载/禁用时会结束该进程并删除脚本。

## 快速开始（两版通用）

1. DSH → 插件（Plugins）→ 添加插件 → 选择本目录，启用；
2. 开始任意下载，右上/右侧出现悬浮卡片；抓住标题栏或卡片空白处拖动可移动，位置自动保存；
3. 点卡片底部「打开完整面板」，或右侧边栏的「下载监控」标签进入面板；
4. 设置：面板底部「显示设置」或卡片右上角齿轮；「卡片位置 → 居中/右上/右下」可复位位置。

各平台的差异见下一节。

## 启动方式（如何打开）

安装并启用插件后，有三种打开方式，任选其一：

1. **右侧边栏 → 开始页（推荐）**：打开会话右侧边栏的「开始」页，找到「下载监控」卡片，点击即可打开面板（右侧边栏收起时，先点会话标题栏右侧的展开按钮）。
2. **悬浮卡片**：有下载时卡片自动出现在界面右侧；点击底部「打开完整面板」进入。打开设置里的「常驻显示卡片」后，卡片会一直显示（下载结束、右侧面板打开时也不消失，刷新后仍保持）。
3. **插件页面确认**：DSH → 插件（Plugins）列表里确认 `dsh-download-monitor` 处于已启用状态；启用后入口自动出现，无需重启。

![从右侧边栏「开始」页启动下载监控](docs/screenshots/start-guide.png)

> 图中为 DSH 右侧边栏「开始」页里的「下载监控」入口（Linux 版）。Windows 版入口位置相同。

## 各版本使用方法与注意事项

### Arch Linux / Linux 版

**适用环境**：Arch Linux（以及任何提供 `/proc` 的 Linux 发行版）+ DeepSeek Harness Desktop（web profile）。
已在 Arch Linux、DSH Desktop `0.2.3-alpha.2` 下实机验证。

**安装要求**

- 插件本体无第三方依赖，不需要 root/sudo；
- 逐连接速度依赖 `iproute2` 提供的 `ss`（Arch 默认已安装）；`ss` 缺失时自动退回 `/proc/<pid>/io` 的 `rchar` 近似值（面板会显示「近似值」）；
- 需要 systemd + cgroup v2（Arch 默认）才能识别脱离进程树的工具/子智能体进程；非 systemd 环境仍可按父进程链归属。

**使用方法**

- **监控范围**：`仅 DSH` 只统计 DSH 进程树（工具、命令行、后台任务、子智能体的下载）；`整机` 统计所有非虚拟网卡；`两者` 同时显示（曲线两条线）。
- **DSH 进程树** = Electron/Node 主进程的全部后代 + `/proc/<pid>/cgroup` 中带 `dsh-subprocess-<host pid>-` 标记的进程；DSH 主进程自身的模型流式连接默认隐藏（可在设置打开）。
- 卡片与面板显示：当前速度、曲线、本次累计/用时/平均速度、逐连接进度条与已接收字节。
- 设置保存在浏览器 `localStorage`（key：`dsh.download-monitor.settings.v1`）。

**注意事项**

- 连接明细只覆盖 **TCP**；QUIC/UDP 流量只体现在「整机」速度里。
- loopback 连接不计入；TUN/VPN 等虚拟接口被排除出整机统计（避免重复计数，因此代理场景下「整机」更接近物理网卡口径）。
- 显示的是**网络接收速度与字节数**，不是单个文件的百分比进度。
- 采样全部为只读操作（`/proc`、`ss`），不抓包、不发包、不需要提权；禁用插件即停止采样。
- 浅色主题未做截图级验证；清理浏览器数据会重置显示设置。

### Windows 版

**适用环境**：Windows 10/11 + Windows PowerShell 5.1 + DeepSeek Harness Desktop。`NetTCPIP`（`Get-NetTCPConnection`）与 `NetAdapter` 模块为可选：缺失或调用失败时自动回退到内置 .NET 网卡计数与 `netstat -ano` 连接枚举（v1.3.2 本地加固）。
状态：**v2.0.0 已在真实 Windows 11 Enterprise LTSC 2024 虚拟机中安装 DSH Desktop 0.2.2-rc.5 并验证**：完整版悬浮卡片/面板/设置、上下行显示、DSH 终端下载与上传均正常；精简版卡片也已在同一虚拟机验证。采样器另通过 GitHub Actions `windows-latest` 冒烟测试（含下载 + 上传两个方向）。详见 [`docs/VM-VERIFICATION.md`](./docs/VM-VERIFICATION.md)。
⚠️ 能力限制：`仅 DSH` 上下行速度为进程 I/O 近似值（见上），逐连接速度不可用；整机上下行速度准确。

**安装要求**

- 无需管理员权限；
- 首次启用时，插件把内置采样脚本写入 `%TEMP%\dsh-download-monitor-<pid>.ps1`，并以
  `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File <脚本>` 启动常驻采样进程；
- 若公司策略/杀毒软件拦截 PowerShell 脚本，卡片会显示「数据不可用」，面板可查看错误信息，需要放行该脚本或 PowerShell；
- 禁用/卸载插件时会结束采样进程并删除临时脚本。

**使用方法**

- 监控范围可选 **仅 DSH（默认）** / **整机** / **两者**；`仅 DSH` 为进程 I/O 近似值，默认只显示 DSH 进程树的连接；
- 连接列表随监控范围过滤（`整机` 时显示所有非 loopback 连接）；旧的「连接过滤」开关已移除；
- 「活动连接」列出进程名、远端地址、本地端口，但**速度列显示「—」**、无逐连接进度条；
- 卡片「常驻显示卡片」开启后，即使下载结束或右侧面板打开，卡片也会保持显示，刷新后仍保持；
- 其余交互（拖动卡片、面板、设置、位置记忆）与 Linux 版一致。

**注意事项**

- **不提供 DSH 进程树速度/逐连接速度**：Windows 普通权限没有逐进程/逐 socket 网络字节计数；精确逐进程流量必须使用管理员级 ETW/WFP，插件刻意不请求提权。这是系统能力限制，不是 bug。
- 曾尝试用 `Win32_Process.ReadTransferCount`（进程 I/O 读计数）估算 DSH 速度，但 GitHub Actions 实测显示该计数严重低估网络（链路峰值 11.8 MB/s 时估算仅 0.17 MB/s），v1.3.0 已撤回，避免误导。
- 连接过滤只影响列表展示，不改变整机速度的统计口径。
- 环回/VPN/TAP/vEthernet 等适配器按名称过滤；VPN 场景下「整机」速度可能只反映物理网卡，存在少量偏差。
- `Get-NetTCPConnection` 在旧系统或受限策略下可能不可用，此时自动改用 `netstat -ano` 解析连接（v1.3.2 本地加固）；两者都不可用时连接列表为空、整机速度仍可用。
- PowerShell 每 3 帧（约 3 s）枚举一次全部进程（通常 200–500 个），CPU 占用一般较低但仍建议观察；若异常请提 Issue。
- 杀毒软件可能对「写临时 .ps1 + 启动 PowerShell」敏感，可先手动审阅 `lib/windows.js` 中的脚本模板。

### 两版共同注意事项

- 本项目为 **AI 生成内容**（见文末声明），未经人工逐行审阅；生产环境使用前请自行审查。
- 快照只通过 DSH 同源 `/api` 路由暴露，受 DSH 会话认证保护；插件不向外发送任何数据。
- 插件不发起下载、不修改网络配置、不读取文件内容。

## 实现方法

### 总体架构

```
┌──────────────────────── DSH Host（Node 进程）────────────────────────┐
│ index.js  ── 平台分发 ──> lib/linux.js   （/proc + ss 采样）          │
│                     └──> lib/windows.js （PowerShell 子进程采样）     │
│        │                                                              │
│        └─ ctx.connection.fetch.register('/api/download-monitor/snapshot')
│                           │  JSON 快照（1 个/请求，GET/HEAD，需 DSH 会话认证）
└───────────────────────────┼──────────────────────────────────────────┘
                            │ 同源 fetch（相对路径 api/download-monitor/snapshot）
┌───────────────────────────▼──────────────────────────────────────────┐
│ Client（浏览器 Cordis 插件，client.js）                                │
│  · shell.overlay            → 悬浮卡片（可拖动、位置持久化）            │
│  · sidebarRightTabs + slots → 「下载监控」标签页（guide 入口 + 面板）   │
│  · localStorage             → 显示设置                                │
└──────────────────────────────────────────────────────────────────────┘
```

数据方向是单向的：Host **只读采样**，Client **只读渲染**；插件不发起下载、不上传任何数据。

### Host 采样

**Linux / Arch（`lib/linux.js`）**

- `/proc/net/dev`：过滤 `lo`、`Meta`、`tun*`、`docker*`、`veth*` 等虚拟接口，累加物理网卡接收字节增量 → 整机速度。
- `/proc` 进程表（`/proc/<pid>/stat` 的 `ppid`）：从 DSH 桌面根进程（Electron 主进程）做后代遍历；额外用 `/proc/<pid>/cgroup` 中的 `dsh-subprocess-<host pid>-` 标记识别 `systemd-run --scope` 启动的工具/任务/子智能体进程（双 fork 后仍可归属）。
- `ss -H -tinp`：解析 `ESTAB` 套接字的 `bytes_received`，按套接字做增量 → 逐连接速度；`ss` 缺失时退回 `/proc/<pid>/io` 的 `rchar` 近似值。
- 排除 loopback；DSH 主进程自身连接标记为 `internal`（默认隐藏，避免把模型流式输出当成下载）。
- 每 1 s 采样；连接需在最近 2.5 s 内有字节增长才会出现在列表中；速度用指数滑动平均平滑；任务 8 s TTL。

**Windows（`lib/windows.js`）**

- Host 启动一个常驻 `powershell.exe` 子进程，执行内置脚本，每 1 s 输出一行 JSON（JSON Lines）：适配器统计、TCP 连接、每 3 帧附带一次进程表。
- `Get-NetAdapter | ? Status -eq 'Up'` + `Get-NetAdapterStatistics`：网卡接收字节，Node 侧做 1 s 差分 → 整机速度；过滤 Loopback/VPN/TAP/vEthernet 等避免隧道流量重复计数。
- `Get-NetTCPConnection -State Established`：连接五元组与 `OwningProcess` → 连接列表。
- `Get-CimInstance Win32_Process`：`ProcessId/ParentProcessId/Name` → 进程树，识别 DSH 根进程与后代。
- 由于 Windows 无普通权限的逐进程/逐 socket 字节计数，快照中 `support.tree=false`，连接 `bps=null`；Client 自动降级（见上表）。

### Client

- 通过 `window.__ModuleLoader__.load({ id, factory })` 注册惰性模块；`apply(ctx)` 在浏览器 Cordis 中注册：
  - `shell.overlay` 槽位 → 悬浮卡片组件（Pointer Events 拖拽、`setPointerCapture`、位置写回设置）。
  - `ctx.sidebarRightTabs.register` + `sidebar.right.pane.tab` 槽位 → 「下载监控」页面与 guide 入口。
  - `ctx.locale` → 中英文文案；`localStorage` → 显示设置（key：`dsh.download-monitor.settings.v1`）。
- 每秒轮询快照；页面不可见时暂停轮询；面板打开时自动隐藏悬浮卡片。

## 协议

### 1. DSH 插件（Bundle）协议

- `package.json` 声明 `dsh.bundle.patch` 指向 `cordis.patch.yml`，安装器把它作为 bundle 插入 profile 的 Loader 层。
- `cordis.patch.yml` 使用 Loader 的 `insert` 补丁语法插入一行 Host 插件（`id: download-monitor`，`name: dsh-download-monitor`）。
- `package.json` 的 `dsh.client` 声明 Web 端模块：`platform: "web"`、`immediately: true`、`inject` 列出先激活的 Client 模块；`./client` 导出浏览器模块文件。
- Host 侧遵循 Cordis 插件协议：`export const inject = ['connection']`、`export function apply(ctx)`，所有注册通过 `ctx.effect` 管理生命周期。

### 2. 快照 HTTP 协议

| 项 | 值 |
|---|---|
| 路由 | `GET /api/download-monitor/snapshot`（另支持 `HEAD`） |
| 注册方式 | `ctx.connection.fetch.register({ path, methods, requestBody: 'buffered', fetch })`（DSH 精确 Fetch 路由协议） |
| 认证 | 由 DSH Web Server 的 `/api` 共享通道处理：仅已认证的 owner 会会话可访问，非 owner 返回 403 |
| 缓存 | `cache-control: no-store` |
| 响应 | `application/json; charset=utf-8`，每次请求返回最新快照 |
| 副作用 | 无；Host 不因请求而改变采样或发起网络请求 |

快照结构（版本 1）：

```jsonc
{
  "ok": true,
  "version": 1,
  "now": 1795790000000,
  "startedAt": 1795780000000,
  "sampleMs": 1000,
  "platform": "linux",                 // "linux" | "win32" | "darwin"
  "support": { "tree": true, "perConnectionBytes": true },
  // Windows: "platform": "win32", "support": { "tree": false, "perConnectionBytes": false, "reason": "..." }
  "backend": { "name": "powershell", "ok": true },   // 仅 Windows
  "ss": { "ok": true, "reason": null },               // 仅 Linux
  "tree": {
    "rootPid": 89340, "rootName": "deepseek-harness", "processes": 31,
    "bps": 1048576, "totalBytes": 123456789,
    "supported": true, "approx": false
  },
  "system": {
    "bps": 2097152, "totalBytes": 234567890,
    "interfaces": [{ "name": "wlp49s0f0", "bps": 2097152 }]
  },
  "tasks": [{
    "key": "511109|198.18.0.1:40224|198.18.1.28:443",
    "pid": 511109, "proc": "curl",
    "local": "198.18.0.1:40224", "remote": "198.18.1.28:443",
    "tree": true, "internal": false,
    "bytes": 51700000, "bps": 10485760, "ageMs": 8000
  }],
  "history": { "tree": [0, 524288], "system": [1024, 2097152] },
  "error": null
}
```

字段规则：

- `bps` / `bytes` 在能力不足时为 `null`（目前仅 Windows 的连接行）；`tree.bps` 在 Windows 为 `null`。
- `internal: true` 表示 DSH 主进程自身的连接（如模型流式输出），Client 默认隐藏。
- `history` 为最近约 120 个采样点（1 s/点），用于曲线。
- 未知字段应被忽略（向前兼容）；`version` 变化表示不兼容修改。

### 3. Linux 数据源协议

| 数据源 | 用途 | 关键字段 |
|---|---|---|
| `/proc/net/dev` | 整机接收速度 | `rx bytes`（每接口） |
| `/proc/<pid>/stat` | 进程树 | `comm`、`ppid` |
| `/proc/<pid>/cgroup` | 识别 DSH 临时 scope | 路径含 `/dsh-subprocess-<host pid>-` |
| `/proc/<pid>/io` | `ss` 缺失时的近似速度 | `rchar`（字节） |
| `ss -H -tinp` | 逐连接接收字节 | `ESTAB` 行 + `tcp_info` 的 `bytes_received:N` |

解析约定：

- socket 地址支持 `IPv4:port`、`[IPv6]:port` 与 `iface%` 后缀；
- 仅统计 `ESTAB`；丢弃 loopback（`127.*`、`::1`、`localhost`）与不可归属（`pid=0`）连接；
- `bytes_received` 为套接字生命周期累计值，客户端速度取 1 s 差分并做 EWMA（0.55/0.45）。

### 4. Windows 数据源协议（JSON Lines over PowerShell）

Host 与采样脚本之间是一个**面向行的 JSON 协议**：脚本每 1 s 打印一行紧凑 JSON，Node 按 `\n` 切分解析（`parsePowerShellFrame`）。非法行被忽略，脚本异常退出后 3 s 自动重启。

```jsonc
{ "t": 1795790000000,
  "adapters": [{ "name": "Ethernet", "description": "Intel ...", "rx": 123456789 }],
  "conns": [{ "localAddress": "10.0.0.2", "localPort": 50000,
              "remoteAddress": "203.0.113.5", "remotePort": 443, "pid": 4242 }],
  "procs": [{ "pid": 4242, "ppid": 100, "name": "curl.exe" }]  // 每 3 帧出现一次
}
```

| 字段 | 说明 |
|---|---|
| `t` | Unix 毫秒时间戳（来自 `DateTimeOffset::UtcNow.ToUnixTimeMilliseconds()`），用于差分 |
| `adapters[].rx` | 网卡累计接收字节；过滤虚拟/VPN 名称后求和与差分 |
| `conns[]` | `Get-NetTCPConnection -State Established` 的结果 |
| `procs[]` | `Get-CimInstance Win32_Process` 的结果（每 3 帧一次，节省 CPU） |

安全与生命周期：脚本内容由插件内置（非用户输入），以 `-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File` 启动，`windowsHide` 隐藏窗口；进程随 Host 退出而结束，临时脚本在 `dispose()` 中删除。**未使用**任何需要管理员权限的 ETW/WFP/pktmon 接口。

### 5. Client 扩展协议

| 扩展点 | 用法 |
|---|---|
| `window.__ModuleLoader__.load({ id, factory })` | 浏览器模块加载协议，`id` 必须等于包名 |
| `shell.overlay` 槽位 | 全局悬浮层；条目自行开启 `pointer-events` |
| `ctx.sidebarRightTabs.register({ id, kind, title, guide })` | 注册右侧边栏标签类型，`guide` 提供启动页入口 |
| `sidebar.right.pane.tab`（keyed 槽位） | 渲染该标签的页面主体 |
| `ctx.locale.register(ns, dicts)` + `ctx.locale.bind(ns)` | i18n；内置 `zh` / `en` 字典 |
| `localStorage` | 显示设置持久化（`dsh.download-monitor.settings.v1`） |

### 6. 开源协议（License）

本项目使用 **MIT License**，详见 [LICENSE](LICENSE)。作为 AI 生成内容，仓库不提供任何明示或默示担保；请在符合你所在组织政策的前提下使用。

## 设置项

| 设置 | 默认 | 说明 |
|---|---|---|
| 启用监控 | 开 | 关闭后停止轮询与采样展示 |
| 下载时自动弹出卡片 | 开 | 超阈值并持续 `showDelay` 后出现 |
| 常驻显示卡片 | 关 | 空闲时也显示卡片 |
| 有连接流量时也算活动 | 开 | 除速度阈值外的补充触发条件 |
| 监控范围 | 两者 | 仅 DSH / 整机 / 两者（Windows 只有「整机」） |
| 连接过滤 | 仅 DSH（Windows） | 仅 DSH 连接 / 全部连接；只影响连接列表展示 |
| 触发阈值 | 128 KB/s | 卡片弹出阈值 |
| 弹出延迟 / 收起延迟 | 0.6 s / 2.5 s | 防抖 |
| 刷新间隔 | 1000 ms | Client 轮询间隔 |
| 曲线时长 | 60 s | 速度曲线窗口 |
| 卡片最多连接 | 6 | 卡片中显示的连接行数 |
| 速度单位 | 自动 | 自动 / MB/s / Mbps |
| 连接列表 / 曲线 / 整机速度 / 主进程连接 | 开/开/开/关 | 显示开关 |
| 卡片位置 | 居中 | 右上 / 居中 / 右下 / 自定义（拖动后） |

## 已知限制

- **AI 生成**：代码与文档未经人工逐行审阅，请自行评估。
- **Windows 版没有 DSH 速度**：普通权限无法逐进程统计网络字节；连接列表可以过滤为「仅 DSH 连接」，但速度为「—」。曾验证过进程 I/O 近似方案，因严重低估网络而撤回（见 Windows 章节）。
- **Windows 采样器已通过 GitHub Actions windows-latest 冒烟测试（含真实下载）**，但完整 DSH Desktop 界面尚未在 Windows 上验证；建议按验收清单复测。
- 显示的是**网络接收速度与字节数**，不是单个文件的百分比进度。
- 连接明细只覆盖 TCP（整机速度包含 UDP/QUIC）。
- Linux 逐连接速度依赖 `iproute2` 的 `ss`；缺失时退回 `rchar` 近似值。
- Windows 逐进程网络字节需要管理员权限的 ETW，插件不请求提权。
- 虚拟网卡/VPN 流量在「整机」统计中按非虚拟网卡求和，可能存在少量偏差。

### Windows 复测清单（本版重点）

Windows 版已由用户在真机测试并反馈，本版修复后建议按下列步骤复测：

1. 在 DSH Desktop（Windows）安装/更新本插件并启用，右侧边栏「开始」页出现「下载监控」入口；
2. 用 DSH 终端执行 `curl -L --limit-rate 2M -o dl.bin <url>`，确认面板与卡片分别显示 **当前下行 / 当前上行**；
3. 用 DSH 终端执行 `curl --limit-rate 2M -T dl.bin <upload-url>`，确认上行数值上升、下行回落；
4. 检查「DSH 进程树（近似）」上下行与「整机」上下行同时出现，且连接列表可切换范围；
5. 安装精简版时只应出现右下角悬浮卡片（DSH 上下行），不应出现侧边栏标签页或面板；
6. 检查任务管理器里 `powershell.exe` 采样进程存在，禁用插件后消失。

## 自动化验证

| 检查 | 环境 | 结果 |
|---|---|---|
| 单元测试（4 个用例） | 任意平台 `node --test test/platform.test.mjs` | ✅ 通过 |
| Windows 采样器冒烟 | GitHub Actions `windows-latest`（真实 Windows Server + PowerShell 5.1） | ✅ 通过（基础 run [`46098942820`](https://github.com/shiyun1023/dsh-DownloadMonitor/actions/runs/46098942820)、真实下载 run [`46099279801`](https://github.com/shiyun1023/dsh-DownloadMonitor/actions/runs/46099279801)、v1.3.0 run [`46099605494`](https://github.com/shiyun1023/dsh-DownloadMonitor/actions/runs/46099605494)） |
| Windows 11 桌面 VM（采样器） | 本机 QEMU/KVM + Windows 11 Enterprise LTSC 2024（26100.1742）+ Node 22.14 | ✅ 单元测试 7/7、下载+上传冒烟通过（下载峰值 3.37 MB/s、DSH 近似 2.07 MB/s；上传 DSH 近似 1.02 MB/s） |
| Windows 11 DSH Desktop（完整版 + 精简版） | 同一 VM + DSH Desktop 0.2.2-rc.5 | ✅ 完整版：DSH 终端下载 2.01 MB/s（↑0）、上传 1.98 MB/s（↓7.94 KB/s）分别在面板/卡片显示；精简版卡片显示 ↓/↑ 且可拖动；见 [`docs/VM-VERIFICATION.md`](./docs/VM-VERIFICATION.md) |
| Linux 实机运行 | Arch Linux + DSH Desktop 0.2.3-alpha.2 | ✅ 通过（卡片/面板/下载场景截图） |
| Windows 完整 DSH 界面 | — | ⚠️ 未验证（UI 与 Linux 共用同一套 Client 代码；Windows CI 覆盖采样器与 Host/Node 契约） |

Windows CI 的步骤：打印 PowerShell 版本、网卡与 TCP 连接数 → `node --test test/platform.test.mjs` → `node test/windows-smoke.mjs`（启动真实常驻 PowerShell 采样器，并用 `curl.exe` 以 2 MiB/s 下载 20 MB 制造真实流量：校验整机速度上升、下载进程出现在连接列表且归属 DSH 进程树、Windows 不输出进程树速度）。

> CI 还顺带验证并否决了「进程 I/O 读计数近似 DSH 速度」的方案：真实链路峰值 11.8 MB/s 时估算仅 0.17 MB/s，因此 v1.3.0 撤回该近似值，改为「整机速度 + DSH 连接过滤」。

工作流：`.github/workflows/windows-smoke.yml`，每次向 `main` push 自动运行，也可在 Actions 页手动触发（`workflow_dispatch`）。最近一次运行：https://github.com/shiyun1023/dsh-DownloadMonitor/actions/workflows/windows-smoke.yml

Windows 11 桌面虚拟机的验证环境、安装注意事项、完整命令与原始输出见 [`docs/VM-VERIFICATION.md`](./docs/VM-VERIFICATION.md)（原始冒烟日志：[`docs/windows-vm-smoke.log`](./docs/windows-vm-smoke.log)）。

## 隐私与安全

- 采样只读取本机内核/系统统计（`/proc`、`ss`、PowerShell cmdlet），**不抓包、不修改网络**。
- 快照仅通过 DSH 同源 `/api` 路由提供，受 DSH 会话认证保护；插件不向任何第三方服务器发送数据。
- 设置仅保存在浏览器 `localStorage`。
- Windows 采样脚本为插件内置内容，写入系统临时目录，卸载时删除。

## 本地加固（v1.3.2 – v1.4.0，未上游）

本目录在 upstream v1.3.1 基础上做了本地加固，只改 `lib/windows.js`、`test/platform.test.mjs` 与版本号：

- **自愈**：PowerShell 采样进程崩溃、退出或 15 s 不出帧时，自动结束并按 3/6/12/24 s 退避重启，卡片不再永久停在「数据不可用」；
- **降级路径**：`NetAdapter` / `NetTCPIP` 模块缺失或调用失败时，网卡计数回退 `.NET NetworkInterface`（IPv4+IPv6 求和），连接枚举回退 `netstat -ano`；
- **分区容错**：单段采样异常只写进帧的 `err` 字段（快照 `error`），不再中断 JSON 流；
- **网卡过滤**：同时按名称与描述过滤 TUN/Wintun/WireGuard/Hyper-V 等虚拟网卡，代理 TUN 不再被重复计入「整机」；
- **临时脚本清理**：启动时清掉崩溃宿主留下的 `dsh-download-monitor-<pid>.ps1`（宿主进程已不存在且文件超过 30 s）；
- 新增 3 个单元测试（网卡过滤、隧道网卡与 err 帧、陈旧脚本清理）。

### v1.4.0 本地改动

- **监控范围恢复「仅 DSH」并设为默认**：Windows 用 DSH 进程树的进程 I/O 读写计数近似（下载落盘→下行、上传读取→上行），快照新增 `tree.upBps` / `tree.downBps`，UI 标注「近似值」；
- **移除「连接过滤」**：连接列表直接跟随监控范围（`仅 DSH` 只列树内连接）；
- **修掉速度单位抖动**：显示速度做指数平滑，自动单位加滞回（MB/s 保持到 <0.7 MB/s 才回落 KB/s），不再出现 MB/s 与 B/s 反复横跳。

## 开发与测试

```bash
# 单元测试（任意平台；Windows 采样器用合成帧测试）
node --test test/platform.test.mjs

# 语法检查
node --check index.js && node --check client.js

# 在 DSH 中本地安装：插件（Plugins）→ 添加插件 → 选择本目录
```

环境：DeepSeek Harness Desktop `0.2.3-alpha.2`，Arch Linux（内核 7.3，Node 内置）。Windows 建议 Windows 10/11 + PowerShell 5.1+。

## 目录结构

```
.
├── index.js              # Host 入口：平台分发 + 快照路由
├── client.js             # Client：悬浮卡片、侧边栏面板、设置、i18n
├── lib/
│   ├── linux.js          # Linux/Arch 采样器（/proc + ss）
│   └── windows.js        # Windows 采样器（PowerShell JSON Lines）
├── cordis.patch.yml      # Bundle 补丁
├── locale/{zh,en}.json   # 插件管理器元数据
├── docs/                 # DETAIL 文档、预览图、截图
├── test/                 # node --test 单元测试
├── icon.svg
├── package.json
├── LICENSE
└── README.md
```

## AI 生成声明

- 本仓库全部内容（源码、文档、SVG 图标、README、测试与截图）由 AI 在 **DeepSeek Harness** 会话中生成（编码 Agent 模型：`deepseek-flash`），提交历史与提交说明中同样标注了 AI 生成。
- 生成过程中进行了运行时验证（Arch Linux 实机安装、下载场景截图、单元测试）与一次自评审，但**不构成质量保证**。
- 若你发现错误或安全问题，欢迎提交 Issue / PR；维护者可能同样由 AI 辅助完成。
