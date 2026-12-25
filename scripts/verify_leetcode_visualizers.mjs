import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = process.argv.slice(2);
if (files.length === 0) {
  throw new Error('请指定一个或多个待验证的可视化器 HTML 文件');
}

const voidTags = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function extractScript(html, file) {
  const matches = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
  if (matches.length !== 1) throw new Error(`${file}：应恰有一个脚本块，实际 ${matches.length} 个`);
  return matches[0].replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '');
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
  const element = {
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
  return element;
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

function checkLinks(html, file) {
  const base = path.dirname(path.join(root, file));
  const links = html.match(/(?:href|src)\s*=\s*"([^"]+)"/gi) || [];
  for (const attr of links) {
    const url = attr.match(/"([^"]+)"/i)[1];
    if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(url)) continue;
    try {
      statSync(path.resolve(base, url));
    } catch {
      throw new Error(`${file} 存在死链：${url}`);
    }
  }
}

function loadPage(file, apiName) {
  const html = readFileSync(path.join(root, file), 'utf8');
  checkTags(html, file);
  checkLinks(html, file);
  const script = extractScript(html, file);
  if (!script.includes(apiName)) throw new Error(`${file} 未暴露 ${apiName}`);
  const context = vm.createContext({
    document: makeDocument(),
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  });
  vm.runInContext(script, context, { filename: file });
  const api = context[apiName];
  if (!api || typeof api.buildSteps !== 'function' || typeof api.getSteps !== 'function' ||
      typeof api.goTo !== 'function' || typeof api.verify !== 'function') {
    throw new Error(`${file} 的 ${apiName} 方法不完整`);
  }
  return { html, context, api };
}

function runCase(file, apiName, api, name, args) {
  const steps = api.buildSteps(...args);
  if (!Array.isArray(steps) || steps.length < 2) throw new Error(`${file}/${name}：步骤数异常`);
  const stored = api.getSteps();
  if (stored.length !== steps.length) throw new Error(`${file}/${name}：getSteps 与 buildSteps 不一致`);
  for (let i = 0; i < steps.length; i += 1) {
    const current = api.goTo(i);
    if (current !== i) throw new Error(`${file}/${name}：goTo(${i}) 返回 ${current}`);
    if (!steps[i]) throw new Error(`${file}/${name}：第 ${i} 步快照缺失`);
  }
  api.goTo(steps.length - 1);
  const result = api.verify();
  if (!result || result.ok !== true) {
    throw new Error(`${file}/${name}：独立校验未通过：${JSON.stringify(result)}`);
  }
}

