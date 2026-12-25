import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  'visualizers/srtbot-dp-visualizer.html',
  'visualizers/alternating-coin-game-visualizer.html',
  'visualizers/arithmetic-parenthesization-visualizer.html',
  'visualizers/piano-fingering-visualizer.html',
  'visualizers/pseudopolynomial-dp-visualizer.html',
  'visualizers/complexity-reduction-visualizer.html',
];

const voidTags = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function extractScript(html) {
  const match = html.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) throw new Error('未找到页面脚本');
  return match[1];
}

function checkTags(html, file) {
  const stack = [];
  const markup = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  const tags = markup.match(/<\/?[a-zA-Z][a-zA-Z0-9]*(?:\s[^>]*)?\/?>/g) || [];
  for (const raw of tags) {
    if (raw.endsWith('/>')) continue;
    if (raw.startsWith('</')) {
      const name = raw.slice(2, raw.indexOf('>')).trim().toLowerCase();
      const top = stack.pop();
      if (!top || top !== name) throw new Error(`${file} 标签不匹配：期望 </${top}>，得到 ${raw}`);
      continue;
    }
    const close = raw.search(/[\s>]/);
    const name = raw.slice(1, close === -1 ? undefined : close).toLowerCase();
    if (!voidTags.has(name)) stack.push(name);
  }
  if (stack.length) throw new Error(`${file} 存在未闭合标签：${stack.join(', ')}`);
}

function makeElement(id) {
  return {
    id,
    innerHTML: '',
    value: '',
    textContent: '',
    className: '',
    disabled: false,
    style: {},
    max: '0',
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() { return false; },
    },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return makeElement(`${id}-child`); },
    querySelectorAll() { return []; },
  };
}

function makeDocument() {
  const cache = new Map();
  return {
    getElementById(id) {
      if (!cache.has(id)) cache.set(id, makeElement(id));
      return cache.get(id);
    },
    querySelector() { return makeElement('document-query'); },
    querySelectorAll() { return []; },
    addEventListener() {},
    removeEventListener() {},
    createElement(tag) { return makeElement(`${tag}-created`); },
  };
}

function loadApi(file) {
  const absolute = path.join(root, file);
  const html = readFileSync(absolute, 'utf8');
  checkTags(html, file);
  const code = extractScript(html);
  const context = vm.createContext({
    document: makeDocument(),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
  });
  vm.runInContext(code, context, { filename: file });
  return html;
}

function checkLinks(html, file) {
  const base = path.dirname(path.join(root, file));
  const links = html.match(/(?:href|src)\s*=\s*"([^"]+)"/gi) || [];
  for (const attr of links) {
    const url = attr.match(/"([^"]+)"/i)[1];
    if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(url)) continue;
    const target = path.resolve(base, url);
    if (!existsSync(target)) throw new Error(`${file} 存在死链：${url}`);
  }
}

function existsSync(target) {
  try {
    statSync(target);
    return true;
  } catch {
    return false;
  }
}

function runCase(context, api, name, args) {
  const steps = api.buildSteps(...args);
  if (!Array.isArray(steps) || steps.length < 2) throw new Error(`${name}：步骤数异常`);
  for (let i = 0; i < steps.length; i += 1) {
    const current = api.goTo(i);
    if (typeof current !== 'number') throw new Error(`${name}：goTo(${i}) 返回值异常`);
  }
  const result = api.verify();
  if (!result || result.ok !== true) throw new Error(`${name}：独立校验未通过：${JSON.stringify(result)}`);
}

const expectations = [
  {
    file: files[0],
    api: 'SRTBOT_API',
    cases: [
      ['自底向上默认', ['2,3,1,4,2,3', 'bottom-up']],
      ['memo 默认', ['2,3,1,4,2,3', 'memo']],
      ['递归对比', ['2,3,1,4,2,3', 'recursive']],
      ['含负数', ['2,-3,4,-5', 'bottom-up']],
      ['最小规模', ['2,3', 'bottom-up']],
    ],
  },
  {
    file: files[1],
    api: 'COIN_API',
    cases: [
      ['零和区间', [{ mode: 'zero', values: [8, 15, 3, 7] }]],
      ['显式回合', [{ mode: 'turn', values: [8, 15, 3, 7] }]],
      ['含负数', [{ mode: 'zero', values: [8, -3, 12, -6, 4] }]],
      ['最小规模', [{ mode: 'zero', values: [4, 4] }]],
    ],
  },
  {
    file: files[2],
    api: 'ARITH_API',
    cases: [
      ['默认负数', [{ values: [-2, 5, -4, 2], ops: ['*', '+', '*'] }]],
      ['全正数', [{ values: [4, 3, 2, 1], ops: ['+', '+', '+'] }]],
      ['混合运算', [{ values: [2, 3, -4, 5], ops: ['+', '*', '+'] }]],
      ['最小规模', [{ values: [-2, 5], ops: ['*'] }]],
    ],
  },
  {
    file: files[3],
    api: 'PIANO_API',
    cases: [
      ['默认五音三指', ['60,62,65,64,62', 3]],
      ['三音两指', ['60,62,64', 2]],
      ['拉伸五指', ['55,57,60,64,67,65,62', 5]],
    ],
  },
  {
    file: files[4],
    api: 'PSEUDO_API',
    cases: [
      ['切钢条默认', ['rod', '7', '0,1,10,13,18,20,31,32', '', '']],
      ['子集和 YES', ['subset', '5', '0,1,2,3,4,5', '3,4,3,1', '6']],
      ['子集和 NO', ['subset', '5', '0,1,2,3,4,5', '1,2', '10']],
    ],
  },
  {
    file: files[5],
    api: 'COMPLEX_API',
    cases: [
      ['证书验证 YES', ['verify', '3,4,3,1', '6', '0,2', '']],
      ['证书验证 NO', ['verify', '1,2', '10', '0,1', '']],
      ['3-SAT 归约', ['reduction', '', '', '', '(x y z),(-x -y w)']],
    ],
  },
];

for (const expectation of expectations) {
  const html = loadApi(expectation.file);
  checkLinks(html, expectation.file);
  const context = vm.createContext({ document: makeDocument(), console, setTimeout, clearTimeout, setInterval, clearInterval });
  vm.runInContext(extractScript(html), context, { filename: expectation.file });
  const api = context[expectation.api];
  if (!api) throw new Error(`${expectation.file} 缺少 ${expectation.api}`);
  for (const [name, args] of expectation.cases) runCase(context, api, name, args);
  console.log(`✓ ${expectation.file}：${expectation.cases.length} 组输入全部通过`);
}

console.log('MIT 6.006 六个可视化器自动化回归全部通过。');
