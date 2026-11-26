# 此地有虫 · Hugo 个人博客

一个由 Hugo 编译的静态个人博客，可部署到 GitHub Pages。文章内容统一保存在 `content/posts` 下的 Markdown 文件中，页面结构由 `layouts` 中的模板生成。

## 站点标识

页头使用 `static/bug-logo.png` 中的透明背景虫虫标识，基于提供的原图通过内置 imagegen 工具制作。制作要求：保留虫虫轮廓、触角、半睁眼、微笑与身体分节，将黑色改为玫红色 `#d23669`，去除纸张背景，不添加文字、阴影或装饰。页头通过 CSS 遮罩跟随主题强调色，深色模式下为浅粉色 `#ffa7c4`。

浏览器图标使用同一标识导出的 `static/icon.png`（256 × 256）与 `static/favicon.ico`（16、32、48 px），移动设备书签图标为 `static/apple-touch-icon.png`（180 × 180）。

## 本地预览

先安装 Hugo，然后运行：

```bash
hugo server
```

默认访问 `http://localhost:1313/`。修改 Markdown 或模板后，页面会自动刷新。

## 新增文章

在 `content/posts` 新建 Markdown 文件，并填写 front matter：

```yaml
---
title: "文章标题"
date: 2026-07-21T12:00:00+08:00
description: "显示在首页的副标题。"
draft: false
---
```

正文直接使用 Markdown 编写。首页会自动按发布日期倒序生成文章列表。

## 发布到 GitHub Pages

1. 在 GitHub 新建仓库并推送本项目。
2. 在仓库 **Settings → Pages** 中将 Source 设为 **GitHub Actions**。
3. 推送到 `main` 后，`.github/workflows/hugo.yml` 会自动安装 Hugo、构建并发布站点。
