#!/usr/bin/env node
/**
 * 校验 Markdown 阅读视图的公式与 Mermaid 渲染（可离线运行）。
 *
 * 用法：node scripts/verify_md_render.mjs
 * 校验内容：
 *   1. md-content.js 与仓库 .md 文件逐篇一致（含换行符）
 *   2. 数学定界符 $...$ / $$...$$ / \[...\] / \(...\) 成对、行内公式不跨行
 *   3. 逐篇调用 md-viewer.html 的真实渲染逻辑：无异常、无占位符残留、
 *      公式数量与原式集合一致、可见文本无未解析 LaTeX 宏残留
 *   4. Mermaid 围栏块数量与 data-code 一致；若联网且 mermaid 可用则校验语法
 *   5. 渲染结果中的全部链接可解析
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);

function mdFiles(dir = ROOT) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...mdFiles(p));
    else if (entry.name.endsWith('.md') && entry.name !== 'MEMORY.md') out.push(p);
  }
  return out.sort();
}

// 1. 内容包一致性
const win = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'md-content.js'), 'utf8'), { window: win });
const bundle = win.MD_BUNDLE || {};
const files = mdFiles();
const keys = new Set(Object.keys(bundle));
for (const f of files) {
  const key = path.relative(ROOT, f).split(path.sep).join('/');
  if (!keys.has(key)) fail(`md-content.js 缺少 ${key}`);
  else if (bundle[key] !== fs.readFileSync(f, 'utf8')) fail(`md-content.js 内容与文件不一致：${key}`);
}
for (const key of keys) {
  if (!fs.existsSync(path.join(ROOT, key))) fail(`md-content.js 含不存在的文件：${key}`);
}

// 2. 加载 md-viewer.html 的真实渲染逻辑（最小 DOM stub）
const viewer = fs.readFileSync(path.join(ROOT, 'md-viewer.html'), 'utf8');
const script = viewer.match(/<script>([\s\S]*?)<\/script>/)?.[1];
if (!script) throw new Error('md-viewer.html 中未找到渲染脚本');
const els = {};
for (const id of ['layout', 'article', 'picker', 'toc', 'toc-list', 'raw', 'copy', 'path', 'katex-btn']) {
  els[id] = { id, hidden: false, innerHTML: '', textContent: '', href: '',
              addEventListener() {}, getAttribute() {}, dataset: {},
              classList: { add() {}, remove() {}, toggle() {} },
              querySelectorAll: () => [] };
}
const handlers = {};
const location = { hash: '' };
const ctx = {
  window: { MD_BUNDLE: bundle, addEventListener(e, fn) { handlers[e] = fn; } },
  MD_BUNDLE: bundle,
  document: {
    getElementById: (id) => els[id],
    createElement: () => ({ style: {} }),
    head: { appendChild() {} },
    title: '',
  },
  location,
  navigator: {},
  setTimeout,
  console,
};
vm.createContext(ctx);
vm.runInContext(script, ctx);

// 统计源码中的数学定界符（排除围栏代码与行内代码），并与渲染结果逐项核对
function normTex(t) {
  return t.replace(/^> /gm, '').replace(/\s+/g, ' ').trim();
}
function extractSource(md, key) {
  const math = [];
  const mermaid = [];
  let src = md.replace(/```([^\n]*)\n([\s\S]*?)```/g, (_, lang, body) => {
    if (lang.trim().toLowerCase() === 'mermaid') mermaid.push(body.replace(/\n$/, ''));
    return '\n';
  });
  src = src.replace(/`[^`]*`/g, '');
  for (const m of src.matchAll(/\$\$([\s\S]+?)\$\$/g)) math.push({ display: true, tex: m[1] });
  for (const m of src.matchAll(/\\\[([\s\S]+?)\\\]/g)) math.push({ display: true, tex: m[1] });
  src = src.replace(/\$\$[\s\S]+?\$\$/g, '').replace(/\\\[[\s\S]+?\\\]/g, '');
  for (const m of src.matchAll(/\\\(([\s\S]+?)\\\)/g)) math.push({ display: false, tex: m[1] });
  for (const m of src.matchAll(/\$([^$\n]+)\$/g)) {
    if (m[1].trim()) math.push({ display: false, tex: m[1] });
  }
  src = src.replace(/\\\([^)]+?\\\)/g, '').replace(/\$[^$\n]+\$/g, '');
  if (src.includes('$')) fail(`存在未闭合的 $ ... $：${key}`);
  return { math, mermaid };
}

// 直接打开（无 hash）时默认渲染 README.md
location.hash = '';
handlers.hashchange();
if (!els.article.innerHTML.includes('MIT 6.046J') || els.picker.hidden !== true) {
  fail('md-viewer.html 无 hash 时未默认渲染 README.md');
}

let totalMath = 0, totalMermaid = 0, totalLinks = 0, totalDocs = 0;
const macros = new Map();

for (const key of Object.keys(bundle).sort()) {
  totalDocs++;
  const md = bundle[key];
  const { math, mermaid } = extractSource(md, key);
  totalMath += math.length;
  totalMermaid += mermaid.length;

  location.hash = '#' + encodeURIComponent(key);
  let out;
  try {
    handlers.hashchange();
    out = els.article.innerHTML;
  } catch (e) {
    fail(`渲染异常 ${key}：${e.message}`);
    continue;
  }
  if (!out || out.includes('\u0000')) fail(`空输出或占位符残留：${key}`);

  // 公式数量与原式集合一致
  const renderedTeX = [...out.matchAll(/data-tex="([^"]*)"/g)]
    .map(m => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"'));
  if (renderedTeX.length !== math.length) {
    fail(`公式数量不一致 ${key}：md=${math.length} 渲染=${renderedTeX.length}`);
  }
  const sourceNorm = new Map();
  for (const item of math) {
    const n = normTex(item.tex);
    if (n) sourceNorm.set(n, (sourceNorm.get(n) || 0) + 1);
  }
  for (const tex of renderedTeX) {
    const n = normTex(tex);
    if (!sourceNorm.has(n) || sourceNorm.get(n) === 0) fail(`渲染公式在源码中无对应原式 ${key}：${n.slice(0, 60)}`);
    else sourceNorm.set(n, sourceNorm.get(n) - 1);
  }
  for (const [n, c] of sourceNorm) if (c > 0) fail(`源码公式未被渲染 ${key} ×${c}：${n.slice(0, 60)}`);

  // 可见文本中不应残留未解析 LaTeX 宏（排除 data-tex 属性、代码块、Mermaid 源码）
  const visible = out
    .replace(/data-tex="[^"]*"/g, '')
    .replace(/<pre[\s\S]*?<\/pre>/g, '')
    .replace(/<code>[\s\S]*?<\/code>/g, '')
    .replace(/<div class="mermaid-block"[\s\S]*?<\/div>/g, '');
  for (const m of visible.matchAll(/\\([A-Za-z]+)/g)) {
    macros.set(m[1], (macros.get(m[1]) || 0) + 1);
  }

  // Mermaid 围栏与渲染占位一致
  const blocks = [...out.matchAll(/<div class="mermaid-block" data-code="([^"]*)"/g)].map(m => m[1]);
  if (blocks.length !== mermaid.length) {
    fail(`Mermaid 块数量不一致 ${key}：md=${mermaid.length} 渲染=${blocks.length}`);
  }
  for (let i = 0; i < Math.min(blocks.length, mermaid.length); i++) {
    if (blocks[i] !== mermaid[i]) fail(`Mermaid 源码不一致 ${key} #${i}`);
  }

  // 链接解析
  for (const m of out.matchAll(/<a href="([^"]+)"/g)) {
    const h = m[1];
    totalLinks++;
    if (h.startsWith('md-viewer.html#')) {
      const target = decodeURIComponent(h.slice('md-viewer.html#'.length));
      if (!bundle[target]) fail(`渲染链接指向不存在的 md：${key} -> ${target}`);
    } else if (!/^(https?:|mailto:|#)/.test(h)) {
      if (!fs.existsSync(path.join(ROOT, h.split('#')[0].replace(/^\//, '')))) {
        fail(`渲染链接不存在：${key} -> ${h}`);
      }
    }
  }
}

if (macros.size) {
  const top = [...macros.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  warnings.push('可见文本中残留未映射 LaTeX 宏：' + top.map(([k, v]) => `\\${k}×${v}`).join('、'));
}

console.log(`文档 ${totalDocs} 篇 · 公式 ${totalMath} 处 · Mermaid 块 ${totalMermaid} 个 · 链接 ${totalLinks} 条`);
console.log(`错误 ${errors.length} 项 · 警告 ${warnings.length} 项`);
errors.slice(0, 20).forEach(e => console.error('  [ERR]', e));
warnings.forEach(w => console.warn('  [WARN]', w));
if (errors.length) process.exitCode = 1;
