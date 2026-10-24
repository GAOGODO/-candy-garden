const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../engine.js');
function rng(seed = 12345) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function bare(id = 1) { const g = new C.Game(id, rng(12)); g.board = Array.from({ length: 64 }, (_, i) => g.tile((i % 8 + Math.floor(i / 8) * 2) % g.config.colors)); return g; }
function colors(g, changes) { for (const [at, value] of Object.entries(changes)) g.board[Number(at)] = g.tile(value); }

test('50 关开局均为 8×8、无三连、有可行操作', () => {
  for (let id = 1; id <= 50; id++) for (let seed = 1; seed <= 5; seed++) {
    const g = new C.Game(id, rng(id * 10 + seed));
    assert.equal(g.board.length, 64); assert.equal(C.findMatches(g.board).length, 0); assert.ok(g.hint());
    assert.ok(g.config.moves >= 18); assert.ok(g.config.target > 0);
  }
});
test('PRD 显式示例 1 / 15 / 30 关优先于通用生成规则', () => {
  const a=C.levelConfig(1),b=C.levelConfig(15),c=C.levelConfig(30);
  assert.deepEqual([a.type,a.colors,a.moves,a.target,a.color,a.reward],['color',5,25,30,0,50]);
  assert.deepEqual([b.type,b.colors,b.moves,b.target,b.reward,b.item],['collect',6,22,6,80,'hammer']);
  assert.equal(b.difficulty,'普通');
  assert.deepEqual([c.type,c.colors,c.moves,c.target,c.reward,c.item],['ice',6,20,12,120,'shuffle']);
});
test('后期收集关生成最后一颗星糖后仍保留落底步数', () => {
  for(let id=1;id<=50;id++) {
    const c=C.levelConfig(id); if(c.type!=='collect')continue;
    assert.ok(c.moves-(c.target-1)*c.spawnEvery>=7,`第 ${id} 关末颗星糖至少保留 7 步落底`);
  }
});
test('五章同类型代表关目标逐级增加，步数收紧且覆盖三类关卡', () => {
  const previous={};
  for(let index=0;index<5;index++) {
    const chapter=C.chapterInfo(index);
    assert.equal(chapter.name,C.chapters[index]);assert.ok(chapter.description.length>10);
    assert.deepEqual(chapter.representativeTypes,['color','ice','collect']);
    for(const [n,id] of chapter.representatives.entries()) {
      const level=C.levelConfig(id), type=chapter.representativeTypes[n];
      assert.equal(level.chapterIndex,index);assert.equal(level.type,type);
      if(previous[type]) {assert.ok(level.target>previous[type].target);assert.ok(level.moves<=previous[type].moves);assert.ok(level.colors>=previous[type].colors);}
      previous[type]=level;
    }
  }
  const info=C.chapterInfo(0);info.moves.color=999;info.representatives[0]=50;
  assert.equal(C.levelConfig(1).moves,25);assert.equal(C.chapterInfo(0).representatives[0],1);
  assert.throws(()=>C.chapterInfo(5));assert.throws(()=>C.chapterInfo(-1));
});
test('无效交换回弹，棋盘、步数和得分不变', () => {
  const g = bare(), before = C.cloneBoard(g.board), m = g.moves;
  const result = g.swap(0, 1);
  assert.equal(result.valid, false); assert.deepEqual(g.board, before); assert.equal(g.moves, m); assert.equal(g.score, 0);
  assert.equal(g.swap(7, 8).valid, false); assert.equal(g.swap(0, 63).valid, false);
});
test('有效交换仅扣一步，自动结算后无残余三连', () => {
  const g = new C.Game(1, rng()), m = g.moves; const result = g.swap(...g.hint());
  assert.equal(result.valid, true); assert.equal(g.moves, m - 1); assert.ok(g.score > 0);
  assert.equal(C.findMatches(g.board).length, 0); assert.equal(g.board.filter(Boolean).length, 64); assert.ok(result.frames.some(f => f.kind === 'clear'));
});
test('横向与纵向 4 连分别生成对应条纹', () => {
  for (const [cells, expected] of [[[0,1,2,3], 'row'], [[0,8,16,24], 'col']]) {
    const g = bare(); cells.forEach(i => { g.board[i] = g.tile(expected === 'row' ? 3 : 4); });
    const frames = []; assert.equal(g.resolve(frames, [cells.at(-1)]), true);
    const firstFall = frames.find(f => f.kind === 'fall'); assert.ok(firstFall.board.some(t => t.special === expected));
  }
});
test('直线 5 连生成彩虹；L / T 形生成炸弹', () => {
  for (const [cells, expected] of [[[0,1,2,3,4], 'rainbow'], [[0,1,2,8,16], 'bomb'], [[0,1,2,9,17], 'bomb']]) {
    const g = bare(); cells.forEach(i => { g.board[i] = g.tile(4); });
    const frames = []; g.resolve(frames, [cells[1]]);
    assert.ok(frames.find(f => f.kind === 'fall').board.some(t => t.special === expected));
  }
});
test('条纹被消除时清空所在整行，炸弹连锁触发', () => {
  const g = bare(); g.board[27].special = 'row'; g.board[29].special = 'bomb';
  const frames = []; g.combo = 1; g.clear(new Set([27]), new Map(), frames);
  const removed = frames[0].removed;
  for (let i = 24; i < 32; i++) assert.ok(removed.includes(i));
  for (const i of [20,21,22,36,37,38]) assert.ok(removed.includes(i));
});
test('条纹+条纹、条纹+炸弹、双炸弹范围', () => {
  for (const [a, b, count] of [['row','col',15], ['row','bomb',39], ['bomb','bomb',25]]) {
    const g = bare(); g.board[27].special = a; g.board[28].special = b;
    assert.equal(g.comboArea(27, 28).size, count);
  }
});
test('彩虹+基础糖果消除指定颜色，双彩虹清除全部普通元素', () => {
  const g = bare(); g.board[27] = g.tile(-2,'rainbow'); g.board[28] = g.tile(3);
  const expected = g.board.flatMap((t, i) => t.color === 3 ? [i] : []);
  const area = g.comboArea(27,28); expected.forEach(i => assert.ok(area.has(i)));
  const h = bare(); h.board[27] = h.tile(-2,'rainbow'); h.board[28] = h.tile(-2,'rainbow'); h.board[0] = h.tile(-1,'star');
  assert.equal(h.comboArea(27,28).size,63);
});
test('冰块禁止交换，同格与相邻消除均解冻', () => {
  const g = bare(9); g.ice = new Set([27,28,35]);
  assert.equal(g.canSwap(27,26),false); g.combo = 1; g.clear(new Set([27]),new Map(),[]);
  assert.equal(g.ice.size,0); assert.equal(g.progress,3);
});
test('收集物不能直接消除，落到底部才记进度', () => {
  const g = bare(15); g.board[48] = g.tile(-1,'star'); const frames = [];
  g.clear(new Set([48]),new Map(),frames); assert.equal(g.board[48].special,'star'); assert.equal(g.progress,0);
  g.clear(new Set([56]),new Map(),frames); g.fill(frames);
  assert.equal(g.progress,1); assert.ok(!g.board.some(t => t.special === 'star'));
});
test('每章星糖按配置节奏补充，同一回合连锁不重复补', () => {
  for(const id of [5,15,25,35,45]) {
    const g=new C.Game(id,rng()), interval=g.config.spawnEvery;
    assert.equal(g.spawned,1);g.turns=interval-1;g.fill([]);assert.equal(g.spawned,1);
    g.turns=interval;const frames=[];g.fill(frames);assert.equal(g.spawned,2);g.fill([]);assert.equal(g.spawned,2);
    assert.equal(frames[0].created.filter(effect=>effect.type==='star').length,1);
  }
});
test('星糖与彩虹不触发特殊交换，不可直接收取', () => {
  const g = bare(15); g.board[0] = g.tile(-2,'rainbow'); g.board[1] = g.tile(-1,'star');
  assert.equal(g.isCombo(0,1),false);assert.equal(g.swap(0,1).valid,false);assert.equal(g.moves,22);assert.equal(g.progress,0);
});
test('洗牌保留糖果、特殊糖果与收集物，不扣步数，且无三连有解', () => {
  const g = new C.Game(15,rng(142)); g.board[13].special='row'; const ids=g.board.map(t=>t.id).sort((a,b)=>a-b), m=g.moves;
  g.shuffle(); assert.deepEqual(g.board.map(t=>t.id).sort((a,b)=>a-b),ids); assert.equal(g.moves,m);
  assert.equal(C.findMatches(g.board).length,0); assert.ok(g.hint());
});
test('道具不再有每局次数上限；锤子不扣步且不能直接敲小熊糖', () => {
  const g=bare(), m=g.moves;g.config.target=999999;
  for(let n=0;n<4;n++) assert.ok(g.use('moves'));assert.equal(g.moves,m+20);
  const h=bare();h.config.target=999999;
  for(let n=0;n<5;n++) assert.ok(h.use('hammer',24));assert.equal(h.used.hammer,5);assert.equal(h.moves,25);
  const mix=bare();mix.config.target=999999;
  for(let n=0;n<4;n++) assert.ok(mix.use('shuffle'));assert.equal(mix.used.shuffle,4);assert.equal(mix.moves,25);
  const person=bare(15);person.board[0]=person.tile(-1,'star');assert.equal(person.use('hammer',0),null);assert.equal(person.used.hammer,0);
  assert.equal(person.use('unknown'),null);
});
test('0 步达标优先判胜；未达标判负', () => {
  const g=bare(); g.moves=0; g.progress=g.config.target; g.finish([]); assert.equal(g.state,'won');
  const h=bare(); h.moves=0; h.finish([]); assert.equal(h.state,'lost');
});
test('测试阶段无限体力：零体力可入场，重复入场与恢复均不改旧体力', () => {
  const now=1900000000000,p=C.newProfile(now);p.energy=0;p.energyAt=now-10000000;
  assert.equal(C.TEST_UNLIMITED_ENERGY,true);
  for(let i=0;i<12;i++) assert.equal(C.enterLevel(p,1,now+i*1000),true);
  assert.equal(p.energy,0);assert.equal(p.energyAt,now-10000000);
  C.refreshEnergy(p,now+C.ENERGY_INTERVAL*10);assert.equal(p.energy,0);
  const won=bare();won.state='won';won.bonusComplete=true;C.settle(p,won);assert.equal(p.energy,0);
  const lost=bare();lost.state='lost';C.settle(p,lost);assert.equal(p.energy,0);
  assert.equal(C.enterLevel(p,50,now,false),false); // Normal progression still applies when test access is disabled.
  assert.equal(p.unlocked,2);assert.equal(C.buy(p,'moves'),false);
});

