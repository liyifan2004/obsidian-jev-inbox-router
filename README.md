# JEV Inbox Router

[English](README.en.md) | **简体中文**

<p align="center"><b>用 JEV 判断「这条笔记属于哪一类」，然后把它送到对应的文件夹。它不替你写任何内容。</b></p>

[![Release](https://img.shields.io/github/v/release/liyifan2004/obsidian-jev-inbox-router?style=flat-square)](https://github.com/liyifan2004/obsidian-jev-inbox-router/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![Obsidian plugin](https://img.shields.io/badge/Obsidian-Plugin-purple?style=flat-square)](https://obsidian.md)

## 功能

- **[分类与去向](docs/user-guide.md#它做什么)**：六个可配置的分类（A 永久知识 / B 产品灵感 / C 待研究 / D 待办事项 / E 引用资料 / F 应该删除），每个都能指定目标文件夹。
- **[结果呈现](docs/user-guide.md#它怎么呈现结果)**：状态栏建议、笔记内判断块、可被 Dataview 聚合的 frontmatter。
- **[建议模式](docs/user-guide.md#建议模式默认)**：默认只给建议不动文件，你点「接受」才移动。
- **[组织方式预设](docs/user-guide.md#组织方式预设)**：内置极简收件箱 / PARA / 卡片盒 / GTD / 约翰尼十进制 / LYT 六套分类方案。
- **[自动分流](docs/user-guide.md#用法)**：收件箱批量处理，可设延迟与确认。
- **[安全边界](docs/user-guide.md#安全边界)**：永不删除文件；双门槛才自动移动；自动分流默认关闭。

## 安装

JEV Inbox Router 已提交 Obsidian 社区插件商店审核，目前仍在审核中；审核通过前请使用下面的手动安装。

手动安装（需要 **Obsidian 1.13.0 或更高版本**）：从 [最新版本](https://github.com/liyifan2004/obsidian-jev-inbox-router/releases/latest) 下载 `main.js`、`manifest.json`、`styles.css`，放入 `.obsidian/plugins/jev-inbox-router/` 后重新加载 Obsidian。

首次使用需要在设置页填入 TypeSafe 的 API Key（[获取地址](https://console.typesafe.ai/settings/keys)）。

## 文档

- [使用指南](docs/user-guide.md) —— 完整说明：用法、配置、安全边界、已知限制
- [更新日志](https://github.com/liyifan2004/obsidian-jev-inbox-router/releases)
- [问题反馈](https://github.com/liyifan2004/obsidian-jev-inbox-router/issues)

## 网络使用

| 项目 | 说明 |
|---|---|
| 远程服务 | `POST https://api.typesafe.ai/v1/systemone`（可在设置里改为自建代理端点） |
| 目的 | 对笔记做分类判断，决定去向；不生成或改写正文 |
| 发出什么 | 笔记标题、库内路径、正文前 4200 字 + 后 1800 字（最多 6000 字）、你自写的 frontmatter、分类名称与判据描述，以及请求头里的 API Key |
| 不发出什么 | 插件自己写的判断信息块与 `jev-*` frontmatter 字段 |
| 怎么关闭 | 清空 API Key，或保持「自动分流」关闭（默认关闭）、不运行相关命令；此时插件不会发起网络请求 |

## 许可证

[MIT](LICENSE)
