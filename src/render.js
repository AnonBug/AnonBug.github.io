import MarkdownIt from 'markdown-it';

export function stripFrontMatter(source) {
  return source.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');
}

export function renderMarkdown(source, articleURL) {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
  const image = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, index, options, env, self) => {
    const token = tokens[index];
    const url = new URL(token.attrGet('src'), articleURL);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    token.attrSet('src', url.href);
    token.attrSet('loading', 'lazy');
    token.attrSet('decoding', 'async');
    return image(tokens, index, options, env, self);
  };
  const link = md.renderer.rules.link_open || ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
  md.renderer.rules.link_open = (tokens, index, options, env, self) => {
    const token = tokens[index];
    const href = token.attrGet('href');
    if (href && !href.startsWith('#')) {
      const url = new URL(href, articleURL);
      if (['http:', 'https:'].includes(url.protocol)) {
        token.attrSet('href', url.href);
        token.attrSet('rel', 'noreferrer noopener');
      }
    }
    return link(tokens, index, options, env, self);
  };
  return md.render(stripFrontMatter(source));
}

export function validateIndex(index) {
  if (index?.schemaVersion !== 1 || !Array.isArray(index.posts)) throw new Error('文章目录格式有误。');
  const seen = new Set();
  for (const post of index.posts) {
    if (typeof post.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.id) || seen.has(post.id)) throw new Error('文章编号有误。');
    seen.add(post.id);
    if (typeof post.title !== 'string' || !post.title.trim() || !Number.isFinite(Date.parse(post.date))) throw new Error('文章信息不完整。');
    if (!new RegExp(`^posts/${post.id}/[a-f0-9]{20}/index\\.md$`).test(post.markdown)) throw new Error('文章路径有误。');
    if (!/^[a-f0-9]{64}$/.test(post.sha256)) throw new Error('文章校验信息有误。');
    for (const key of ['description', 'author', 'sourceName']) {
      if (typeof post[key] !== 'string') throw new Error('文章文字字段有误。');
    }
  }
  return [...index.posts].sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id));
}