test('锁定关卡不能扣体力；存档容错与中断对局重置连胜', () => {
  const p=C.newProfile(); assert.equal(C.enterLevel(p,2,Date.now(),false),false); assert.equal(p.energy,5);
  assert.deepEqual(C.normalizeProfile(null).inventory,{hammer:2,shuffle:1,moves:0});
  const s=C.normalizeProfile({version:1,coins:-3,energy:999,unlocked:500,streak:6,active:{id:1},stars:{1:9},inventory:{hammer:-8}});
  assert.equal(s.coins,0);assert.equal(s.energy,5);assert.equal(s.unlocked,50);assert.equal(s.stars[1],3);assert.equal(s.inventory.hammer,0);assert.equal(s.streak,0);
});
test('7 日签到同日不可重复，连续循环，断签重置', () => {
  const p=C.newProfile(), date=new Date(2026,9,1,12).getTime();
  for(let i=0;i<8;i++) { const reward=C.claimDaily(p,date+i*C.DAY); assert.equal(reward,[20,30,40,50,60,80,100,20][i]); assert.equal(C.claimDaily(p,date+i*C.DAY),0); }
  assert.equal(C.claimDaily(p,date+10*C.DAY),20); assert.equal(p.dailyStreak,1);
});
test('奖励幂等、首通与重玩、最高星级和解锁', () => {
  const p=C.newProfile(),g=bare();g.state='won';g.bonusComplete=true;g.moves=14;g.score=24000;
  assert.equal(C.settle(p,g).coins,50);assert.equal(C.settle(p,g),null);assert.equal(p.coins,50);assert.equal(p.stars[1],3);assert.equal(p.unlocked,2);
  const h=bare();h.state='won';h.bonusComplete=true;h.moves=1;assert.equal(C.settle(p,h).coins,15);assert.equal(p.stars[1],3);
  const f=bare();f.state='lost';assert.equal(C.settle(p,f).coins,0);assert.equal(p.streak,0);
});
test('连胜奖励阶梯，首通物品仅发一次，金币买道具', () => {
  const p=C.newProfile();let last;
  for(let i=0;i<9;i++){const g=bare(15);g.state='won';g.bonusComplete=true;last=C.settle(p,g);if(i===2)assert.equal(last.streakBonus,30);if(i===5)assert.equal(last.streakBonus,60);}
  assert.equal(last.streakBonus,90);assert.equal(p.inventory.hammer,3);
  const before=p.coins;assert.equal(C.buy(p,'hammer'),true);assert.equal(p.coins,before-100);assert.equal(p.inventory.hammer,4);
  p.coins=0;assert.equal(C.buy(p,'moves'),false);assert.equal(C.buy(p,'__proto__'),false);
});
test('大量真实操作后棋盘、胜负与可行交换保持一致', () => {
  let played=0;
  for(let id=1;id<=50;id++) {
    const g=new C.Game(id,rng(id*100));
    while(g.state==='playing') {
      const move=g.hint(); assert.ok(move,`level ${id}`); const before=g.moves;
      assert.equal(g.swap(...move).valid,true); assert.equal(g.moves,before-1);played++;
      assert.equal(g.board.length,64);assert.ok(g.board.every(t=>t&&Number.isInteger(t.id)));
      assert.equal(C.findMatches(g.board).length,0);
    }
    assert.ok(['won','lost'].includes(g.state));
  }
  assert.ok(played>500);
});

