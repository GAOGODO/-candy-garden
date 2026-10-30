const test=require('node:test'),assert=require('node:assert/strict'),C=require('../engine.js');
function game(){let n=81;const g=new C.Game(9,()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;},{randomDrops:false});g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%5));g.ice=new Set([16,25,50]);return g;}
test('完整棋盘没有空缺时，糖果和冰层不凭空移动',()=>{
 const g=game(),before=g.board.map(t=>t.id),ice=[...g.ice];const frames=[];g.fill(frames);
 assert.deepEqual(g.board.map(t=>t.id),before);assert.deepEqual([...g.ice].sort((a,b)=>a-b),ice);assert.deepEqual(frames[0].movements,[]);
});
test('下方有真实空缺才移动糖果，未碎冰层固定原格',()=>{
 const g=game(),frozen=g.board[16].id,unchanged=g.board[25].id;g.board[48]=null;g.board[56]=null;
 const before=g.board.map(t=>t?.id),frames=[];g.fill(frames);const f=frames[0];
 assert.equal(g.board[32].id,frozen);assert.equal(g.ice.has(32),false);assert.ok(g.ice.has(16));assert.notEqual(g.board[16].id,frozen);assert.equal(g.board[25].id,unchanged);assert.ok(g.ice.has(25));
 for(const move of f.movements.filter(m=>!m.fresh)){const origin=before.indexOf(move.id);const holes=before.filter((id,i)=>i>origin&&i%8===origin%8&&!id).length;assert.equal(move.toRow-move.fromRow,holes);}
 assert.equal(f.ice.length,3);
});
test('空缺在冰糖上方或其他列时，冰糖留在原格',()=>{
 const g=game(),id=g.board[16].id;g.board[0]=null;g.board[57]=null;g.fill([]);assert.equal(g.board[16].id,id);assert.ok(g.ice.has(16));
});
test('相邻消除解冻后下落，不把已碎冰层重新套给糖果',()=>{
 const g=game(),id=g.board[16].id;g.combo=1;const frames=[];g.clear(new Set([24]),new Map(),frames);assert.equal(g.ice.has(16),false);g.fill(frames);const at=g.board.findIndex(t=>t.id===id);assert.equal(at,24);assert.equal(g.ice.has(at),false);assert.ok(frames[0].broken.includes(16));
});
test('冰层在原格参与相邻解冻，经过其他格的糖果不携带冰层',()=>{
 const g=game();g.ice=new Set([16]);g.board[56]=null;g.fill([]);assert.ok(g.ice.has(16));assert.equal(g.ice.has(24),false);assert.equal(g.progress,0);g.combo=1;g.clear(new Set([25]),new Map(),[]);assert.ok(g.ice.has(16));assert.equal(g.progress,0);g.clear(new Set([17]),new Map(),[]);assert.equal(g.ice.size,0);assert.equal(g.progress,1);
});
test('第30关仍为10步、24个外围冰块',()=>{const c=C.levelConfig(30);assert.equal(c.moves,10);assert.equal(c.target,24);assert.equal(c.ice.length,24);assert.equal(c.iceLayout,'edges');});
