const test=require('node:test'),assert=require('node:assert/strict'),C=require('../engine.js');
const rng=(seed=12)=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
function bare(){const g=new C.Game(1,rng(),{randomDrops:false});g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%g.config.colors));return g;}
function tool(g,at,item){g.board[at]=g.tile(-3);g.board[at].drop=item;}
test('随机道具中加5步约占10%，锤子与洗牌保持接近等量',()=>{
 const g=bare();g.random=rng(20261029);const counts={hammer:0,shuffle:0,moves:0};
 for(let i=0;i<10000;i++)counts[g.addRandomDrop(0).item]++;
 assert.ok(counts.moves>=800&&counts.moves<=1200,JSON.stringify(counts));
 for(const item of ['hammer','shuffle'])assert.ok(counts[item]>=4200&&counts[item]<=4800,JSON.stringify(counts));
});
test('独立道具无糖果颜色、不参与三连和彩虹组合',()=>{
 const g=bare();tool(g,1,'hammer');g.board[0]=g.tile(0);g.board[2]=g.tile(0);assert.equal(C.findMatches(g.board).some(m=>m.cells.includes(1)),false);
 g.board[0]=g.tile(-2,'rainbow');assert.equal(g.isCombo(0,1),false);assert.equal(g.swap(0,1).valid,false);assert.equal(g.collectedItems.hammer,0);
});
test('上下左右相邻消除领取；斜角、跨行和相邻道具不串联领取',()=>{
 for(const at of [19,28,26,35]){const g=bare();tool(g,27,'hammer');const frames=[];g.clear(new Set([at]),new Map(),frames);assert.equal(g.collectedItems.hammer,1);assert.equal(g.score,60);assert.ok(frames[0].removed.includes(27));}
 for(const at of [18,20,34,36]){const g=bare();tool(g,27,'shuffle');g.clear(new Set([at]),new Map(),[]);assert.equal(g.collectedItems.shuffle,0);}
 const edge=bare();tool(edge,8,'moves');edge.clear(new Set([7]),new Map(),[]);assert.equal(edge.collectedItems.moves,0);
 const g=bare();tool(g,1,'hammer');tool(g,2,'moves');g.clear(new Set([0]),new Map(),[]);assert.equal(g.collectedItems.hammer,1);assert.equal(g.collectedItems.moves,0);
});
test('条纹、炸弹与锤子直接命中领取，不把独立道具计入颜色目标',()=>{
 for(const special of ['row','bomb']){const g=bare();g.board[0]=g.tile(1,special);tool(g,1,'shuffle');g.clear(new Set([0]),new Map(),[]);assert.equal(g.collectedItems.shuffle,1);}
 const g=bare();tool(g,0,'moves');const progress=g.progress,moves=g.moves;assert.ok(g.use('hammer',0));assert.equal(g.collectedItems.moves,1);assert.equal(g.progress,progress);assert.equal(g.moves,moves);
});
test('50关稳定棋盘完整往返序列化，保留冰块、小熊糖、道具及计数',()=>{
 for(let id=1;id<=50;id++){
  const g=new C.Game(id,rng(id*113));for(let i=0;i<2&&g.state==='playing';i++)g.swap(...g.hint());
  if(g.state!=='playing')continue;
  const snapshot=g.serialize(),restored=C.Game.restore(JSON.parse(JSON.stringify(snapshot)),rng(911));assert.ok(restored,'level '+id);
  assert.deepEqual(restored.serialize(),snapshot);assert.equal(restored.config.id,id);assert.ok(restored.swap(...restored.hint()).valid);
 }
});
test('单份临时存档覆盖、跨刷新恢复，领取流水不重复，结算清空临时局',()=>{
 const p=C.newProfile(),a=new C.Game(9,rng(17));a.collectedItems.hammer=2;const stock=p.inventory.hammer;p.streak=2;
 assert.equal(C.saveTemporary(p,a),true);assert.equal(p.inventory.hammer,stock+2);assert.equal(p.temporary.id,9);assert.equal(p.active,null);
 C.saveTemporary(p,a);assert.equal(p.inventory.hammer,stock+2);
 const normalized=C.normalizeProfile(JSON.parse(JSON.stringify({...p,active:{id:9}})));assert.equal(normalized.streak,2);
 const restored=C.Game.restore(normalized.temporary);assert.deepEqual(restored.ice,a.ice);assert.deepEqual(C.awardPickups(normalized,restored.pickupRun,restored.collectedItems),{hammer:0,shuffle:0,moves:0});
 const b=new C.Game(15,rng(77));assert.equal(C.saveTemporary(normalized,b),true);assert.equal(normalized.temporary.id,15);assert.notEqual(normalized.temporary.pickupRun,a.pickupRun);
 b.state='lost';C.settle(normalized,b);assert.equal(normalized.temporary,null);assert.equal(C.saveTemporary(normalized,b),false);
});
test('临时存档拒绝损坏和已结束局，不覆盖有效局或影响金币库存',()=>{
 const p=C.newProfile(),g=new C.Game(1,rng());C.saveTemporary(p,g);const saved=g.serialize(),initial=structuredClone(p);
 const variants=[s=>s.board.pop(),s=>s.board[1].id=s.board[0].id,s=>s.board[0].color=999,s=>s.moves=0,s=>s.state='won',s=>s.progress=999,s=>s.pickupRun='__proto__',s=>s.ice=[-1],s=>s.sequence=0,s=>s.awardedItems.hammer=100];
 for(const mutate of variants){const invalid=structuredClone(saved);mutate(invalid);assert.equal(C.Game.restore(invalid),null);assert.equal(C.normalizeProfile({...p,temporary:invalid}).temporary,null);}
 assert.deepEqual(p,initial);assert.equal(C.Game.restore(undefined),null);
});

test('同一临时局在不同页面完成只结算一次，旧快照不可重新保存',()=>{
 const p=C.newProfile(),g=new C.Game(1,rng(121));C.saveTemporary(p,g);const other=C.Game.restore(p.temporary);
 g.state=other.state='won';g.bonusComplete=other.bonusComplete=true;g.score=other.score=1000;
 assert.ok(C.settle(p,g));const coins=p.coins,stars={...p.stars},stock={...p.inventory},streak=p.streak;
 const normalized=C.normalizeProfile(JSON.parse(JSON.stringify(p)));assert.equal(C.settle(normalized,other),null);
 assert.equal(normalized.coins,coins);assert.deepEqual(normalized.stars,stars);assert.deepEqual(normalized.inventory,stock);assert.equal(normalized.streak,streak);
 other.state='playing';other.progress=0;assert.equal(C.saveTemporary(normalized,other),false);assert.equal(normalized.temporary,null);
});