test('收集物不覆盖条纹、炸弹和彩虹，顶行无普通糖时延后补充', () => {
  const g = new C.Game(15, rng(81)); g.turns = g.config.spawnEvery;
  const types = ['row', 'col', 'bomb', 'rainbow'];
  for (let i = 0; i < 8; i++) g.board[i] = g.tile(i % 6, types[i % 4]);
  const ids = g.board.slice(0, 8).map(t => t.id), spawned = g.spawned;
  g.fill([]);
  assert.deepEqual(g.board.slice(0, 8).map(t => t.id), ids);
  assert.equal(g.spawned, spawned);
  g.turns++; g.board[3] = g.tile(2);
  g.fill([]);
  assert.equal(g.board[3].special, 'star');
  assert.equal(g.spawned, spawned + 1);
  for (const i of [0, 1, 2, 4, 5, 6, 7]) assert.equal(g.board[i].id, ids[i]);
  g.fill([]); assert.equal(g.spawned, spawned + 1);
  g.fill([]); assert.equal(g.spawned, spawned + 1);
});

test('帧元数据区分普通消除、条纹、炸弹、彩虹与新生成的特殊糖果', () => {
  const g=bare();g.board[27].special='row';g.board[29].special='bomb';
  const frames=[];g.combo=1;g.clear(new Set([27]),new Map(),frames);
  const effects=frames[0].effects;
  assert.ok(effects.some(effect=>effect.type==='match'));
  const row=effects.find(effect=>effect.type==='row'), bomb=effects.find(effect=>effect.type==='bomb');
  assert.equal(row.at,27);assert.equal(row.cells.length,8);assert.equal(bomb.at,29);assert.equal(bomb.cells.length,9);
  for(const effect of effects) assert.ok(effect.cells.every(at=>frames[0].removed.includes(at)));
  const rainbow=bare();rainbow.board[27]=rainbow.tile(-2,'rainbow');
  const rainbowFrames=[];rainbow.clear(new Set([27]),new Map(),rainbowFrames);
  const rainbowEffect=rainbowFrames[0].effects.find(effect=>effect.type==='rainbow');
  assert.ok(Number.isInteger(rainbowEffect.color));assert.ok(rainbowEffect.cells.includes(27));
  assert.ok(rainbowEffect.cells.filter(at=>at!==27).every(at=>rainbowFrames[0].board[at].color===rainbowEffect.color));
  const creation=bare();[0,1,2,3].forEach(at=>{creation.board[at]=creation.tile(3);});
  const creationFrames=[];creation.resolve(creationFrames,[3]);
  assert.deepEqual(creationFrames[0].created,[{type:'row',at:3}]);
  assert.ok(creationFrames.every(frame=>Array.isArray(frame.effects)&&Array.isArray(frame.created)));
});

