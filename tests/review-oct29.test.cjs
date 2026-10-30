const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../engine.js'),F=require('../feedback.js');
const rng=(seed=29)=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
function bare(){const g=new C.Game(1,rng(),{randomDrops:false});g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%5));return g;}
test('同向条纹分别消除所在行或列，异向条纹才产生十字，动画无多余方向',()=>{
 for(const [types,pair,pattern,lineCount] of [[['row','row'],[27,28],'row',8],[['row','row'],[27,35],'row',16],[['col','col'],[27,35],'col',8],[['col','col'],[27,28],'col',16],[['row','col'],[27,28],'cross',15],[['col','row'],[27,28],'cross',15]]){
  const g=bare();pair.forEach((at,i)=>g.board[at].special=types[i]);const out=g.swap(...pair),frame=out.frames.find(f=>f.kind==='clear'),effect=frame.effects.find(e=>e.type==='combo');
  assert.equal(effect.pattern,pattern);assert.equal(effect.cells.length,lineCount);
  const at=pair[1],expected=Array.from({length:64},(_,i)=>i).filter(i=>pattern==='row'?pair.some(p=>Math.floor(i/8)===Math.floor(p/8)):pattern==='col'?pair.some(p=>i%8===p%8):Math.floor(i/8)===Math.floor(at/8)||i%8===at%8);
  assert.deepEqual([...effect.cells].sort((a,b)=>a-b),[...new Set([...expected,...pair])].sort((a,b)=>a-b));
  const visuals=F.describeVisuals(F.sequence(frame)[0]);assert.deepEqual([...new Set(visuals.meteors.map(m=>m.axis))].sort(),pattern==='row'?['x']:pattern==='col'?['y']:['x','y']);
 }
});
test('恢复局保留道具总量，旧存档从棋盘和已领取数量推导上限',()=>{
 const g=new C.Game(1,rng());g.addRandomDrop(0);g.addRandomDrop(1);g.clear(new Set([0,1]),new Map(),[]);g.fill([]);g.resolve([]);const saved=g.serialize();
 const restored=C.Game.restore(saved,rng(71));assert.ok(restored);assert.equal(restored.dropCount,2);restored.board[0]=null;restored.random=()=>0;restored.fill([]);assert.equal(restored.board.some(t=>t.drop),false);
 delete saved.dropCount;assert.equal(C.Game.restore(saved).dropCount,2);
});
test('旧花卡按已通关星级迁移，动物和树独立保存，切换不倒灌收藏',()=>{
 const p=C.normalizeProfile({version:1,stars:{1:3,8:1},selectedCollection:'animals',settings:{sound:false,music:false}});
 assert.deepEqual(p.collections,{flowers:[1,8],animals:[],trees:[]});assert.equal(p.selectedCollection,'animals');assert.equal(p.settings.sound,false);assert.equal(Object.hasOwn(p.settings,'music'),false);
 const g=new C.Game(8,rng(),{collection:'animals'});g.state='won';g.bonusComplete=true;const r=C.settle(p,g);assert.equal(r.collection,'animals');assert.equal(r.collectionNew,true);assert.deepEqual(p.collections.animals,[8]);assert.deepEqual(p.collections.trees,[]);
 const next=new C.Game(8,rng(),{collection:'trees'});p.selectedCollection='flowers';next.state='won';next.bonusComplete=true;C.settle(p,next);assert.deepEqual(p.collections.trees,[8]);assert.deepEqual(p.collections.flowers,[1,8]);
 const normalized=C.normalizeProfile(JSON.parse(JSON.stringify(p)));assert.deepEqual(normalized.collections,p.collections);
});
test('恢复对局固定原图谱，失败不发卡，重复结算不重复发卡',()=>{
 const p=C.newProfile(),g=new C.Game(1,rng(),{collection:'animals'});C.saveTemporary(p,g);p.selectedCollection='trees';const restored=C.Game.restore(p.temporary);assert.equal(restored.collection,'animals');
 restored.state='won';restored.bonusComplete=true;C.settle(p,restored);assert.deepEqual(p.collections.animals,[1]);assert.deepEqual(p.collections.trees,[]);assert.equal(C.settle(p,restored),null);
 const lost=new C.Game(2,rng(),{collection:'trees'});lost.state='lost';C.settle(p,lost);assert.deepEqual(p.collections.trees,[]);
});
