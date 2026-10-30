const test=require('node:test'),assert=require('node:assert/strict'),C=require('../engine.js');
const rng=(seed=17)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};

test('更新前的在玩对局保留旧目标、步数、冰层与库存，不套用新难度',()=>{
  const g=new C.Game(6,rng()),snapshot=g.serialize();
  delete snapshot.rulesVersion;
  snapshot.moves=7;snapshot.progress=31; // Old target 32 exceeds the rebalanced relief target.
  const restored=C.Game.restore(snapshot,rng());
  assert.ok(restored);assert.equal(restored.config.target,32);assert.equal(restored.moves,7);assert.equal(restored.progress,31);
  assert.deepEqual(restored.board,snapshot.board);
  assert.equal(restored.serialize().rulesVersion,1);
  const profile=C.normalizeProfile({version:1,temporary:snapshot,inventory:{hammer:0,shuffle:7,moves:1}});
  assert.deepEqual(profile.inventory,{hammer:0,shuffle:7,moves:1});assert.ok(profile.temporary);
  assert.equal(C.Game.restore(profile.temporary).config.target,32);
  assert.equal(new C.Game(6,rng()).config.target,22);
  const ice=new C.Game(30,rng()).serialize();delete ice.rulesVersion;
  ice.ice=[24,25,26,27,28,29,30,31,32,33,34,35];
  const oldIce=C.Game.restore(ice);assert.ok(oldIce);assert.deepEqual([...oldIce.ice],ice.ice);
});

test('新对局往返保留新版规则，未来未知规则拒绝误读',()=>{
  for(const id of [5,6,10,15,30,50]) {
    const g=new C.Game(id,rng(id)),snapshot=g.serialize(),restored=C.Game.restore(snapshot);
    assert.equal(snapshot.rulesVersion,2);assert.deepEqual(restored.config,g.config);assert.deepEqual(restored.serialize(),snapshot);
    snapshot.rulesVersion=999;assert.equal(C.Game.restore(snapshot),null);
  }
});