const expectations = [
  { file: 'visualizers/lru-cache-visualizer.html', api: 'LRU_API', cases: [
    ['默认样例', [2, 0]],
    ['重复更新', [2, 1]],
    ['容量一', [1, 2]],
  ] },
  { file: 'visualizers/lfu-cache-visualizer.html', api: 'LFU_API', cases: [
    ['默认样例', [2, 'capacity=2', 'get 1', 'put 1 1', 'put 2 2', 'get 1', 'put 3 3', 'get 2', 'get 3']],
    ['升频后淘汰', [2, 'capacity=2', 'put 1 1', 'put 2 2', 'get 1', 'get 1', 'put 3 3', 'get 1', 'get 3']],
    ['容量一', [1, 'capacity=1', 'put 1 1', 'get 1', 'put 2 2', 'get 2']],
  ] },
  { file: 'visualizers/find-median-from-data-stream-visualizer.html', api: 'MEDIAN_API', cases: [
    ['默认样例', ['default']],
    ['倒序插入', ['desc']],
    ['偶奇混合', ['mixed']],
    ['重复值', ['dup']],
  ] },
  { file: 'visualizers/min-stack-visualizer.html', api: 'MINSTACK_API', cases: [
    ['默认样例', [0]],
    ['更小值', [1]],
    ['单调插入', [2]],
    ['空栈', [3]],
  ] },
  { file: 'visualizers/n-queens-visualizer.html', api: 'NQUEENS_API', cases: [
    ['4 皇后', [4]],
    ['5 皇后', [5]],
    ['8 皇后', [8]],
  ] },
  { file: 'visualizers/word-search-ii-visualizer.html', api: 'WORDSEARCH2_API', cases: [
    ['默认棋盘', ['default']],
    ['无命中', ['miss']],
    ['多命中', ['multi']],
  ] },
  { file: 'visualizers/median-of-two-sorted-arrays-visualizer.html', api: 'MEDIAN2_API', cases: [
    ['奇数总数', [{ a: [1, 3], b: [2] }]],
    ['偶数总数', [{ a: [1, 2], b: [3, 4] }]],
    ['A 为空', [{ a: [], b: [1, 2, 3] }]],
    ['长 B 短 A', [{ a: [2], b: [1, 3, 4, 5] }]],
  ] },
  { file: 'visualizers/merge-k-sorted-lists-visualizer.html', api: 'MERGEK_API', cases: [
    ['三个等长链表', [{ lists: [[1, 4, 5], [1, 3, 4], [2, 6]] }]],
    ['空链表', [{ lists: [[], [1, 2], [1]] }]],
    ['全部为空', [{ lists: [[], [], []] }]],
    ['负值', [{ lists: [[-3, -1], [-2], [0, 4]] }]],
  ] },
  { file: 'visualizers/construct-binary-tree-from-preorder-and-inorder-visualizer.html', api: 'BTREE_API', cases: [
    ['默认树', [{ pre: [3, 9, 20, 15, 7], in: [9, 3, 15, 20, 7] }]],
    ['单节点', [{ pre: [1], in: [1] }]],
    ['左深树', [{ pre: [3, 2, 1], in: [1, 2, 3] }]],
    ['右深树', [{ pre: [1, 2, 3], in: [1, 2, 3] }]],
  ] },
  { file: 'visualizers/binary-tree-maximum-path-sum-visualizer.html', api: 'BTMAX_API', cases: [
    ['默认树', [{ nodes: [1, 2, 3] }]],
    ['负根', [{ nodes: [-10, 9, 20, 15, 7] }]],
    ['单负节点', [{ nodes: [-3] }]],
    ['左负右正', [{ nodes: [2, -1, 4] }]],
  ] },
  { file: 'visualizers/decode-string-visualizer.html', api: 'DECODE_API', cases: [
    ['默认嵌套', ['3[a]2[bc]']],
    ['多层括号', ['3[a2[c]]']],
    ['简单展开', ['2[abc]3[cd]ef']],
    ['无括号', ['abc']],
  ] },
  { file: 'visualizers/merge-intervals-visualizer.html', api: 'MERGE_API', cases: [
    ['重叠合并', [[[1, 3], [2, 6], [8, 10], [15, 18]]]],
    ['嵌套合并', [[[1, 4], [4, 5]]]],
    ['不重叠', [[[1, 2], [3, 4], [5, 6]]]],
    ['单区间', [[[1, 2]]]],
  ] },
  { file: 'visualizers/sort-colors-visualizer.html', api: 'SORTCOLORS_API', cases: [
    ['默认混合', [[2, 0, 2, 1, 1, 0]]],
    ['已排好', [[0, 1, 2]]],
    ['全同色', [[1, 1, 1]]],
    ['含重复', [[2, 2, 0, 0, 1]]],
  ] },
  { file: 'visualizers/maximum-product-subarray-visualizer.html', api: 'PRODUCT_API', cases: [
    ['默认样例', [[2, 3, -2, 4]]],
    ['全负奇数', [[-2, -3, -4]]],
    ['含零', [[-2, 0, -1]]],
    ['单元素', [[7]]],
  ] },
  { file: 'visualizers/koko-eating-bananas-visualizer.html', api: 'KOKO_API', cases: [
    ['默认样例', [[3, 6, 7, 11], 8]],
    ['二分边界', [[1, 2, 3, 4, 5], 6]],
    ['大数组', [[1, 2, 3, 4, 5], 7]],
    ['单堆', [[7], 1]],
  ] },
  { file: 'visualizers/sudoku-solver-visualizer.html', api: 'SUDOKU_API', cases: [
    ['默认数独', [[[5, 3, 0, 0, 7, 0, 0, 0, 0], [6, 0, 0, 1, 9, 5, 0, 0, 0], [0, 9, 8, 0, 0, 0, 0, 6, 0], [8, 0, 0, 0, 6, 0, 0, 0, 3], [4, 0, 0, 8, 0, 3, 0, 0, 1], [7, 0, 0, 0, 2, 0, 0, 0, 6], [0, 6, 0, 0, 0, 0, 2, 8, 0], [0, 0, 0, 4, 1, 9, 0, 0, 5], [0, 0, 0, 0, 8, 0, 0, 7, 9]]]],
    ['简单数独', [[[0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0]]]],
  ] },
  { file: 'visualizers/generate-parentheses-visualizer.html', api: 'GEN_API', cases: [
    ['n=2', [2]],
    ['n=3', [3]],
    ['n=4', [4]],
  ] },
  { file: 'visualizers/word-search-visualizer.html', api: 'WS_API', cases: [
    ['默认命中', [{ board: [['a', 'b'], ['c', 'd']], word: 'abd' }]],
    ['无命中', [{ board: [['a', 'b'], ['c', 'd']], word: 'abcb' }]],
    ['多起点', [{ board: [['a', 'b'], ['c', 'd']], word: 'ac' }]],
  ] },
  { file: 'visualizers/permutations-visualizer.html', api: 'PERM_API', cases: [
    ['三个数', [[1, 2, 3]]],
    ['四个数', [[1, 2, 3, 4]]],
    ['含重复', [[1, 1, 2]]],
  ] },
  { file: 'visualizers/implement-queue-using-stacks-visualizer.html', api: 'QUEUE_API', cases: [
    ['默认操作', [[{ method: 'push', value: 1 }, { method: 'push', value: 2 }, { method: 'push', value: 3 }, { method: 'pop' }, { method: 'pop' }, { method: 'push', value: 4 }, { method: 'pop' }]]],
    ['连续出队', [[{ method: 'push', value: 1 }, { method: 'push', value: 2 }, { method: 'push', value: 3 }, { method: 'pop' }, { method: 'pop' }, { method: 'pop' }, { method: 'pop' }]]],
    ['空队列出队', [[{ method: 'pop' }, { method: 'pop' }]]],
  ] },
  { file: 'visualizers/validate-stack-sequences-visualizer.html', api: 'STACKSEQ_API', cases: [
    ['合法序列', [{ pushed: [1, 2, 3, 4, 5], popped: [4, 5, 3, 2, 1] }]],
    ['非法序列', [{ pushed: [1, 2, 3, 4, 5], popped: [4, 3, 5, 1, 2] }]],
    ['空序列', [{ pushed: [], popped: [] }]],
  ] },
  { file: 'visualizers/queue-reconstruction-by-height-visualizer.html', api: 'QUEUE406_API', cases: [
    ['默认样例', [[[7, 0], [4, 4], [7, 1], [5, 0], [6, 1], [5, 2]]]],
    ['同身高', [[[5, 0], [5, 1], [4, 0]]]],
    ['单人', [[[6, 0]]]],
  ] },
  { file: 'visualizers/smallest-subsequence-of-distinct-characters-visualizer.html', api: 'SUBSEQ_API', cases: [
    ['默认样例', ['bcabc']],
    ['重复较多', ['cbacdcbc']],
    ['已最简', ['abc']],
  ] },
  { file: 'visualizers/reorganize-string-visualizer.html', api: 'REORG_API', cases: [
    ['默认样例', ['aab']],
    ['无法重构', ['aaab']],
    ['单字符', ['a']],
  ] },
  { file: 'visualizers/next-permutation-visualizer.html', api: 'NEXTPERM_API', cases: [
    ['默认样例', [[1, 2, 3]]],
    ['末位下降', [[1, 3, 2]]],
    ['已最大', [[3, 2, 1]]],
  ] },
  { file: 'visualizers/rotate-image-visualizer.html', api: 'ROTATE_API', cases: [
    ['3×3', [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]]],
    ['4×4', [[[5, 1, 9, 11], [6, 10, 1, 12], [11, 13, 3, 10], [4, 8, 12, 7]]]],
    ['2×2', [[[1, 2], [3, 4]]]],
  ] },
  { file: 'visualizers/minimum-size-subarray-sum-visualizer.html', api: 'MINSUB_API', cases: [
    ['默认样例', [7, [2, 3, 1, 2, 4, 3]]],
    ['无解', [11, [1, 2, 3]]],
    ['单元素', [4, [4]]],
  ] },
  { file: 'visualizers/partition-labels-visualizer.html', api: 'PARTITION_API', cases: [
    ['默认样例', ['ababcbacadefegdehijhklij']],
    ['全相同', ['aaaa']],
    ['无重叠', ['abc']],
  ] },
  { file: 'visualizers/jump-game-ii-visualizer.html', api: 'JUMP_API', cases: [
    ['默认样例', [[2, 3, 1, 1, 4]]],
    ['需多次跳', [[2, 3, 0, 1, 4]]],
    ['单步到达', [[1, 1, 1, 1]]],
  ] },
  { file: 'visualizers/best-time-to-buy-and-sell-stock-with-cooldown-visualizer.html', api: 'STOCK_API', cases: [
    ['默认样例', [[1, 2, 3, 0, 2]]],
    ['上涨行情', [[1, 2, 3, 4, 5]]],
    ['单日', [[5]]],
  ] },
  { file: 'visualizers/recover-binary-search-tree-visualizer.html', api: 'RECOVER_API', cases: [
    ['相邻交换', [[1, 3, 2]]],
    ['非相邻交换', [[3, 2, 1]]],
  ] },
  { file: 'visualizers/task-scheduler-visualizer.html', api: 'TASK_SCHED_API', cases: [
    ['三高任务 + 填充', ['AAABBCD', 2]],
    ['成对任务与冷却', ['AAABBB', 2]],
    ['四类交错', ['ABACABCD', 2]],
    ['无冷却', ['AAABBB', 0]],
    ['单任务重复', ['AAAA', 2]],
  ] },
  { file: 'visualizers/gas-station-visualizer.html', api: 'GAS_API', cases: [
    ['默认可行', [[1, 2, 3, 4, 5], [3, 4, 5, 1, 2]]],
    ['无解', [[2, 3, 4], [3, 4, 3]]],
    ['多次重置', [[4, 1, 2, 5], [3, 5, 3, 0]]],
    ['单站可行', [[5], [5]]],
  ] },
  { file: 'visualizers/advantage-shuffle-visualizer.html', api: 'ADVANTAGE_API', cases: [
    ['默认样例', [[2, 7, 11, 15], [1, 10, 4, 11]]],
    ['全部取胜', [[3, 4, 5], [1, 2, 0]]],
    ['无法取胜', [[1, 2, 3], [4, 5, 6]]],
    ['重复值', [[2, 2, 2, 3], [2, 2, 2, 2]]],
  ] },
  { file: 'visualizers/candy-visualizer.html', api: 'CANDY_API', cases: [
    ['经典峰值', [[1, 0, 2]]],
    ['严格递增', [[1, 2, 3, 4]]],
    ['严格递减', [[5, 4, 3, 2, 1]]],
    ['V 形谷底', [[3, 2, 1, 2, 3]]],
    ['相等平台', [[1, 2, 2, 2, 1]]],
    ['单孩子', [[7]]],
  ] },
  { file: 'visualizers/remove-k-digits-visualizer.html', api: 'REMOVE_K_API', cases: [
    ['默认删峰值', ['1432219', 3]],
    ['前导零', ['10200', 1]],
    ['递增尾部删除', ['12345', 2]],
    ['全部删除', ['10', 2]],
    ['相等数字', ['112', 1]],
    ['无删除', ['10200', 0]],
  ] },
  { file: 'visualizers/longest-repeating-character-replacement-visualizer.html', api: 'REPEAT_CHAR_API', cases: [
    ['默认窗口', ['AABABBA', 1]],
    ['窗口扩张', ['ABABBB', 2]],
    ['k=0', ['ABAAAC', 0]],
    ['全相同', ['AAAA', 2]],
    ['单字符', ['A', 0]],
  ] },
  { file: 'visualizers/jump-game-visualizer.html', api: 'JUMPGAME_API', cases: [
    ['默认可达', [[2, 3, 1, 1, 4]]],
    ['中途断点', [[3, 2, 1, 0, 4]]],
    ['单点终点', [[0]]],
    ['恰好铺桥', [[2, 0, 0]]],
    ['全零阻断', [[2, 0, 0, 1]]],
    ['空数组', [[]]],
  ] },
  { file: 'visualizers/minimum-path-sum-visualizer.html', api: 'MINPATH_API', cases: [
    ['默认 3×3', [[[1, 3, 1], [1, 5, 1], [4, 2, 1]]]],
    ['单格', [[[7]]]],
    ['单行', [[[1, 2, 3, 4]]]],
    ['代价对比', [[[1, 8, 1], [2, 9, 1], [3, 7, 1]]]],
    ['4×4 网格', [[[1, 2, 3, 4], [9, 8, 7, 5], [2, 3, 6, 6], [4, 1, 2, 1]]]],
  ] },
  { file: 'visualizers/best-time-to-buy-and-sell-stock-with-transaction-fee-visualizer.html', api: 'STOCK_FEE_API', cases: [
    ['默认样例', [[1, 3, 2, 8, 4, 9], 2]],
    ['持续上涨', [[1, 2, 3, 4, 5], 1]],
    ['持续下跌', [[5, 4, 3, 2, 1], 1]],
    ['零手续费', [[0, 5, 0, 5], 0]],
    ['单日', [[7], 3]],
  ] },
  { file: 'visualizers/grumpy-bookstore-owner-visualizer.html', api: 'GRUMPY_API', cases: [
    ['默认样例', [[1, 0, 1, 2, 1, 1, 7, 5], [0, 1, 0, 1, 0, 1, 0, 1], 3]],
    ['全员生气', [[4, 2, 5], [1, 1, 1], 2]],
    ['无人生气', [[4, 2, 5], [0, 0, 0], 2]],
    ['窗口覆盖全部', [[2, 3, 1, 4], [1, 0, 1, 1], 4]],
    ['一分钟窗口', [[1, 5, 3], [1, 1, 0], 1]],
    ['零顾客', [[0, 0, 0], [1, 0, 1], 2]],
  ] },
  { file: 'visualizers/non-overlapping-intervals-visualizer.html', api: 'NONOVERLAP_API', cases: [
    ['默认样例', [[[1, 2], [2, 3], [3, 4], [1, 3]]]],
    ['包含关系', [[[1, 4], [2, 3], [3, 4]]]],
    ['首尾相接', [[[1, 2], [2, 3], [3, 4], [4, 5]]]],
    ['完全分离', [[[1, 2], [3, 4], [5, 6]]]],
    ['重复区间', [[[1, 2], [1, 2], [1, 2]]]],
    ['空数组', [[]]],
  ] },
  { file: 'visualizers/flatten-binary-tree-to-linked-list-visualizer.html', api: 'FLATTEN_API', cases: [
    ['默认混合树', [[1, 2, 5, 3, 4, null, 6]]],
    ['单节点', [[7]]],
    ['左子树右链', [[1, 2, null, null, 3]]],
    ['纯右链', [[1, null, 2, null, 3, null, 4]]],
    ['重复值', [[1, 2, 2, 3, null, null, 4]]],
    ['空树', [[]]],
  ] },
  { file: 'visualizers/maximum-binary-tree-visualizer.html', api: 'MAXTREE_API', cases: [
    ['默认混合', [[3, 2, 1, 6, 0, 5]]],
    ['严格递增', [[1, 2, 3, 4]]],
    ['严格递减', [[4, 3, 2, 1]]],
    ['单元素', [[7]]],
    ['双峰结构', [[5, 1, 2, 9, 8, 10]]],
    ['空数组', [[]]],
  ] },
  { file: 'visualizers/sort-list-visualizer.html', api: 'SORTLIST_API', cases: [
    ['默认偶数链', [[4, 2, 1, 3]]],
    ['空链表', [[]]],
    ['单节点', [[7]]],
    ['两节点逆序', [[5, 4]]],
    ['奇数链与重复值', [[3, -1, 2, 0, -1, 4]]],
    ['完全逆序', [[5, 4, 3, 2, 1]]],
  ] },
  { file: 'visualizers/reverse-nodes-in-k-group-visualizer.html', api: 'REVERSEKG_API', cases: [
    ['默认 k=2 有余数', [[1, 2, 3, 4, 5], 2]],
    ['默认 k=3 有余数', [[1, 2, 3, 4, 5], 3]],
    ['正好整除', [[1, 2, 3, 4], 2]],
    ['k=1', [[1, 2, 3], 1]],
    ['k 大于长度', [[1, 2], 5]],
    ['重复值', [[1, 1, 2, 2, 3], 2]],
    ['空链表', [[], 2]],
  ] },
  { file: 'visualizers/word-ladder-visualizer.html', api: 'WORDLADDER_API', cases: [
    ['默认接龙', ['hit', 'cog', ['hot', 'dot', 'dog', 'lot', 'log', 'cog']]],
    ['终点不可达', ['abc', 'xyz', ['abd', 'xyz', 'xya']]],
    ['起点即终点', ['hot', 'hot', ['hot']]],
    ['单字母路径', ['a', 'c', ['c']]],
    ['多条最短路', ['lost', 'cast', ['last', 'cost', 'cast', 'post']]],
    ['重复词库', ['hit', 'cog', ['hot', 'hot', 'dot', 'dot', 'dog', 'cog']]],
  ] },
  { file: 'visualizers/clone-graph-visualizer.html', api: 'CLONE_GRAPH_API', cases: [
    ['默认方环', [[[2, 4], [1, 3], [2, 4], [1, 3]]]],
    ['单节点无边', [[[]]]],
    ['两节点相连', [[[2], [1]]]],
    ['链式图', [[[2], [1, 3], [2, 4], [3]]]],
    ['星形图', [[[2, 3, 4, 5], [1], [1], [1], [1]]]],
    ['三角形', [[[2, 3], [1, 3], [1, 2]]]],
    ['非顺序 DFS', [[[3, 2], [1, 4], [1], [2]]]],
    ['空图', [[]]],
  ] },
  { file: 'visualizers/evaluate-division-visualizer.html', api: 'EVAL_DIVISION_API', cases: [
    ['默认链式', [[['a', 'b'], ['b', 'c']], [2, 3], [['a', 'c'], ['b', 'a'], ['a', 'e'], ['a', 'a'], ['x', 'x']]]],
    ['多连通分量', [[['a', 'b'], ['b', 'c'], ['d', 'e']], [2, 3, 4], [['a', 'c'], ['d', 'e'], ['c', 'a'], ['a', 'd']]]],
    ['小数与环路', [[['a', 'b'], ['b', 'c'], ['c', 'a']], [2, 4, 0.125], [['a', 'c'], ['c', 'b'], ['a', 'a']]]],
    ['自比值', [[['a', 'b'], ['b', 'b']], [3, 1], [['b', 'b'], ['b', 'a'], ['a', 'b']]]],
    ['无查询', [[['a', 'b']], [2], []]],
  ] },
  { file: 'visualizers/cheapest-flights-within-k-stops-visualizer.html', api: 'CHEAPFLIGHT_API', cases: [
    ['默认中转', [4, [[0, 1, 100], [1, 2, 100], [2, 0, 100], [1, 3, 600], [2, 3, 200]], 0, 3, 1]],
    ['禁止中转', [3, [[0, 1, 100], [0, 2, 500], [1, 2, 100]], 0, 2, 0]],
    ['两站省钱', [4, [[0, 1, 10], [1, 2, 10], [2, 3, 10], [0, 3, 100]], 0, 3, 2]],
    ['不可达', [3, [[0, 1, 50], [1, 2, 50]], 0, 2, 0]],
    ['重复航班', [2, [[0, 1, 10], [0, 1, 5]], 1, 1, 0]],
    ['环路与回程', [3, [[0, 1, 5], [1, 0, 2], [1, 2, 7], [0, 2, 20]], 0, 2, 2]],
  ] },
  { file: 'visualizers/rotting-oranges-visualizer.html', api: 'ROTTING_API', cases: [
    ['默认多源', [[[2, 1, 1], [1, 1, 0], [0, 1, 1]]]],
    ['双边推进', [[[2, 1, 1], [1, 1, 0], [0, 1, 2]]]],
    ['全空', [[[0, 0], [0, 0]]]],
    ['只有新鲜', [[[1, 1], [1, 1]]]],
    ['没有新鲜', [[[2, 0], [0, 2]]]],
    ['连通分量阻断', [[[2, 1, 0, 1], [1, 1, 0, 1]]]],
    ['单个腐烂', [[[2]]]],
  ] },
  { file: 'visualizers/maximum-profit-in-job-scheduling-visualizer.html', api: 'JOBSCHED_API', cases: [
    ['默认加权调度', [[1, 2, 3, 3], [3, 4, 5, 6], [50, 10, 40, 70]]],
    ['单个工作', [[5], [9], [42]]],
    ['全部重叠', [[1, 2, 3], [4, 5, 6], [10, 20, 30]]],
    ['全部兼容', [[1, 3, 6], [2, 5, 8], [10, 20, 30]]],
    ['端点相接', [[1, 3, 5], [3, 5, 7], [10, 20, 30]]],
    ['长链与岔路', [[1, 2, 3, 4, 6], [3, 4, 5, 6, 7], [20, 20, 60, 20, 20]]],
    ['零报酬', [[1, 2, 3], [2, 3, 4], [0, 0, 0]]],
    ['空输入', [[], [], []]],
  ] },
];

const selected = process.argv.slice(2);
const expectationsToRun = expectations
  .filter((expectation) => !selected.length || selected.includes(expectation.file));

for (const expectation of expectationsToRun) {
  const { api } = loadPage(expectation.file, expectation.api);
  for (const [name, args] of expectation.cases) {
    runCase(expectation.file, expectation.api, api, name, args);
  }
  console.log(`✓ ${expectation.file}：${expectation.cases.length} 组输入全部通过`);
}

if (expectationsToRun.length === 0) throw new Error('没有匹配的验证对象');
console.log(`LeetCode 可视化器自动化回归全部通过：${expectationsToRun.length} 个页面。`);
