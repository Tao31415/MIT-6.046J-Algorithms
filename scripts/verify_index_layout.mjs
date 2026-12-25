import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const s = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const js = s.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(js);

const sections = [], cards = [], groups = [];
for (const m of s.matchAll(/<section class="module" id="(m\d+)" data-module="(m\d+)" data-course="([^"]+)"([^>]*)>([\s\S]*?)<\/section>/g)) {
  const sec = { id:m[1], dataset:{module:m[2], course:m[3]}, style:{}, cards:[], querySelectorAll(sel){return sel==='.card'?this.cards:[];} };
  sections.push(sec);
}
// 按 m7 实际 DOM 顺序建立卡片与分组标题的兄弟链
const m7 = sections.find(x => x.id === 'm7');
const m7body = s.match(/<section class="module" id="m7"[\s\S]*?<\/section>/)[0];
const nodesInOrder = [];
for (const m of m7body.matchAll(/<h3 class="viz-group" data-group="([^"]+)">|<article class="card vcard"([^>]*)>/g)) {
  if (m[1]) {
    const g = { className:'viz-group', dataset:{group:m[1]}, style:{}, classList:{contains:()=>true}, nextElementSibling:null };
    groups.push(g); nodesInOrder.push(g);
  } else {
    const get = k => (m[2].match(new RegExp(k+'="([^"]*)"'))||[])[1] || '';
    const card = { className:'card', dataset:{module:get('data-module'), kind:get('data-kind')||'lecture', category:get('data-category'), search:get('data-search')}, style:{}, classList:{contains:(c)=>c==='card'}, closest(){return m7;} };
    m7.cards.push(card); cards.push(card); nodesInOrder.push(card);
  }
}
// 其他模块卡片
for (const sec of sections) {
  if (sec === m7) continue;
  const body = s.match(new RegExp('<section class="module" id="'+sec.id+'"[\\s\\S]*?<\\/section>'))[0];
  for (const m of body.matchAll(/<article class="card([^"]*)"([^>]*)>/g)) {
    const get = k => (m[2].match(new RegExp(k+'="([^"]*)"'))||[])[1] || '';
    const card = { dataset:{module:get('data-module'), kind:get('data-kind')||'lecture', category:get('data-category'), search:get('data-search')}, style:{}, closest(){return sec;} };
    sec.cards.push(card); cards.push(card);
  }
}
nodesInOrder.forEach((n,i) => { n.nextElementSibling = nodesInOrder[i+1] || null; });

const el = () => ({ innerHTML:'', textContent:'', value:'', style:{}, dataset:{},
  classList:{ toggle(){}, add(){}, remove(){}, contains(){return true;} },
  setAttribute(){}, addEventListener(ev,fn){this[ev]=fn;}, querySelectorAll(){return [];},
  closest(){return null;}, focus(){}, blur(){} });
const nodes = { q:el(), count:el(), empty:el(), chips:el(), tabs:el() };
nodes['course-tabs'] = nodes.tabs;
nodes.tabs.querySelectorAll = sel => sel === '.tab' ? ['all','6046','6006','viz','archives'].map(c => ({dataset:{course:c},classList:{toggle(){}},setAttribute(){}})) : [];
const handlers = {};
const location = { hash:'' };
const ctx = {
  window:{ addEventListener(ev,fn){handlers['w:'+ev]=fn;} }, document:{ getElementById:id=>nodes[id],
    querySelectorAll(sel){ return sel==='.card'?cards : sel==='.module'?sections : sel==='.viz-group'?groups : []; },
    addEventListener(ev,fn){handlers[ev]=fn;}, activeElement:{tagName:'BODY'} },
  location, navigator:{}, requestAnimationFrame:fn=>fn(), URLSearchParams, console,
};
vm.createContext(ctx); vm.runInContext(js, ctx);
function visible(){ return cards.filter(c => c.style.display!=='none' && c.closest().style.display!=='none'); }
function check(label, expected, expectedCountText){
  const v = visible();
  console.log(`${v.length===expected?'OK':'FAIL'} ${label}: ${v.length} (expect ${expected}) count="${nodes.count.textContent}"`);
  if (v.length!==expected || (expectedCountText && !nodes.count.textContent.includes(expectedCountText))) process.exitCode=1;
}
check('initial all', 275, '178 工具');
function tab(c){ nodes.tabs.click({target:{closest:()=>({dataset:{course:c}})}}); }
function chip(f){ nodes.chips.click({target:{closest:()=>({dataset:{filter:f}})}}); }
tab('6046'); check('tab 6046', 25, '25 讲');
tab('6006'); check('tab 6006', 69, '21 讲');
tab('viz'); check('tab viz', 178, '178 工具');
console.log('viz groups visible (viz tab):', groups.filter(g=>g.style.display!=='none').length, '/', groups.length);
chip('cat:graphs'); check('viz category graphs', cards.filter(c=>c.dataset.category==='graphs').length);
chip('all'); check('viz all categories', 178);
console.log('viz groups visible:', groups.filter(g=>g.style.display!=='none').length, '/', groups.length);
tab('archives'); check('tab archives', 3);
tab('all'); check('tab all', 275);
nodes.q.value='SRTBOT'; nodes.q.input(); check('search SRTBOT', visible().length);
nodes.q.value=''; nodes.q.input();
tab('6006'); console.log('hash after tab 6006:', location.hash);
vm.runInContext('fromHash()', ctx); check('after fromHash', 69);
location.hash='#m8'; vm.runInContext('fromHash()', ctx); check('anchor #m8', 69);
