const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../engine.js');
const F = require('../feedback.js');

test('普通、方向条纹、炸弹、彩虹和组合具有不同的音色或节奏', () => {
  const kinds = ['match', 'row', 'col', 'bomb', 'rainbow', 'combo'];
  const signatures = kinds.map(kind => {
    const { notes, noise, duration } = F.describeSound(kind);
    assert.ok(notes.length && duration > 0);
    return JSON.stringify({ notes, noise, duration });
  });
  assert.equal(new Set(signatures).size, kinds.length);
});

test('真实引擎特殊交换保留彩虹、方向和爆炸身份', () => {
  for (const [a, b, expected] of [
    ['rainbow', null, ['rainbow']], ['rainbow', 'row', ['rainbow', 'row']],
    ['rainbow', 'rainbow', ['rainbow', 'combo']], ['row', 'col', ['row', 'col']],
    ['row', 'bomb', ['row', 'combo']], ['col', 'bomb', ['col', 'combo']], ['bomb', 'bomb', ['bomb', 'combo']]
  ]) {
    const g = new C.Game(11); g.config.target = 9999;
    g.board = Array.from({ length: 64 }, (_, i) => g.tile((i % 8 + Math.floor(i / 8) * 2) % 6));
    g.board[0] = g.tile(a === 'rainbow' ? -2 : 0, a);
    g.board[1] = g.tile(b === 'rainbow' ? -2 : 2, b);
    const result = g.swap(0, 1); assert.equal(result.valid, true);
    const frame = result.frames.find(f => f.kind === 'clear');
    const description = F.describeFrame(frame);
    for (const type of expected) {
      assert.ok(description.effects.some(e => e.type === type), `${a}+${b}: ${type} picture`);
      assert.ok(description.sounds.some(e => e.kind === type), `${a}+${b}: ${type} sound`);
    }
  }
});

test('彩虹连线只指向该效果的目标，不混入同帧其他消除', () => {
  const frame = { kind: 'clear', removed: [0, 1, 8, 9, 63], combo: 1,
    effects: [{ type: 'combo', at: 0, cells: [0, 1, 8], pattern: 'rainbow-color',
      sourceTypes: ['rainbow', 'normal'], sources: [{ type: 'rainbow', at: 0 }, { type: 'normal', at: 1 }] },
    { type: 'bomb', at: 63, cells: [9, 63] }] };
  const rainbow = F.normalizeEffects(frame).find(e => e.type === 'rainbow');
  assert.deepEqual(rainbow.targets, [0, 1, 8]);
  assert.equal(rainbow.targets.includes(63), false);
});


test('普通消除保持 190ms，连锁次数本身不增加特殊消除等待', () => {
  for (const combo of [1, 3, 8]) {
    const plan = F.timing({ kind: 'clear', combo, removed: [0, 1, 2], effects: [{ type: 'match', at: 0, cells: [0, 1, 2] }] });
    assert.deepEqual(plan, { special: false, preview: 0, travel: 0, clear: 190, total: 190 });
  }
  assert.equal(F.timing(null).special, false);
});

test('单次触发按类型与范围定时，重复来源不会重复计时', () => {
  const wave=(type,count=8)=>({kind:'clear',effects:[{type,at:0,cells:Array.from({length:count},(_,i)=>i)}]});
  assert.equal(F.timing(wave('row')).total,1200);
  assert.equal(F.timing(wave('bomb',9)).total,1500);
  assert.equal(F.timing(wave('rainbow',12)).total,1800);
  assert.equal(F.timing(wave('rainbow',40)).total,2300);
  const repeated=wave('row');repeated.effects.push({...repeated.effects[0]});
  assert.equal(F.timing(repeated).total,1200);
  const combo={kind:'clear',effects:[{type:'combo',pattern:'triple-cross',at:0,cells:Array.from({length:40},(_,i)=>i)}]};
  const plan=F.timing(combo);assert.equal(plan.total,2300);assert.equal(plan.preview+plan.travel+plan.clear,2300);
});

test('减少动态效果不强制等待一秒，保留短暂静态范围反馈', () => {
  const frame = { kind: 'clear', effects: [{ type: 'rainbow', at: 0, cells: [0, 1, 2] }] };
  assert.deepEqual(F.timing(frame, false), { special: true, preview: 0, travel: 0, clear: 190, total: 190 });
});