test('特殊组合元数据保留双方来源及组合范围，不重复触发已消费的来源', () => {
  for(const [x,y,pattern] of [['row','col','cross'],['row','bomb','triple-cross'],['bomb','bomb','blast'],['rainbow','normal','rainbow-color'],['rainbow','rainbow','rainbow-all']]) {
    const g=bare();g.board[27]=g.tile(x==='rainbow'?-2:3,x==='normal'?null:x);g.board[28]=g.tile(y==='rainbow'?-2:4,y==='normal'?null:y);
    const result=g.swap(27,28);assert.equal(result.valid,true);
    const first=result.frames.find(frame=>frame.kind==='clear'), effect=first.effects.find(effect=>effect.type==='combo');
    assert.equal(effect.pattern,pattern);assert.deepEqual(effect.sourceTypes,[y,x]);
    assert.deepEqual(effect.sources.map(({type,at})=>({type,at})),[{type:y,at:27},{type:x,at:28}]);
    assert.deepEqual([...effect.cells].sort((a,b)=>a-b),[...first.removed].sort((a,b)=>a-b));
    assert.equal(first.effects.filter(other=>['row','col','bomb','rainbow'].includes(other.type)&&[27,28].includes(other.at)).length,0);
  }
});

test('首次说明记录兼容旧存档并过滤未知或重复糖果类型', () => {
  assert.deepEqual(C.newProfile().seenSpecials,[]);
  assert.deepEqual(C.normalizeProfile({version:1}).seenSpecials,[]);
  assert.deepEqual(C.normalizeProfile({version:1,seenSpecials:['row','bomb','row','star','ice','unknown',null]}).seenSpecials,['row','bomb','star','ice']);
});

