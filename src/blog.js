import { renderMarkdown, validateIndex } from './render.js';

const root = document.querySelector('[data-content-view]');
if (root) {
  const base = document.body.dataset.contentBase;
  const readURL = document.body.dataset.readUrl;
  const status = document.querySelector('[data-content-status]');
  const retry = document.querySelector('[data-content-retry]');
  const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Shanghai' });
  const yearFormat = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Shanghai' });
  let busy = false;
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const articleLink = id => `${readURL}?id=${encodeURIComponent(id)}`;
  const fetchResource = async (url, options = {}) => {
    const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(15000), ...options });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  };
  async function load() {
    if (busy) return;
    busy = true;
    retry.hidden = true;
    root.setAttribute('aria-busy', 'true');
    try {
      const response = await fetchResource(new URL('index.json', base), { cache: 'no-store' });
      const posts = validateIndex(await response.json());
      if (root.dataset.contentView === 'list') {
        const fragment = document.createDocumentFragment();
        let currentYear;
        let group;
        for (const post of posts) {
          const year = yearFormat.format(new Date(post.date));
          if (year !== currentYear) {
            group = element('section', 'post-year-group');
            const heading = element('h2', 'year-divider', year);
            heading.id = `year-${year}`;
            group.setAttribute('aria-labelledby', heading.id);
            group.append(heading);
            fragment.append(group);
            currentYear = year;
          }
          const a = element('a', 'post-link');
          a.href = articleLink(post.id);
          const card = element('article', 'post-card');
          card.append(element('h3', '', post.title));
          const time = element('time', '', dateFormat.format(new Date(post.date)));
          time.dateTime = post.date;
          card.append(time);
          if (post.description) card.append(element('p', '', post.description));
          a.append(card);
          group.append(a);
        }
        root.replaceChildren(fragment);
        status.textContent = posts.length ? '' : '还没有文章。';
      } else {
        const id = root.dataset.postId || new URLSearchParams(location.search).get('id');
        const post = posts.find(post => post.id === id);
        if (!post) {
          root.hidden = true;
          status.textContent = '这篇文章暂未发布或已移除。';
          return;
        }
        const markdownURL = new URL(post.markdown, base).href;
        const markdownResponse = await fetchResource(markdownURL);
        const bytes = await markdownResponse.arrayBuffer();
        const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
        if (digest !== post.sha256) throw new Error('文章校验未通过。');
        root.querySelector('h1').textContent = post.title;
        const meta = root.querySelector('.article-meta');
        const time = element('time', '', dateFormat.format(new Date(post.date)));
        time.dateTime = post.date;
        meta.replaceChildren(time);
        if (post.author) meta.append(element('span', 'source-author', ` · ${post.archived ? '原署名：' : ''}${post.author}`));
        const note = root.querySelector('.source-note');
        note.textContent = post.sourceName ? `${post.archived ? '旧文归档。' : ''}原发表于${post.sourceName}。` : '';
        note.hidden = !post.sourceName;
        root.querySelector('.prose').innerHTML = renderMarkdown(new TextDecoder().decode(bytes), markdownURL);
        root.hidden = false;
        document.title = `${post.title} · ${document.body.dataset.siteTitle}`;
        document.querySelector('meta[name="description"]').content = post.description || post.title;
        status.textContent = '';
      }
    } catch (error) {
      const fallback = !root.hidden && root.textContent.trim();
      status.textContent = fallback ? '暂时无法加载最新内容，当前显示已保存的文章。' : '暂时无法加载文章，请稍后重试。';
      retry.hidden = false;
      console.warn('文章加载失败：', error.message);
    } finally {
      root.removeAttribute('aria-busy');
      busy = false;
    }
  }
  retry.addEventListener('click', load);
  load();
}
