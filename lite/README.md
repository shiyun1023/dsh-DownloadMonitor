# dsh-download-monitor-lite (AI-generated)

> **AI 生成声明**：本插件与文档由 AI 在 DeepSeek Harness 会话中生成，未经人工逐行审阅。

只保留一张悬浮卡片，显示 **DSH 进程树的上行 / 下行速度**；没有侧边栏、面板、历史曲线和设置。

- **Arch Linux**：精确（`ss` 的 `bytes_received` / `bytes_acked`）。
- **Windows 11**：进程 I/O 近似（读≈上行、写≈下行，含磁盘 I/O）；纯 socket 流（模型 token）基本为 0，卡片显示 `≈`。真实网速请用完整版的「整机」范围。
- 卡片可拖动，位置保存在 `localStorage`。

## 安装

1. 解压发布包；
2. DSH → Plugins → Add plugin → 选择解压出的 `dsh-download-monitor` 目录；
3. 启用后右下角出现卡片。
