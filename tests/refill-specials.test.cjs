const test=require('node:test'),assert=require('node:assert/strict'),C=require('../engine.js');
const rng=(seed=17)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
test('顶部随机补糖不产生特效，已有特效按真实重力下落',()=>{
 for(let id=1;id<=50;id++)for(let seed=1;seed<=4;seed++) {
  const game=new C.Game(id,rng(seed*91+id),{randomDrops:false});
  const at=game.board.findIndex((tile,i)=>i<24&&!tile.special),original=game.board[at].id;
  game.board[at].special='rainbow';game.board[at].color=-2;
  game.board[at+32]=null;game.board[at+40]=null;
  const frames=[];game.fill(frames);const frame=frames.at(-1);
  const movement=frame.movements.find(m=>m.id===original);
  assert.ok(movement&&!movement.fresh&&movement.toRow>movement.fromRow);
  for(const m of frame.movements.filter(m=>m.fresh))assert.ok(!['row','col','bomb','rainbow'].includes(frame.board[m.at].special));
 }
});
test('合法五连仍生成彩虹糖，不把连消生成误当随机补入',()=>{
 const game=new C.Game(1,rng(),{randomDrops:false});game.config.target=99999;
 game.board=Array.from({length:64},(_,i)=>game.tile((i%8+Math.floor(i/8)*2)%5));
 for(const at of [24,25,27,28,18])game.board[at]=game.tile(3);game.board[26]=game.tile(1);
 const result=game.swap(18,26);assert.equal(result.valid,true);
 assert.ok(result.frames.some(f=>f.created.some(e=>e.type==='rainbow')));
});