test('彩虹流星逐颗采用目标原始颜色，且不混入其他消除范围', () => {
  const board = Array.from({ length: 64 }, (_, color) => ({ color: color % 6 }));
  board[0] = { color: -2, special: 'rainbow' };
  const frame = { kind: 'clear', board, removed: [0, 1, 2, 3, 4, 5, 6, 63], effects: [
    { type: 'rainbow', at: 0, cells: [0, 1, 2, 3, 4, 5, 6] },
    { type: 'bomb', at: 63, cells: [63] }
  ] };
  const visuals = F.describeVisuals(frame), rainbow = visuals.meteors.filter(m => m.type === 'rainbow');
  assert.deepEqual(rainbow.map(m => m.target), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(rainbow.map(m => m.color), ['#eec556', '#75bfd8', '#9ac979', '#b492d0', '#eea45e', '#ee83a7']);
  assert.equal(new Set(rainbow.map(m => m.color)).size, 6);
  assert.equal(rainbow.some(m => m.target === 63), false);
  assert.equal(visuals.targets.find(t => t.at === 1).color, rainbow[0].color);
});

test('行列流星按实际行列定向，组合不会在同一条线上重复堆叠', () => {
  const frame = { kind: 'clear', board: Array.from({ length: 64 }, () => ({ color: 3 })), removed: [0, 1, 8], effects: [
    { type: 'row', at: 9, cells: [8, 9, 10, 11, 12, 13, 14, 15] },
    { type: 'row', at: 10, cells: [8, 9, 10, 11, 12, 13, 14, 15] },
    { type: 'col', at: 18, cells: [2, 10, 18, 26, 34, 42, 50, 58] }
  ] };
  const { meteors } = F.describeVisuals(frame);
  assert.equal(meteors.length, 2);
  assert.deepEqual(meteors.map(m => [m.type, m.axis, m.line, m.color]), [
    ['row', 'x', 1, '#9ac979'], ['col', 'y', 2, '#9ac979']
  ]);
});

test('炸弹流星只命中真实效果范围，兼容组合的原有身份', () => {
  const frame = { kind: 'clear', board: Array.from({ length: 64 }, () => ({ color: 1 })), removed: [0, 1, 8, 9, 63],
    effects: [{ type: 'combo', at: 0, cells: [0, 1, 8, 9], pattern: 'blast',
      sourceTypes: ['bomb', 'bomb'], sources: [{ type: 'bomb', at: 0 }, { type: 'bomb', at: 1 }] }] };
  const { meteors, targets } = F.describeVisuals(frame);
  assert.ok(meteors.every(m => m.type === 'bomb'));
  assert.deepEqual(meteors.map(m => m.target), [1, 8, 9]);
  assert.deepEqual(targets.map(t => t.at), [0, 1, 8, 9]);
  assert.ok(F.describeFrame(frame).sounds.some(s => s.kind === 'combo'));
});

test('真实引擎按命中来源记录条纹→炸弹→竖纹→炸弹的因果链',()=>{
 const g=new C.Game(11);g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%6));g.config.target=99999;
 for(const [at,type] of [[0,'row'],[3,'bomb'],[11,'col'],[35,'bomb']])g.board[at].special=type;
 g.ice=new Set([11,34]);g.combo=1;const frames=[];g.clear(new Set([0]),new Map(),frames);
 const frame=frames[0],powers=frame.effects.filter(e=>['row','col','bomb','rainbow'].includes(e.type));
 assert.deepEqual(powers.map(e=>[e.type,e.at]),[['row',0],['bomb',3],['col',11],['bomb',35]]);
 for(let i=1;i<powers.length;i++)assert.equal(powers[i].causedBy,powers[i-1].id);
 const steps=F.sequence(frame);assert.deepEqual(steps.map(s=>s.activatedAt),[0,3,11,35]);
 const removed=new Set();
 steps.forEach((step,index)=>{
  assert.equal(step.board[step.activatedAt].special,powers[index].type);
  for(const next of steps.slice(index+1)) {assert.ok(step.board[next.activatedAt]);assert.equal(step.removed.includes(next.activatedAt),false,'Downstream specials survive until their turn');}
  for(const at of removed)assert.equal(step.board[at],null,'Cleared candy never reappears');
  for(const at of step.removed){assert.equal(removed.has(at),false,'Every candy clears once');removed.add(at);}
  assert.ok(F.timing(step).total>=1200);
 });
 assert.deepEqual([...removed].sort((a,b)=>a-b),[...frame.removed].sort((a,b)=>a-b));assert.deepEqual(frame.iceBefore,[11,34]);
});
test('彩虹与横纹、竖纹、炸弹组合保留原图形，整批效果同步触发',()=>{
 for(const type of ['row','col','bomb']) {
  const g=new C.Game(11);g.config.target=99999;g.board=Array.from({length:64},(_,i)=>g.tile((i%8+Math.floor(i/8)*2)%6));
  g.board[0]=g.tile(-2,'rainbow');g.board[1]=g.tile(2,type);
  const frame=g.swap(0,1).frames.find(f=>f.kind==='clear'),steps=F.sequence(frame),source=frame.effects.find(e=>e.type==='combo');
  assert.equal(steps.length,1);assert.equal(steps[0].simultaneous,true);assert.equal(steps[0].triggerType,'combo');
  for(const original of source.sources)assert.equal(steps[0].board[original.at].special,original.type);
  assert.deepEqual(steps[0].removed,frame.removed);assert.deepEqual(steps[0].ice,frame.ice);
  const powers=frame.effects.filter(e=>e.type===type);assert.ok(powers.length>1);
  const normalized=F.normalizeEffects(steps[0]);
  assert.deepEqual(normalized.filter(e=>e.type===type).map(e=>e.at),powers.map(e=>e.at),'Every real origin is present together, without a phantom origin');
  const visuals=F.describeVisuals(steps[0]);assert.ok(visuals.meteors.some(m=>m.type==='rainbow'));assert.ok(visuals.meteors.some(m=>m.type===type));
  assert.equal(F.timing(steps[0]).total,2300);assert.equal(F.timing(steps[0],false).total,190);
 }
 assert.equal(F.sequence({kind:'clear',effects:[{type:'match',at:0,cells:[0,1,2]}]}).length,1);
});
