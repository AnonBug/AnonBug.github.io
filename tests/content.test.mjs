import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { discoverArticles, readArticle, mergePosts, sha256 } from '../scripts/content.mjs';
import { renderMarkdown, validateIndex } from '../src/render.js';

test('all local articles retain their original Markdown and valid resource references', async () => {
  const files = await discoverArticles(new URL('../content/posts/', import.meta.url).pathname);
  const articles = await Promise.all(files.map(readArticle));
  assert.ok(articles.length > 0);
  assert.equal(new Set(articles.map(a => a.id)).size, articles.length);
  for (const [i, article] of articles.entries()) {
    if (article.draft) continue;
    assert.equal(article.files[0].sha256, sha256(await fs.readFile(files[i])));
    assert.equal(article.post.markdown, article.files[0].name);
  }
  validateIndex({ schemaVersion: 1, posts: mergePosts([], articles) });
});

test('publishing a single new article preserves remote-only articles; drafts remove only their own entry', () => {
  const old = { id: 'remote-only', date: '2020-01-01T00:00:00+08:00' };
  const fresh = { id: 'new', date: '2026-12-13T20:00:00+08:00' };
  assert.deepEqual(mergePosts([old], [{ id: 'new', post: fresh }]), [fresh, old]);
  assert.deepEqual(mergePosts([fresh, old], [{ id: 'new', draft: true }]), [old]);
  assert.throws(() => mergePosts([], [{ id: 'new', post: fresh }, { id: 'new', post: fresh }]), /重复/);
});

test('Markdown rendering resolves image paths and does not execute HTML or script URLs', () => {
  const html = renderMarkdown('---\ntitle: "title"\n---\n# Heading\n\n**text**\n\n![](001.jpg)\n\n<script>alert(1)</script>\n\n[x](javascript:alert(1))', 'https://assets.halfbvg.com/blog/posts/test/123/index.md');
  assert.match(html, /<h1>Heading<\/h1>/);
  assert.match(html, /<strong>text<\/strong>/);
  assert.match(html, /src="https:\/\/assets.halfbvg.com\/blog\/posts\/test\/123\/001.jpg"/);
  assert.doesNotMatch(html, /<script>|href="javascript:|title: "title"/);
});

test('image traversal is rejected and changing a local image creates a new version', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-content-'));
  try {
    const postDir = path.join(dir, 'post'); await fs.mkdir(postDir);
    const file = path.join(postDir, 'index.md');
    const head = '---\ntitle: "test"\nslug: test\ndate: 2026-12-13T20:00:00+08:00\n---\n';
    await fs.writeFile(path.join(dir, 'secret.jpg'), 'not an article asset');
    await fs.writeFile(file, head + '![](../secret.jpg)');
    await assert.rejects(readArticle(file), /文章目录内/);
    await fs.writeFile(file, head + '![](image.jpg)');
    await fs.writeFile(path.join(postDir, 'image.jpg'), 'first');
    const first = await readArticle(file);
    await fs.writeFile(path.join(postDir, 'image.jpg'), 'second');
    const second = await readArticle(file);
    assert.notEqual(first.post.markdown, second.post.markdown);
    assert.equal(first.post.sha256, second.post.sha256);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('remote index rejects duplicate IDs and paths outside the article store', () => {
  const post = { id: 'test', title: 'test', date: '2026-12-13T20:00:00+08:00', description: '', author: '', sourceName: '', markdown: 'posts/test/' + 'a'.repeat(20) + '/index.md', sha256: 'a'.repeat(64) };
  assert.throws(() => validateIndex({ schemaVersion: 1, posts: [post, post] }), /编号/);
  assert.throws(() => validateIndex({ schemaVersion: 1, posts: [{ ...post, markdown: '../other/index.md' }] }), /路径/);
});
