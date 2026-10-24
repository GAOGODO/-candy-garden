const test=require('node:test'),assert=require('node:assert/strict'),C=require('../engine.js'),F=require('../feedback.js');
test('领取邻格道具不向外传播解冻，因果动画与引擎冰层一致',()=>{
 let seed=17;const g=new C.Game(1,()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},{randomDrops:false});
 g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%5));g.board[0].special='col';g.board[1]={...g.tile(-3),drop:'hammer'};g.ice=new Set([2]);
 const frames=[];g.clear(new Set([0]),new Map(),frames);assert.equal(g.collectedItems.hammer,1);assert.equal(g.ice.has(2),true);assert.ok(F.sequence(frames[0]).every(frame=>frame.ice.includes(2)));
});
