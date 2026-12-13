import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import MarkdownIt from 'markdown-it';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const markdown = new MarkdownIt({ html: false, linkify: false, typographer: false });

export function splitMarkdown(source) {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) throw new Error('文章需要 YAML 文件头（以 --- 包围）。');
  const metadata = parse(match[1]);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('无效的文章文件头。');
  return { metadata, body: source.slice(match[0].length) };
}

export async function discoverArticles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isSymbolicLink()) throw new Error(`不支持符号链接：${entry.name}`);
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await discoverArticles(target));
    else if (entry.name.endsWith('.md') && entry.name !== '_index.md') files.push(target);
  }
  return files;
}

export async function readArticle(file) {
  const bytes = await fs.readFile(file);
  const { metadata: meta, body } = splitMarkdown(bytes.toString('utf8'));
  const id = meta.slug || (path.basename(file) === 'index.md' ? path.basename(path.dirname(file)) : path.basename(file, '.md'));
  if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(`${file}: slug 请使用小写英文、数字与短横线。`);
  if (meta.draft === true) return { id, draft: true };
  if (typeof meta.title !== 'string' || !meta.title.trim()) throw new Error(`${file}: 缺少标题。`);
  if (typeof meta.date !== 'string' || !/(Z|[+-]\d{2}:\d{2})$/.test(meta.date) || !Number.isFinite(Date.parse(meta.date))) throw new Error(`${file}: date 需要包含时区，例如 2026-12-13T20:00:00+08:00。`);
  if (!body.trim()) throw new Error(`${file}: 正文为空。`);
  const names = new Set();
  const collect = tokens => {
    for (const token of tokens) {
      if (token.type === 'image') names.add(token.attrGet('src'));
      if (token.children) collect(token.children);
    }
  };
  collect(markdown.parse(body, {}));
  if (meta.cover) names.add(meta.cover);
  const assets = [];
  for (const name of [...names].sort()) {
    if (/^https:\/\//.test(name)) continue;
    if (typeof name !== 'string' || /^(?:[a-z]+:|\/)/i.test(name) || name.includes('\\')) throw new Error(`${file}: 无效的图片路径 ${name}`);
    const decoded = decodeURIComponent(name);
    const clean = decoded.split(/[?#]/, 1)[0];
    const target = path.resolve(path.dirname(file), clean);
    const real = await fs.realpath(target);
    const root = await fs.realpath(path.dirname(file));
    if (!real.startsWith(root + path.sep)) throw new Error(`${file}: 图片必须位于文章目录内。`);
    const data = await fs.readFile(real);
    const extension = path.extname(clean).toLowerCase();
    const type = ({ '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif' })[extension];
    if (!type) throw new Error(`${file}: 暂不支持图片类型 ${extension}`);
    assets.push({ name: clean.split(path.sep).join('/'), bytes: data, contentType: type, sha256: sha256(data) });
  }
  const version = sha256(JSON.stringify({ markdown: sha256(bytes), assets: assets.map(a => [a.name, a.sha256]) })).slice(0, 20);
  const directory = `posts/${id}/${version}/`;
  const post = {
    id, title: meta.title, date: meta.date, description: String(meta.description || ''),
    author: String(meta.author || ''), sourceName: String(meta.sourceName || ''), archived: meta.archived === true,
    markdown: `${directory}index.md`, sha256: sha256(bytes),
    cover: meta.cover ? (/^https:\/\//.test(meta.cover) ? meta.cover : directory + meta.cover) : null,
  };
  return { id, draft: false, post, files: [
    { name: `${directory}index.md`, bytes, contentType: 'text/markdown; charset=utf-8', sha256: sha256(bytes) },
    ...assets.map(asset => ({ ...asset, name: directory + asset.name })),
  ] };
}

export function mergePosts(existing, articles) {
  const posts = new Map(existing.map(post => [post.id, post]));
  const seen = new Set();
  for (const article of articles) {
    if (seen.has(article.id)) throw new Error(`slug 重复：${article.id}`);
    seen.add(article.id);
    if (article.draft) posts.delete(article.id);
    else posts.set(article.id, article.post);
  }
  return [...posts.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id));
}
