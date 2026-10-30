'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../engine.js'),Levels=require('../level-rules.js');
const {rng,replay}=require('../scripts/check-level-balance.cjs');
const verifiedPaths=require('./fixtures/challenge-paths.json');

test('每十关有固定难度节奏，保持原三目标类型与颜色数量',()=>{
  for(let id=1;id<=50;id++) {
    const config=C.levelConfig(id),phase=(id-1)%10;
    assert.equal(config.difficulty,Levels.rhythm[phase]);assert.equal(config.rhythm,phase+1);
    assert.equal(config.colors,id<=10?5:6);
    assert.equal(config.type,id===30?'ice':id%5===0?'collect':id>=8&&id%3===0?'ice':'color');
    assert.equal(typeof config.strategy,'string');assert.ok(config.strategy.trim());
    assert.equal(!!config.openingTemplate,id%5===0);
  }
  assert.ok(C.levelConfig(6).moves>C.levelConfig(4).moves);
  assert.ok(C.levelConfig(6).target<C.levelConfig(4).target);
  for(const chapter of [0,1,3,4]) {
    const small=C.levelConfig(chapter*10+5),large=C.levelConfig(chapter*10+10);
    assert.equal(large.target,small.target+1);assert.ok(large.moves<small.moves);
  }
});

test('冰布局覆盖中心、四角、边缘和横竖冰带，格数与目标相符',()=>{
  const shapes=new Set();
  for(let id=1;id<=50;id++) {
    const config=C.levelConfig(id);if(config.type!=='ice')continue;
    shapes.add(config.iceLayout);assert.equal(config.ice.length,config.target);
    assert.equal(new Set(config.ice).size,config.target);
    assert.ok(config.ice.every(i=>Number.isInteger(i)&&i>=0&&i<64));
  }
  assert.deepEqual([...shapes].sort(),['center','corners','edges','horizontal','vertical']);
  assert.ok(C.levelConfig(30).ice.every(i=>[0,7].includes(i%8)||i<8||i>=56));
  assert.ok(C.levelConfig(9).ice.some(i=>i<8));assert.ok(C.levelConfig(9).ice.some(i=>i>=56));
});

test('十个挑战模板无开局三连，真实合法交换均能制造竖糖',()=>{
  for(let id=5;id<=50;id+=5)for(let seed=1;seed<=12;seed++) {
    const game=new C.Game(id,rng(seed),{randomDrops:false});
    assert.equal(C.findMatches(game.board).length,0);assert.ok(game.hint());
    const col=game.config.type==='collect'?game.config.collectStart%8:1,neighbor=col===7?col-1:col+1;
    assert.ok(game.canSwap(40+col,40+neighbor),`level ${id}: setup must not be ice-locked`);
    const outcome=game.swap(40+neighbor,40+col);
    assert.equal(outcome.valid,true);
    assert.ok(outcome.frames.some(frame=>frame.created.some(effect=>effect.type==='col')),`level ${id}: visible four-match setup`);
  }
});

test('模板保留结构并有颜色变化，小挑战双通道、章末三通道',()=>{
  for(let id=5;id<=50;id+=5) {
    const config=C.levelConfig(id),one=Levels.openingColors(config,rng(1)),two=Levels.openingColors(config,rng(999));
    assert.notDeepEqual(one,two);assert.equal(one.length,64);
    // Color shuffling cannot alter which cells match each other.
    for(let a=0;a<64;a++)for(let b=0;b<64;b++)assert.equal(one[a]===one[b],two[a]===two[b]);
    if(config.type==='collect') {
      assert.equal(config.collectColumns.length,id%10===0?3:2);
      assert.ok(config.collectColumns.includes(config.collectStart%8));
      assert.equal(new Set(config.collectColumns).size,config.collectColumns.length);
      const game=new C.Game(id,rng(123),{randomDrops:false});game.turns=config.spawnEvery;
      game.fill([]);
      assert.ok(game.board.slice(0,8).some((tile,at)=>tile.special==='star'&&config.collectColumns.includes(at)));
    }
  }
});

test('十个挑战关保留可独立回放的合法无库存通关路径',()=>{
  assert.deepEqual(verifiedPaths.witnesses.map(w=>w.id),[5,10,15,20,25,30,35,40,45,50]);
  for(const witness of verifiedPaths.witnesses) {
    assert.deepEqual(witness.used,{hammer:0,shuffle:0,moves:0});
    assert.ok(witness.actions.length<=C.levelConfig(witness.id).moves);
    assert.equal(replay(witness),true);
  }
});
