import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { discoverArticles, readArticle, mergePosts, sha256 } from './content.mjs';
import { validateIndex } from '../src/render.js';

const execute = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await fs.readFile(path.join(root, 'content-store.json'), 'utf8'));
const [mode = 'prepare', ...inputs] = process.argv.slice(2);
if (!['prepare', 'publish'].includes(mode)) throw new Error('使用 prepare 或 publish。');
if (config.prefix !== 'blog/' || config.bucket !== 'halfbvg-art-assets') throw new Error('当前上传器仅允许已配置的博客目录。');

async function cli(args) {
  try {
    return (await execute('aliyun', args, { cwd: root, maxBuffer: 1024 * 1024, timeout: 60000 })).stdout;
  } catch (error) {
    const code = error.stderr?.match(/(?:Code|code)["\s:=]+([A-Za-z0-9]+)/)?.[1];
    throw new Error(`OSS 命令失败${code ? ` (${code})` : ''}。请检查 aliyun 的 ${config.profile} 登录状态与权限。`, { cause: error });
  }
}

async function remoteIndex() {
  const listing = JSON.parse(await cli(['oss', 'ls', `oss://${config.bucket}/${config.prefix}${config.indexFile}`, '--profile', config.profile, '--cli-output', 'json', '--limited-num', '10']));
  const object = listing.items.find(item => item.key === config.prefix + config.indexFile);
  if (!object) return { bytes: null, posts: [] };
  const text = await cli(['oss', 'cat', `oss://${config.bucket}/${config.prefix}${config.indexFile}`, '--profile', config.profile]);
  const index = JSON.parse(text);
  validateIndex(index);
  return { bytes: Buffer.from(text), posts: index.posts };
}

async function publicBytes(name, base = config.originBaseURL) {
  const response = await fetch(new URL(name, base), { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`远端校验失败：${name} (HTTP ${response.status})`);
  return Buffer.from(await response.arrayBuffer());
}

async function put(file, object, contentType, immutable = true) {
  if (!object.startsWith(config.prefix) || object.includes('..')) throw new Error('上传范围不正确。');
  const args = ['ossutil', 'api', 'put-object', '--bucket', config.bucket, '--key', object,
    '--body', `file://${file}`, '--content-type', contentType,
    '--cache-control', immutable ? 'public,max-age=31536000,immutable' : 'no-cache,max-age=0,must-revalidate',
    '--object-acl', 'public-read', '--profile', config.profile, '--region', config.region,
    '--retry-times', '2'];
  if (immutable) args.push('--forbid-overwrite');
  await cli(args);
}

async function main() {
  const files = inputs.length ? inputs.map(input => path.resolve(input)) : await discoverArticles(path.join(root, 'content/posts'));
  const articles = await Promise.all(files.map(readArticle));
  const baseline = await remoteIndex();
  const posts = mergePosts(baseline.posts, articles);
  const changed = JSON.stringify(posts) !== JSON.stringify(baseline.posts);
  if (!changed) { console.log('文章内容与 OSS 一致，无需上传。'); return; }
  const revision = new Date().toISOString().replace(/[:.]/g, '-') + '-' + sha256(JSON.stringify(posts)).slice(0, 8);
  const out = path.join(root, '.content-build', revision);
  await fs.mkdir(out, { recursive: true });
  const index = { schemaVersion: 1, revision, updatedAt: new Date().toISOString(), posts };
  validateIndex(index);
  const indexBytes = Buffer.from(JSON.stringify(index, null, 2) + '\n');
  const uploadFiles = [];
  for (const article of articles) {
    if (article.draft || baseline.posts.some(old => old.id === article.id && old.markdown === article.post.markdown)) continue;
    for (const file of article.files) {
      const local = path.join(out, file.name);
      await fs.mkdir(path.dirname(local), { recursive: true });
      await fs.writeFile(local, file.bytes);
      uploadFiles.push({ name: file.name, file: local, contentType: file.contentType, sha256: file.sha256 });
    }
  }
  await fs.writeFile(path.join(out, 'index.json'), indexBytes);
  if (baseline.bytes) await fs.writeFile(path.join(out, 'previous-index.json'), baseline.bytes);
  const plan = { revision, posts: posts.length, files: uploadFiles.length, target: `oss://${config.bucket}/${config.prefix}`, baselineSHA256: baseline.bytes ? sha256(baseline.bytes) : null, uploadFiles };
  await fs.writeFile(path.join(out, 'plan.json'), JSON.stringify(plan, null, 2) + '\n');
  console.log(`已准备 ${posts.length} 篇文章，${uploadFiles.length} 个文件；目录：${out}`);
  if (mode === 'prepare') return;

  // Only immutable article objects are uploaded before the visible index changes.
  for (const [position, file] of uploadFiles.entries()) {
    const response = await fetch(new URL(file.name, config.originBaseURL), { method: 'HEAD', signal: AbortSignal.timeout(20000) });
    if (response.ok) {
      if (sha256(await publicBytes(file.name)) !== file.sha256) throw new Error(`同版本对象内容冲突：${file.name}`);
    } else if ([403, 404].includes(response.status)) {
      await put(file.file, config.prefix + file.name, file.contentType);
    } else throw new Error(`无法检查远端对象：HTTP ${response.status}`);
    if (sha256(await publicBytes(file.name)) !== file.sha256) throw new Error(`上传后内容不一致：${file.name}`);
    if ((position + 1) % 10 === 0 || position === uploadFiles.length - 1) console.log(`已上传并校验 ${position + 1}/${uploadFiles.length} 个文件。`);
  }
  // Re-read before replacing the one mutable index; another publisher means abort.
  const latest = await remoteIndex();
  if ((latest.bytes ? sha256(latest.bytes) : null) !== plan.baselineSHA256) throw new Error('线上目录在上传期间变化，已停止切换；重新运行以合并最新文章。');
  if (baseline.bytes) await put(path.join(out, 'previous-index.json'), `${config.prefix}history/${revision}-previous.json`, 'application/json; charset=utf-8');
  await put(path.join(out, 'index.json'), `${config.prefix}history/${revision}.json`, 'application/json; charset=utf-8');
  await put(path.join(out, 'index.json'), config.prefix + config.indexFile, 'application/json; charset=utf-8', false);
  const live = await publicBytes(config.indexFile);
  if (sha256(live) !== sha256(indexBytes)) throw new Error('目录读回校验失败，请检查此次发布记录。');
  const domainIndex = await publicBytes(config.indexFile, config.publicBaseURL);
  if (sha256(domainIndex) !== sha256(indexBytes)) throw new Error('资源域名尚未返回最新目录。');
  await fs.writeFile(path.join(out, 'published.json'), JSON.stringify({ revision, posts: posts.length, indexURL: new URL(config.indexFile, config.publicBaseURL).href, verifiedAt: new Date().toISOString() }, null, 2) + '\n');
  console.log(`发布完成：${posts.length} 篇 Markdown 文章。网站代码无需重新发布。`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
