# Windows 11 虚拟机验证记录（AI 生成）

> **AI 生成声明**：本文由 AI 在 DeepSeek Harness 会话中生成，未经人工逐行审阅。测试环境、命令与输出均来自 2026-11-29 的真实运行记录；但虚拟机为本机搭建，不能替代你在自己 Windows 机器上的复测。
>
> 对应版本：`v1.3.1`（插件代码与 `v1.3.0` 相同，本版仅补充验证记录与文档）。

## 为什么做这次验证

v1.3.0 起，Windows 版只承诺两件事：

1. **整机下载速度**是精确值（`Get-NetAdapterStatistics`）；
2. **连接列表**可以按「仅 DSH 连接 / 全部连接」过滤；
3. **不提供** DSH 进程树速度与逐连接速度（普通权限下 Windows 没有逐进程网络字节计数）。

GitHub Actions 的 `windows-smoke` 已经验证了采样器逻辑，但无法验证真实桌面环境。这次在本机用 QEMU/KVM 安装真实 Windows 11，直接把插件仓库放进虚拟机，用 Node 运行测试套件和真实下载冒烟测试。

## 测试环境

| 项目 | 值 |
|---|---|
| 宿主机 | Arch Linux，16 vCPU，30 GiB RAM；QEMU 11.1.3 + KVM |
| 固件 / TPM | OVMF（4 MB）；swtpm 0.10.2（`tpm-tis`） |
| 客机系统 | Windows 11 Enterprise LTSC 2024 Evaluation，10.0.26100.1742 |
| 客机硬件 | 8 vCPU、6 GiB RAM、64 GiB NVMe、`e1000e` 网卡、VNC 显示 |
| Node | Windows x64 22.14.0（便携版） |
| 插件仓库 | `download-monitor.tar.gz`（排除 `.git`/`node_modules`） |
| 安装方式 | GUI 安装；安装前在 WinPE 中用 `LabConfig` 绕过 TPM/安全启动检查（swtpm `tpm-tis` 未被安装程序识别为 TPM 2.0，属于本机 QEMU 配置问题，不是插件问题） |
| OOBE | `start ms-cxh:localonly` 创建本地管理员 `tester` |
| 远程执行 | WinRM Basic over HTTP（QEMU 端口转发 `127.0.0.1:15985`） |

> 说明：v1.3.0 撤回的「进程 I/O 计数近似」在真实 Windows 上的表现与此前 GitHub Actions 一致：网络流量不会被可靠计入进程 I/O。因此本机验证只验证诚实版契约，没有重新引入近似值。

## 执行的命令

在虚拟机内：

```bat
cd /d C:\dsh-test\repo
C:\dsh-test\node-v22.14.0-win-x64\node.exe --test test/platform.test.mjs
C:\dsh-test\node-v22.14.0-win-x64\node.exe test/windows-smoke.mjs
```

`test/windows-smoke.mjs` 会启动真实的常驻 PowerShell 采样器，用 `curl.exe` 以 2 MiB/s 下载 20 MB，然后断言：整机速度上升、下载进程出现在连接列表且归属 DSH 进程树、Windows 不输出进程树速度。

## 结果

### 单元测试：4/4 通过

```text
# tests 4
# suites 0
# pass 4
# fail 0
# cancelled 0
# skipped 0
# todo 0
```

覆盖：JSON Lines 帧解析（合法/非法）、Windows 采样器（整机速度、连接归属、无进程树速度）、Linux 采样器元数据。

### Windows 采样器冒烟：通过

两次运行均通过，下面是其中一次的完整输出（原始日志见 [`windows-vm-smoke.log`](./windows-vm-smoke.log)）：

```text
baseline: {"baselineTree":0,"baselineSystem":0,"treeProcesses":123}
during download: {
  "downloaderPid": 2460,
  "downloaderExitCode": null,
  "downloaderStderr": "",
  "peakSystem": 2240943,
  "peakTree": 0,
  "baselineTree": 0,
  "baselineSystem": 0,
  "childTask": {
    "proc": "curl.exe",
    "tree": true,
    "remote": "198.18.1.26:443"
  },
  "treeBps": null,
  "systemBps": 2226938,
  "tasks": 11,
  "error": null
}
[ok] windows sampler smoke test passed
```

结论：

- 真实 Windows 11 下 PowerShell 采样器可启动，读取到物理网卡与约 120 个进程；
- 下载期间整机峰值速度约 **2.2 MB/s**（另一次约 3.5 MB/s），与测试下载限速/网络代理相符；
- `curl.exe` 出现在连接列表且 `tree: true`（属于 DSH 进程树），远端是代理地址 `198.18.1.26:443`；
- `tree.bps` 为 `null`、`peakTree` 为 0，符合 v1.3.0 的诚实声明；
- `error` 为 `null`，采样器正常退出。

## 未覆盖的部分

- **完整 DSH Desktop（Windows）界面**：我没有可用的 Windows 版 DSH Desktop 安装包，因此无法在虚拟机里启动 DSH 并截图验证悬浮卡片/侧边栏；已验证的是 Windows 采样器、Host/Node 契约和单元测试，UI 代码与 Linux 版共用，Linux 侧已实机验证。
- **WinRM 与本机测试辅助配置**只用于这次验证，不属于插件。
- 虚拟机使用 `LabConfig` 绕过 TPM/安全启动检查，因此不能据此说「Windows 11 在 QEMU 上可直接安装」；它只影响测试环境搭建。
- 采样器依赖 `Get-NetAdapterStatistics`、`Get-NetTCPConnection`、`Win32_Process`；精简系统/组策略受限环境可能需要复测。

## 复现要点

1. 在真实 Windows 11 上安装 Node 22+；
2. 解压本仓库；
3. 运行上面的两条命令；
4. 如果 `windows-smoke` 的外网下载失败，可先确认 `curl.exe https://speed.cloudflare.com` 可达，或把 `test/windows-smoke.mjs` 里的 `DOWNLOAD_URL` 换成本地 HTTP 文件（测试逻辑不变）。

## AI 生成标注

本文、测试记录与相关提交均为 AI 生成内容；仓库 `README.md`、`package.json`、源码头部、提交信息与 Release 说明中均有 AI 生成标注。