test('测试开放仅改变进入权限，关闭后恢复正式关卡边界且不改存档', () => {
  const p=C.newProfile(1900000000000), before=structuredClone(p);
  assert.equal(C.TEST_ALL_LEVELS_UNLOCKED,true);
  for(let id=1;id<=50;id++) assert.equal(C.canEnterLevel(p,id),true);
  for(const id of [0,51,1.5,'2',NaN]) assert.equal(C.canEnterLevel(p,id),false);
  assert.deepEqual(p,before);
  assert.equal(C.canEnterLevel(p,1,false),true);assert.equal(C.canEnterLevel(p,2,false),false);
  assert.equal(C.enterLevel(p,41,1900000001000),true);
  assert.equal(p.unlocked,1);assert.equal(p.lastLevel,41);assert.equal(C.resumeLevel(p),41);
  assert.equal(C.resumeLevel(p,false),1);
  const selected=structuredClone(p);
  assert.equal(C.enterLevel(p,42,1900000002000,false),false);assert.deepEqual(p,selected);
});

test('跳关正式结算保留真实奖励、星级和道具库存，不跳升正式解锁进度', () => {
  const p=C.newProfile(), initialInventory={...p.inventory};
  assert.equal(C.enterLevel(p,45),true);
  const g=bare(45);g.state='won';g.bonusComplete=true;g.comboCoins=10;
  const reward=C.settle(p,g);
  assert.equal(reward.first,true);assert.equal(reward.coins,g.config.reward+10);
  assert.equal(p.coins,reward.coins);assert.equal(p.stars[45],g.stars);
  assert.equal(p.unlocked,1);assert.equal(p.lastLevel,46);
  assert.equal(p.inventory.hammer,initialInventory.hammer+1);
  assert.equal(p.inventory.shuffle,initialInventory.shuffle);assert.equal(p.inventory.moves,initialInventory.moves);
  assert.equal(C.buy(p,'hammer'),true);assert.equal(p.coins,reward.coins-C.prices.hammer);
  assert.equal(p.inventory.hammer,initialInventory.hammer+2);
  const restored=C.normalizeProfile(p);
  assert.equal(restored.coins,p.coins);assert.deepEqual(restored.inventory,p.inventory);assert.equal(restored.stars[45],g.stars);
  assert.equal(restored.unlocked,1);assert.equal(C.canEnterLevel(restored,45,false),false);assert.equal(C.resumeLevel(restored,false),1);
  const replay=bare(45);replay.state='won';replay.bonusComplete=true;const again=C.settle(restored,replay);
  assert.equal(again.first,false);assert.equal(again.item,null);assert.equal(again.base,Math.floor(g.config.reward*.3));
});

test('正式解锁只沿已获星级连续推进，并兼容旧有解锁边界', () => {
  const p=C.newProfile();p.stars={2:2,4:3,41:1};
  const first=bare(1);first.state='won';first.bonusComplete=true;C.settle(p,first);assert.equal(p.unlocked,3);
  const third=bare(3);third.state='won';third.bonusComplete=true;C.settle(p,third);assert.equal(p.unlocked,5);
  const legacy=C.normalizeProfile({version:1,unlocked:17,stars:{2:2,41:3}});
  assert.equal(legacy.unlocked,17);
  const skipped=bare(41);skipped.state='won';skipped.bonusComplete=true;C.settle(legacy,skipped);assert.equal(legacy.unlocked,17);
  const frontier=bare(17);frontier.state='won';frontier.bonusComplete=true;C.settle(legacy,frontier);assert.equal(legacy.unlocked,18);
});

