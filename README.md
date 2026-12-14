# 此地有虫 · Hugo 个人博客

博客页面由 Hugo 生成，文章从阿里云 OSS 读取 Markdown。网站发布一次读取功能后，新增、修改或撤下文章只需更新 OSS，不需要重新发布网站代码。本地 `content/posts` 保留 Markdown 编辑源及图片，也用于生成原有文章地址的静态回退页面。

## 站点标识

页头使用 `static/bug-logo.png` 中的透明背景虫虫标识，基于提供的原图通过内置 imagegen 工具制作。制作要求：保留虫虫轮廓、触角、半睁眼、微笑与身体分节，将黑色改为玫红色 `#d23669`，去除纸张背景，不添加文字、阴影或装饰。页头通过 CSS 遮罩跟随主题强调色，深色模式下为浅粉色 `#ffa7c4`。

浏览器图标使用同一标识导出的 `static/icon.png`（256 × 256）与 `static/favicon.ico`（16、32、48 px），移动设备书签图标为 `static/apple-touch-icon.png`（180 × 180）。

## 本地预览

右上角的月亮／太阳按钮可切换日间与暗夜模式。首次访问跟随系统配色，手动切换后在当前浏览器中记住选择；首页、文章页与其他已打开的标签页保持一致。主题在页面绘制前应用，避免刷新时闪出另一种背景。

先安装 Hugo 和 Node.js，再运行：

```bash
npm ci
npm run build:client
hugo server
```

默认访问 `http://localhost:1313/`。页面使用 OSS 中已发布的文章；只修改本地 Markdown 不会直接改变线上内容。修改读取器代码后重新执行 `npm run build:client`。需要只查看本地文章时，可在浏览器禁用 JavaScript 后查看原有 `/posts/.../` 页面。

## 新增文章

在 `content/posts/my-new-post/index.md` 新建 Markdown 文件，配图放在同一目录，并填写 front matter：

```yaml
---
title: "文章标题"
date: 2026-07-21T12:00:00+08:00
slug: "my-new-post"
description: "显示在首页的副标题。"
draft: false
---
```

正文直接使用 Markdown 编写，图片使用 `![](001.jpg)` 这样的相对路径。`slug` 是稳定的文章编号，使用小写英文、数字与短横线；`date` 保留真实发表时间及 `+08:00` 时区。

登录本机的阿里云 CLI 后发布这一篇：

```bash
npm run publish:content -- content/posts/my-new-post/index.md
```

命令自动上传 `.md` 和图片、合并线上文章目录，并逐项读回校验。刷新博客即可看到更新，无需 git push、Hugo 构建或网站部署。编辑已有文章后运行同一命令即可更新；将 `draft: true` 后运行该命令，会从线上目录撤下该文，但保留历史文件供恢复。未出现在本次命令中的线上文章会保留。

不传文件路径时，会发布本地全部文章；只准备本地结果而不上传时，用 `npm run prepare:content`。准备文件与发布记录位于已忽略的 `.content-build/`。上传账号使用本机 Aliyun CLI 的 `halfbvg-assets` profile，凭据不进入仓库或浏览器。生产配置见 `content-store.json`。

## OSS 内容目录

Bucket 为 `halfbvg-art-assets`，独立前缀为 `blog/`，公开访问地址为 `https://assets.halfbvg.com/blog/`：

```text
blog/
├── index.json                         # 当前文章目录，不长期缓存
├── posts/<slug>/<内容版本>/index.md    # 原始 Markdown，包含 YAML 文件头
├── posts/<slug>/<内容版本>/cover.jpg
├── posts/<slug>/<内容版本>/001.jpg
└── history/<发布版本>.json             # 文章目录历史与回滚依据
```

先上传、校验文章及图片，最后更新 `index.json`。文章版本目录不可变，修改文章会生成新路径，避免旧缓存。发布前后会检查远程目录基线，但它不是分布式锁：同一时刻只运行一个发布命令。回滚时使用 `.content-build/<版本>/previous-index.json`，先核对它对应的历史资源仍存在，再恢复目录；不删除文章历史。

文章阅读地址为 `/read/?id=<slug>`，无需为每篇新文章创建网页。旧 `/posts/<slug>/` 地址继续可用，并会读取最新 OSS 版本。新增文章依赖浏览器 JavaScript；静态 RSS、sitemap 及无 JavaScript 回退页面仍在网站构建时更新，单独发布 OSS 内容不会自动重建它们。

## 公众号旧文

「知秋伊叶」的 28 篇旧文直接加入博客首页，与其他文章按原始发表时间倒序排列，年份之间用小号年份与细线分隔，不设独立旧文列表。文章在 `content/posts/<日期>-<slug>/index.md` 中按 Hugo page bundle 保存，沿用原始发表时间、标题、署名和摘要；原栏目保存在 front matter。公众号来源以纯文字标注，博客不保留微信原文链接。2019 年的测试文章《这是标题》已设为草稿，从线上目录撤下，不生成公开页面；本地与 OSS 历史版本仍可恢复。

29 张封面与 6 张正文配图保存在对应文章目录，正文引用同目录图片，阅读时不依赖微信图片外链。封面随文章归档，不自动插入原本没有封面的正文。`wechat` 字段中的阅读、点赞和留言数为 2026-12-13 的归档快照，空值表示原归档未提供，不作为博客的实时统计展示。

《【低仿文章】二零六一》（2016-11-04 23:50）未取得正文，仅保留这条迁移记录，没有生成空文章。

## 发布到 GitHub Pages

1. 在 GitHub 新建仓库并推送本项目。
2. 在仓库 **Settings → Pages** 中将 Source 设为 **GitHub Actions**。
3. 推送到 `main` 后，`.github/workflows/hugo.yml` 会自动安装 Hugo、构建并发布站点。

## 访问统计

GitHub Pages 与 `halfbvg.com` 均使用 [自建 Umami](https://stats.halfbvg.com/)，站点 ID 为 `507584b8-a10c-490e-acb4-5e2154a10898`。Pages 配置在 `hugo.toml`，仅允许 `anonbug.github.io`；服务器由 `hugo.server.toml` 覆盖为 `halfbvg.com`。同一博客的访问按 hostname 区分，数据保存在阿里云上海服务器。脚本尊重 DNT 和 Umami 的浏览器退出设置，本地预览域名不上报。
