const test=require('node:test'),assert=require('node:assert/strict'),C=require('../engine.js'),F=require('../feedback.js');
const rng=(seed=17)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
function bare(){const g=new C.Game(1,rng(),{randomDrops:false});g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%5));g.config.target=99999;return g;}

test('重力记录真实下落距离，静止糖无动画，新糖只从各列顶部进入',()=>{
  const g=bare(),ids=g.board.map(t=>t.id);
  for(const at of [24,32,40])g.board[at]=null;
  const frames=[];g.fill(frames);const f=frames.at(-1);
  for(const [from,to]of [[0,24],[8,32],[16,40]]) {
    assert.equal(f.board[to].id,ids[from]);assert.deepEqual(f.movements.find(m=>m.id===ids[from]),{id:ids[from],at:to,column:0,fromRow:from/8,toRow:to/8,fresh:false});
  }
  assert.equal(f.movements.filter(m=>m.fresh).length,3);
  assert.deepEqual(f.movements.filter(m=>m.fresh).map(m=>m.fromRow),[-3,-2,-1]);
  assert.ok(f.movements.every(m=>m.column===0&&m.toRow>m.fromRow));
  assert.equal(f.movements.some(m=>m.id===ids[48]),false);
  const stable=[];g.fill(stable);assert.deepEqual(stable[0].movements,[]);
});

test('真实消除同波特效同时响应，后续命中分下一波，消除集合不重复或漏算',()=>{
  const g=bare();g.board[8].special='row';g.board[18].special='col';g.board[12].special='bomb';g.board[50].special='bomb';
  const frames=[];g.clear(new Set([8,18]),new Map(),frames);const frame=frames[0],stages=F.sequence(frame);
  const rowWave=stages.findIndex(s=>s.effects.some(e=>e.type==='row'&&e.at===8));
  const colWave=stages.findIndex(s=>s.effects.some(e=>e.type==='col'&&e.at===18));
  const bombWave=stages.findIndex(s=>s.effects.some(e=>e.type==='bomb'&&e.at===12));
  assert.equal(rowWave,colWave);assert.ok(bombWave>rowWave);assert.equal(stages[rowWave].simultaneous,true);
  const removed=stages.flatMap(s=>s.removed);assert.equal(removed.length,new Set(removed).size);
  assert.deepEqual([...removed].sort((a,b)=>a-b),[...frame.removed].sort((a,b)=>a-b));
  const cleared=new Set();for(const stage of stages){for(const at of cleared)assert.equal(stage.board[at],null);stage.removed.forEach(at=>cleared.add(at));}
});

test('冻结名单在下落后仍按糖果身份定位，所有原特效在同一轮开始',()=>{
  const g=bare();g.board[2].special='row';g.board[7].special='bomb';const ids=[g.board[2].id,g.board[7].id];
  g.progress=g.config.target;g.captureWinSpecials();g.board[26]=null;g.fill([]);g.resolve=()=>false;g.finish([]);
  const frames=g.nextSpecialBonus(),clear=frames.find(f=>f.kind==='clear');
  assert.ok(clear.effects.some(e=>e.type==='row'&&e.at===10));
  assert.deepEqual(clear.effects.filter(e=>['row','bomb'].includes(e.type)).map(e=>clear.board[e.at].id).sort((a,b)=>a-b),ids.sort((a,b)=>a-b));
  assert.equal(F.sequence(clear).filter(s=>s.effects.some(e=>['row','bomb'].includes(e.type))).length,1);
});

test('流星后剩余特效统一收尾，收尾不造新特效，最终分数和奖励幂等',()=>{
  for(const moves of [0,3]) {
    const g=bare(),p=C.newProfile();g.progress=g.config.target;g.moves=moves;g.finish([]);g.nextBonus();
    // Reproduce powers created late by the meteor cascades and an eligible four-match.
    g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%5));g.board[0].special='row';g.board[63]=g.tile(-2,'rainbow');
    for(const at of [32,33,34,35])g.board[at]=g.tile(1);
    assert.equal(C.settle(p,g),null);
    const frames=g.nextCleanup();assert.ok(frames.length);assert.ok(frames.every(f=>f.bonusPhase==='cleanup'));
    assert.equal(g.hasRemainingSpecials(),false);assert.equal(C.findMatches(g.board).length,0);
    assert.ok(frames.every(f=>f.created.every(e=>!['row','col','bomb','rainbow'].includes(e.type))));
    assert.equal(g.moves,0);const score=g.score;assert.deepEqual(g.nextCleanup(),[]);assert.equal(g.score,score);
    const result=C.settle(p,g);assert.ok(result);assert.equal(result.stars,g.stars);const coins=p.coins;assert.equal(C.settle(p,g),null);assert.equal(p.coins,coins);
  }
});