test('首页继续记住选关、失败与退出，通关后指向下一关且第 50 关不越界', () => {
  const p=C.newProfile();assert.equal(C.resumeLevel(p),1);
  C.enterLevel(p,24);assert.equal(C.resumeLevel(p),24);
  const lost=bare(24);lost.state='lost';C.settle(p,lost);assert.equal(C.resumeLevel(p),24);
  C.enterLevel(p,25);p.active=null;p.streak=0;assert.equal(C.resumeLevel(p),25);
  assert.equal(C.resumeLevel(C.normalizeProfile(p)),25);
  const won=bare(25);won.state='won';won.bonusComplete=true;C.settle(p,won);assert.equal(C.resumeLevel(p),26);
  const last=bare(50);last.state='won';last.bonusComplete=true;C.settle(p,last);assert.equal(C.resumeLevel(p),50);
  p.unlocked=28;assert.equal(C.resumeLevel(p,false),28);
  C.enterLevel(p,12);assert.equal(C.resumeLevel(p,false),12);
});

test('继续关卡字段兼容旧档，过滤无效数据且不降低历史解锁进度', () => {
  assert.equal(C.normalizeProfile({version:1,unlocked:23}).lastLevel,23);
  assert.equal(C.normalizeProfile({version:1,unlocked:50,stars:{1:3}}).unlocked,50);
  assert.equal(C.normalizeProfile({version:1,unlocked:23,lastLevel:Infinity}).lastLevel,23);
  assert.equal(C.normalizeProfile({version:1,unlocked:23,lastLevel:-2}).lastLevel,1);
  assert.equal(C.normalizeProfile({version:1,unlocked:23,lastLevel:999}).lastLevel,50);
  assert.equal(C.normalizeProfile({version:1,unlocked:23,lastLevel:14.9}).lastLevel,14);
});


test('50关按目标类型使用二三星门槛，零分零星且步数不影响星数',()=>{
 const thresholds={color:[15000,24000],ice:[5000,9000],collect:[20000,33000]};
 for(let id=1;id<=50;id++){
  const g=bare(id),[two,three]=thresholds[g.config.type];assert.deepEqual(g.config.starScores,[two,three]);assert.equal(g.stars,0);
  for(const [score,stars]of [[1,1],[two-1,1],[two,2],[three-1,2],[three,3]]){g.score=score;assert.equal(g.stars,stars);g.moves=0;assert.equal(g.stars,stars);}
 }
});
test('胜利剩余步数一次性同步发射，完整连锁后按最终分数结算', () => {
  const g=bare(),p=C.newProfile();g.progress=g.config.target;g.moves=3;g.finish([]);
  assert.equal(C.settle(p,g),null);assert.equal(p.coins,0);assert.equal(g.settled,undefined);
  const oldScore=g.score,frames=g.nextBonus(),shot=frames[0];
  assert.equal(shot.kind,'bonus-shot');assert.equal(shot.moves,0);assert.equal(shot.count,3);assert.equal(shot.targets.length,3);assert.equal(new Set(shot.targets).size,3);
  assert.equal(shot.simultaneous,true);assert.equal(frames[1].simultaneous,true);assert.equal(frames.filter(f=>f.kind==='bonus-shot').length,1);
  assert.equal(frames[1].kind,'clear');assert.ok(frames.some(f=>f.kind==='fall'));assert.equal(g.board.filter(Boolean).length,64);assert.equal(C.findMatches(g.board).length,0);
  assert.equal(g.bonusUsed,3);assert.equal(g.moves,0);assert.ok(g.score>=oldScore+180);
  const result=C.settle(p,g);assert.equal(result.stars,Math.max(1,C.scoreStars(g.score,g.config)));
  assert.equal(p.stars[1],result.stars);assert.equal(C.settle(p,g),null);assert.deepEqual(g.nextBonus(),[]);
});
test('流星激发特殊糖果，小熊糖只通过落底收集', () => {
  const g=bare(5);g.board[0]=g.tile(-1,'star');g.board[1]=g.tile(2,'row');g.random=()=>0;
  // Refill uses a seeded source after the random target has been selected.
  const seeded=rng(888);let first=true;g.random=()=>{if(first){first=false;return 0;}return seeded();};
  g.progress=g.config.target;g.moves=1;g.finish([]);const frames=g.nextBonus();
  assert.equal(frames[0].target,1);assert.equal(frames[0].board[0].special,'star');
  assert.ok(frames.find(f=>f.kind==='clear').effects.some(e=>e.type==='row'));
  assert.ok(frames.filter(f=>f.kind==='clear').every(f=>!f.removed.some(i=>f.board[i]?.special==='star')));
  assert.ok(g.score>=7*60);assert.equal(g.bonusComplete,true);
});
test('零步完成目标仍保底一星，失败不记星，旧最高星不下降', () => {
  const p=C.newProfile(),g=bare();g.moves=0;g.progress=g.config.target;g.finish([]);
  assert.equal(g.bonusComplete,true);assert.equal(C.settle(p,g).stars,1);
  p.stars[1]=3;const lost=bare();lost.state='lost';lost.score=99999;assert.equal(C.settle(p,lost).stars,0);assert.equal(p.stars[1],3);
});

