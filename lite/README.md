# dsh-download-monitor-lite (AI-generated)

> **AI 生成声明**：本插件与本文档由 AI 在 DeepSeek Harness 会话中生成，未经人工逐行审阅。

只保留一张悬浮卡片，显示 **DSH 进程树的上行 / 下行速度**；没有右侧边栏、没有面板、没有历史曲线和设置页。

- **Arch Linux / Linux**：来自本机采样器的精确 DSH 进程树流量；
- **Windows 11**：普通权限下没有逐进程网络计数，数值来自进程 I/O 计数近似（读=上行、写=下行，含磁盘 I/O），卡片上会显示 `≈`；整机速度不在精简版中显示；
- 卡片可拖动，位置保存在 `localStorage`。

## 安装

1. 解压发布包；
2. DSH → Plugins → Add plugin → 选择解压目录；
3. 启用后右下角出现卡片。

## 验证

- `node --check index.js && node --check client.js`
- 完整版仓库中的采样器测试复用同一份 `lib/` 实现；Windows 真机/虚拟机验证见主仓库 `docs/VM-VERIFICATION.md`。
