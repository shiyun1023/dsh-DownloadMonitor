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


## Windows 11 DSH Desktop 界面验证（v2.0.1）

v2.0.1 另外在同一个 Windows 11 虚拟机中安装了 **DeepSeek Harness Desktop 0.2.2-rc.5**，分别安装完整版和精简版插件并验证界面：

- **完整版**（`dsh-download-monitor` v2.0.0）：
  - Plugins → Add plugin 选择本地目录安装并启用；
  - 右侧边栏「开始」页出现「Download monitor」入口；
  - 面板同时显示 **Current download speed / Current upload speed**；
  - 用 DSH 内置终端执行 `curl -L --limit-rate 2M -o dl.bin http://10.0.2.2:18080/test-download.bin`：
    - 面板读数：下行 **2.01 MB/s**、上行 0；DSH 进程树近似 ↓2.01 MB/s ↑0；整机 ↓2.15 MB/s ↑3.2 KB/s；
  - 用 DSH 内置终端执行 `curl --limit-rate 2M -T dl.bin http://10.0.2.2:18081/upload`：
    - 面板读数：下行 7.94 KB/s、上行 **1.98 MB/s**；DSH 进程树近似 ↓7.94 KB/s ↑1.98 MB/s；整机 ↓89.6 KB/s ↑1.99 MB/s；
  - 悬浮卡片同样显示 `↓/↑` 两行，图例区分「下行/上行」。
  - 截图：[`windows-panel-updown.png`](./screenshots/windows-panel-updown.png)
- **精简版**（`dsh-download-monitor-lite` v2.0.0）：
  - 只注册悬浮卡片，不注册侧边栏/面板/设置；
  - 卡片位于右下角，显示 `↓ down` / `↑ up` 两行与 `≈` 近似标记；可拖动并保存位置；
  - 在 DSH 终端下载时卡片显示 **↓1.94 MB/s ↑0 B/s**。
  - 截图：[`windows-lite-card.png`](./screenshots/windows-lite-card.png)

> 这些读数来自 Windows 的**进程 I/O 近似**（DSH 终端里的 curl 是 DSH 子进程；读=上行、写=下行）：终端下载/上传文件时与整机速度接近，但纯 socket 流（例如模型 token 流）不会被计入。完整版与精简版共享同一份采样器，这一限制对两者相同。

## 外部 Windows 双版本测试报告摘要（2026-11-29）

用户提供了一份 Windows 11 + DSH Desktop 0.2.2-rc.5 的双版本测试报告，结论与本仓库一致：

- 仓库单元测试 **7/7**、两版 Windows 冒烟测试（真实 20 MB 下载 + 真实上传）均通过；
- Host 契约：两版路由正确（`/api/download-monitor/snapshot` / `...-lite/snapshot`），`support.tree=true`、`treeApprox=true`；
- Client 契约：完整版注册 `shell.overlay` + `sidebarRightTabs(downloads)`，精简版只注册悬浮卡片；
- 报告再次确认 Windows「DSH 上下行」是**磁盘 I/O 近似**：20 MB 直接进内存（不落盘）时整机 5.84 MB/s、DSH 树约 16 KB/s；`curl -o` 写文件时才接近真实。README 已据此把限制写清楚。

报告指出的文档矛盾（旧「Windows 没有 DSH 速度」）与 lite/full 采样器副本不同步问题，已在 v2.0.1 修正：README 重写为精简版，lite 采样器改为从完整版同步并加了防漂移测试。

## 未覆盖的部分

- 本文早期的采样器验证使用 Node 便携版 + 命令行，不涉及 DSH 界面；v2.0.1 已补充 DSH Desktop 界面验证（见上一节）。
- **Windows 版 DSH 上下行仍是近似值**：见上文限制，纯 socket 流不计入；精确逐进程流量需要管理员级 ETW/WFP，插件不请求提权。
- 精简版在 Linux 上也只做过程序级验证（与完整版共用采样器和卡片逻辑），Windows 虚拟机已验证卡片；未在 Arch 实机上单独截图精简版。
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