test('同步流星选择同一盘糖果并避开小熊糖，超过格数时仅重复落点不重复计分',()=>{
 const g=bare(5);g.board[0]=g.tile(-1,'star');g.moves=70;g.progress=g.config.target;g.finish([]);
 const frames=g.nextBonus(),shot=frames[0],impact=frames[1];assert.equal(shot.targets.length,70);assert.equal(shot.count,70);assert.equal(shot.targets.includes(0),false);
 assert.equal(new Set(shot.targets.slice(0,63)).size,63);assert.equal(new Set(impact.removed).size,impact.removed.length);assert.equal(impact.score,impact.removed.length*60);
 assert.equal(g.bonusUsed,70);assert.deepEqual(g.nextBonus(),[]);
});


test('随机库存道具：50关开局一颗标记，三种道具均可出现且不覆盖冰块或小熊糖', () => {
 const types=new Set();
 for(let id=1;id<=50;id++)for(let seed=1;seed<=20;seed++){
  const g=new C.Game(id,rng(id*101+seed)),gifts=g.board.flatMap((tile,at)=>tile.drop?[{tile,at}]:[]);
  assert.equal(gifts.length,1);const {tile,at}=gifts[0];types.add(tile.drop);
  assert.equal(tile.special,null);assert.equal(g.ice.has(at),false);assert.equal(C.findMatches(g.board).length,0);assert.ok(g.hint());
  assert.equal(g.score,0);assert.equal(g.moves,g.config.moves);assert.deepEqual(g.collectedItems,{hammer:0,shuffle:0,moves:0});
 }
 assert.deepEqual([...types].sort(),['hammer','moves','shuffle']);
});
test('补充道具按2%概率生成，消除所在格后领取，保留普通糖果分数与效果',()=>{
 for(const [roll,item]of [[.1,'hammer'],[.5,'shuffle'],[.9,'moves']]){
  const g=bare();g.board[0]=null;const values=[0,.01,roll];g.random=()=>values.shift()??.5;const frames=[];g.fill(frames);
  assert.equal(g.board[0].drop,item);assert.equal(g.board[0].special,null);assert.deepEqual(frames[0].created,[{type:'pickup',item,at:0,random:true}]);
  assert.equal(g.collectedItems[item],0);const id=g.board[0].id,hits=[];g.clear(new Set([0]),new Map(),hits);
  assert.equal(g.collectedItems[item],1);assert.deepEqual(hits[0].pickups,[{item,at:0,id}]);assert.equal(hits[0].pickupTotals[item],1);
  assert.ok(hits[0].effects.every(e=>e.type==='match'));assert.equal(g.score,0);assert.equal(g.moves,g.config.moves);
  g.clear(new Set([0]),new Map(),[]);assert.equal(g.collectedItems[item],1);
 }
 const g=bare();g.board[0]=null;const values=[0,.02];g.random=()=>values.shift()??.5;g.fill([]);assert.equal(g.board[0].drop,undefined);
});
test('道具补充上限三颗，保留已有特殊糖果，胜利奖励不再生成',()=>{
 const g=bare();g.board[62].drop='hammer';g.board[63].drop='shuffle';g.board[61].special='bomb';
 const originals=[g.board[61].id,g.board[62].id,g.board[63].id];for(let i=0;i<8;i++)g.board[i]=null;g.random=()=>0;const frames=[];g.fill(frames);
 assert.equal(g.board.filter(t=>t.drop).length,3);assert.equal(frames[0].created.filter(t=>t.random).length,1);assert.ok(originals.every(id=>g.board.some(t=>t.id===id)));
 for(let i=8;i<16;i++)g.board[i]=null;const more=[];g.fill(more);assert.equal(more[0].created.filter(t=>t.random).length,0);
 const won=bare();won.state='won';won.random=()=>0;won.board[0]=null;const reward=[];won.fill(reward);assert.equal(reward[0].created.filter(t=>t.random).length,0);
 const classic=new C.Game(1,rng(1),{randomDrops:false});assert.equal(classic.board.some(t=>t.drop||t.special),false);
});
test('道具随糖果移动和洗牌，洗牌不领取，特殊糖果消除可领取',()=>{
 const g=bare();g.randomDrops=false;g.board[0].drop='moves';const id=g.board[0].id;g.shuffle([]);
 assert.equal(g.board.find(t=>t.id===id).drop,'moves');assert.deepEqual(g.collectedItems,{hammer:0,shuffle:0,moves:0});
 const at=g.board.findIndex(t=>t.id===id),line=Math.floor(at/8)*8;g.board[line].special='row';const frames=[];g.clear(new Set([line]),new Map(),frames);
 assert.equal(g.collectedItems.moves,1);assert.ok(frames[0].pickups.some(t=>t.id===id));
});
test('同格生成连线糖果也领取旧标记，小熊糖不可消除领取',()=>{
 const g=bare();g.board[0].drop='hammer';const replacement=g.tile(1,'row'),frames=[];
 g.clear(new Set([0,1,2,3]),new Map([[0,replacement]]),frames);assert.equal(g.collectedItems.hammer,1);assert.equal(g.board[0],replacement);assert.equal(g.board[0].drop,undefined);
 g.board[8]=g.tile(-1,'star');g.board[8].drop='shuffle';g.clear(new Set([8]),new Map(),[]);assert.equal(g.collectedItems.shuffle,0);assert.equal(g.board[8].special,'star');
});
test('领取流水累计幂等，分局独立且兼容旧存档',()=>{
 const p=C.newProfile(),before={...p.inventory};delete p.pickupReceipts;
 assert.deepEqual(C.awardPickups(p,'run-test',{hammer:1,shuffle:2,moves:1}),{hammer:1,shuffle:2,moves:1});
 assert.deepEqual(C.awardPickups(p,'run-test',{hammer:1,shuffle:2,moves:1}),{hammer:0,shuffle:0,moves:0});
 assert.deepEqual(C.awardPickups(p,'run-test',{hammer:0,shuffle:3,moves:1}),{hammer:0,shuffle:1,moves:0});
 C.awardPickups(p,'run-other',{hammer:1});assert.deepEqual(p.inventory,{hammer:before.hammer+2,shuffle:before.shuffle+3,moves:before.moves+1});
 const restored=C.normalizeProfile(p);assert.deepEqual(C.awardPickups(restored,'run-test',{hammer:1,shuffle:3,moves:1}),{hammer:0,shuffle:0,moves:0});
 const stock={...p.inventory};C.awardPickups(p,'invalid',{hammer:1});C.awardPickups(p,'run-invalid',{hammer:-1,shuffle:Infinity,moves:1.5});assert.deepEqual(p.inventory,stock);
 assert.equal(p.coins,0);assert.equal(p.active,null);for(let i=0;i<120;i++)C.awardPickups(p,'run-'+i,{hammer:0});assert.equal(Object.keys(p.pickupReceipts).length,100);
});

test('完成目标后的流星消除同样收取道具，奖励步数不直接加入本局',()=>{
 const g=bare();g.board[0].drop='moves';g.progress=g.config.target;g.moves=1;g.finish([]);
 const seeded=rng(888);let first=true;g.random=()=>{if(first){first=false;return 0;}return seeded();};
 const frames=g.nextBonus();assert.equal(frames[0].target,0);assert.equal(g.collectedItems.moves,1);assert.equal(g.moves,0);
 assert.ok(frames.some(f=>f.kind==='clear'&&f.pickups.some(p=>p.item==='moves')));assert.equal(g.bonusComplete,true);
});
