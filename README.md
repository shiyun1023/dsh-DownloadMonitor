# dsh-DownloadMonitor

[![AI-GENERATED](https://img.shields.io/badge/Project-AI--generated-8b5cf6)](#ai-生成声明) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE) [![Windows smoke](https://github.com/shiyun1023/dsh-DownloadMonitor/actions/workflows/windows-smoke.yml/badge.svg)](https://github.com/shiyun1023/dsh-DownloadMonitor/actions/workflows/windows-smoke.yml)

DeepSeek Harness（DSH）的下载/上传监控插件：**分别显示下行和上行**，提供悬浮卡片与右侧面板。

> [!WARNING]
> **AI-GENERATED / AI 生成内容**
> 本仓库代码、文档与图标均由 AI 在 DeepSeek Harness 会话中生成，仅经过自动测试与实机验证，**未经人工逐行审阅**。使用前请自行审查；本仓库不代表任何官方产品。

## 四个发布版本（v2.0.1）

| 版本 | 系统 | 内容 |
|---|---|---|
| [Arch Linux 完整版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.1-arch-full) | Linux/Arch | 卡片 + 面板 + 设置；精确整机/DSH/逐连接上下行 |
| [Windows 11 完整版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.1-windows-full) | Windows 11 | 卡片 + 面板 + 设置；精确整机上下行、近似 DSH 上下行 |
| [Arch Linux 精简版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.1-arch-lite) | Linux/Arch | 仅悬浮卡片，只显示 DSH 上下行 |
| [Windows 11 精简版](https://github.com/shiyun1023/dsh-DownloadMonitor/releases/tag/v2.0.1-windows-lite) | Windows 11 | 仅悬浮卡片，只显示 DSH 上下行（近似） |

## 功能

- **上下行分开**：卡片和面板都显示 `↓ 下行` / `↑ 上行`，曲线也是双系列。
- **两个监控范围**：`仅 DSH`（默认，DSH 进程树）与 `整机`，也可选两者。
- **Linux/Arch 精确**：整机 `/proc/net/dev` rx/tx；DSH 树与逐连接用 `ss` 的 `bytes_received`（下行）/ `bytes_acked`（上行）。
- **Windows 11**：整机速度精确（网卡 ReceivedBytes / SentBytes）；DSH 上下行是**磁盘 I/O 近似值**，见下方限制。
- **卡片**：可拖动、位置记忆、可常驻；**面板**：历史曲线、连接表格、范围切换和显示设置。
- **精简版**：只保留一张卡片，只显示 DSH 上下行，无侧边栏、无面板、无设置。

## 原理（简述）

DSH 插件每秒采样一次，在本地通过 `/api/download-monitor*/snapshot` 返回 JSON；客户端只渲染，不发起下载、不向外发送数据。

- **Linux**：读 `/proc/net/dev` 的接收/发送字节；用 `ss -tinp` 取每个 TCP socket 的 `bytes_received` / `bytes_acked`；用 `/proc/<pid>` 与 `dsh-subprocess-<pid>-*.scope` cgroup 识别 DSH 进程树。
- **Windows**：启动常驻 PowerShell，读 `Get-NetAdapterStatistics` 的 ReceivedBytes/SentBytes、`Get-NetTCPConnection` 的连接与 PID，并用 `GetProcessIoCounters` 取 DSH 树内进程的读写计数：**写≈下行、读≈上行**。
- **为什么 Windows 只能近似**：普通权限没有逐进程/逐 socket 网络字节计数；精确实现需要管理员级 ETW/WFP，插件刻意不请求提权。

## 安装

1. 从 [Releases](https://github.com/shiyun1023/dsh-DownloadMonitor/releases) 下载对应系统的 zip；
2. 解压；
3. DSH → **Plugins** → **Add plugin** → 选择解压出的 `dsh-download-monitor` 目录；
4. 启用即可。

## Windows 使用限制（重要）

Windows 的「DSH 上下行」**不是真实网络速度**，而是树内进程磁盘 I/O 的近似：

- `curl -o 文件`、浏览器下载这类**落盘**的流量，数值接近真实；
- 纯 socket 流（例如模型 token 流式输出，不落盘）基本为 0；
- 判断实际网速请看「整机」范围或完整版的整机数值；
- 需要精确逐进程流量只能使用管理员级 ETW/WFP。

完整版面板会明确标注「近似值」；精简版卡片显示 `≈`。

## 设置（完整版）

监控范围、刷新间隔、曲线时长、单位、弹出/收起延迟、卡片位置/常驻、连接列表开关、显示阈值等，保存在浏览器 `localStorage`。

## 验证

- 单元测试 **7/7**：帧解析、网卡过滤、合成帧采样、陈旧脚本清理、lite/full 采样器一致性。
- Windows 冒烟测试：真实 PowerShell 采样器 + 真实 20 MB 下载 + 真实上传，CI 通过。
- Windows 11 Enterprise LTSC 2024 虚拟机 + DSH Desktop 0.2.2-rc.5：完整版与精简版均安装运行；DSH 终端下载显示约 **2.01 MB/s**、上传约 **1.98 MB/s**；精简版卡片正常。
- 另有第三方 Windows 双版本测试报告：7/7 单元测试、两版冒烟测试均通过；Windows 进程树近似与纯 socket 流量限制已在上文说明。
- 细节见 [`docs/VM-VERIFICATION.md`](docs/VM-VERIFICATION.md)。

## 已知限制（摘要）

- Windows 的 DSH 上下行为进程 I/O 近似，非真实网络字节；整机速度才准确。
- Windows 逐连接速度不可用（只有连接列表）。
- 连接明细只覆盖 TCP；整机速度包含 QUIC/UDP。
- Linux 逐连接速度依赖 `iproute2` 的 `ss`。
- 虚拟网卡/VPN 流量在「整机」统计中可能略有偏差。

## 开发与测试

```bash
node --test test/platform.test.mjs   # 单元测试
node test/windows-smoke.mjs          # Windows 真机/CI 冒烟（下载 + 上传）
python3 tools/build-releases.py      # 构建 4 个发布包到 dist/
python3 tools/sync-lite-libs.py      # 同步 lite/lib 与完整版采样器
```

## AI 生成声明

本项目为 AI 生成内容，未经人工逐行审阅；AI 标注见 `package.json`（`aiGenerated: true`）、源码头部、提交信息、Release 说明与本文。使用风险自负；LICENSE 为 MIT。
