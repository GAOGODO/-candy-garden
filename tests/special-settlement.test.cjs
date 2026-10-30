const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../engine.js');
const F = require('../feedback.js');
const rng = (seed = 3201) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function bare() {
  const game = new C.Game(1, rng(), { randomDrops: false });
  game.board = Array.from({ length: 64 }, (_, at) => game.tile((at % 8 + Math.floor(at / 8) * 2) % 5));
  game.ice.clear(); game.config.target = 9999;
  return game;
}
const sorted = cells => [...cells].sort((a, b) => a - b);
const specialEvents = frames => frames.flatMap(frame => (frame.effects || []).filter(effect => ['row', 'col', 'bomb', 'rainbow'].includes(effect.type)).map(effect => ({ ...effect, tileId: frame.board[effect.at]?.id })));

test('同向条纹覆盖两条源线并去重，同帧动画与计分没有重复来源', () => {
  for (const [type, pair, lines] of [['row', [27, 28], [3]], ['row', [27, 35], [3, 4]], ['col', [27, 35], [3]], ['col', [27, 28], [3, 4]]]) {
    const game = bare();
    pair.forEach(at => { game.board[at].special = type; });
    const result = game.swap(...pair), frame = result.frames.find(frame => frame.kind === 'clear');
    const expected = Array.from({ length: 64 }, (_, at) => at).filter(at => lines.includes(type === 'row' ? Math.floor(at / 8) : at % 8));
    assert.deepEqual(sorted(frame.removed), expected);
    assert.equal(frame.score, expected.length * 60);
    assert.equal(frame.effects.filter(effect => effect.type === type).length, 0, 'combined sources must not activate a second time');
    const visuals = F.describeVisuals(F.sequence(frame)[0]);
    assert.deepEqual(sorted(visuals.targets.map(target => target.at)), expected);
    assert.deepEqual(sorted(visuals.meteors.map(meteor => meteor.line)), lines);
    assert.ok(visuals.meteors.every(meteor => meteor.type === type));
  }
});

test('炸弹加条纹按条纹方向清三条线，交换朝向与四条边界都正确裁剪', () => {
  for (const type of ['row', 'col']) for (const pair of [[27, 28], [27, 35], [0, 1], [8, 0], [62, 63], [55, 63]]) for (const bombFirst of [true, false]) {
    const game = bare(), types = bombFirst ? ['bomb', type] : [type, 'bomb'];
    pair.forEach((at, index) => { game.board[at].special = types[index]; });
    const frame = game.swap(...pair).frames.find(frame => frame.kind === 'clear');
    const line = type === 'row' ? Math.floor(pair[1] / 8) : pair[1] % 8;
    const expected = Array.from({ length: 64 }, (_, at) => at).filter(at => Math.abs((type === 'row' ? Math.floor(at / 8) : at % 8) - line) <= 1);
    assert.deepEqual(sorted(frame.removed), expected);
    assert.equal(frame.score, expected.length * 60);
    assert.equal(frame.effects.find(effect => effect.type === 'combo').pattern, `triple-${type}`);
    assert.equal(frame.effects.some(effect => ['row', 'col', 'bomb'].includes(effect.type)), false);
    const visuals = F.describeVisuals(F.sequence(frame)[0]);
    assert.deepEqual(sorted(visuals.targets.map(target => target.at)), expected);
    assert.deepEqual(sorted(visuals.meteors.map(meteor => meteor.line)), [-1, 0, 1].map(offset => line + offset).filter(value => value >= 0 && value < 8));
    assert.ok(visuals.meteors.every(meteor => meteor.type === type));
  }
});

test('达标时已有特效同波激活，按身份去重且只结算一次', () => {
  const game = bare();
  game.board[0].special = 'col'; game.board[2].special = 'row';
  game.board[16].special = 'bomb'; game.board[17].special = 'bomb';
  const originalIds = [0, 2, 16, 17].map(at => game.board[at].id), fallingId = game.board[2].id;
  // Isolate gravity from unrelated random color matches; clear and fill stay real.
  game.resolve = () => false;
  game.progress = game.config.target; game.moves = 3; game.finish([]);
  const frames = game.nextSpecialBonus(), events = specialEvents(frames);
  assert.deepEqual(sorted(events.map(event => event.tileId)), sorted(originalIds));
  assert.equal(new Set(events.map(event => event.tileId)).size, 4);
  assert.equal(events.find(event => event.tileId === fallingId).at, 2, 'same-wave powers activate before gravity');
  assert.equal(game.moves, 3); assert.equal(game.bonusUsed, 0);
  assert.ok(frames.every(frame => frame.bonusPhase === 'specials' && frame.moves === 3));
  const score = game.score; assert.deepEqual(game.nextSpecialBonus(), []); assert.equal(game.score, score);
  assert.equal(score, frames.filter(frame => frame.kind === 'clear').reduce((sum, frame) => sum + frame.removed.length * 60, 0));
});

test('首次达标冻结名单，之后生成且未命中的糖保留给步数奖励；命中的新糖仍正常连锁', () => {
  for (const hit of [false, true]) {
    const game = bare(); game.config.target = 1; game.config.color = game.board[9].color;
    game.board[0].special = 'row'; const originalId = game.board[0].id;
    game.combo = 1; game.clear(new Set([9]), new Map(), []);
    assert.deepEqual(game.specialBonusIds, [originalId], 'capture before a later refill or finish');
    game.fill([]);
    const lateAt = hit ? 7 : 63, late = game.tile(3, 'col'); game.board[lateAt] = late;
    game.resolve = () => false; game.moves = 2; game.finish([]);
    const frames = game.nextSpecialBonus(), events = specialEvents(frames);
    assert.equal(events.some(event => event.tileId === late.id), hit);
    assert.equal(game.board.some(tile => tile.id === late.id), !hit);
    assert.equal(game.moves, 2);
  }
});

test('零剩余步数也先触发四类达标特效，结束后结算和重复调用均幂等', () => {
  for (const type of ['row', 'col', 'bomb', 'rainbow']) {
    const game = bare(), profile = C.newProfile();
    game.board[27] = game.tile(type === 'rainbow' ? -2 : 2, type);
    const id = game.board[27].id;
    game.progress = game.config.target; game.moves = 0; game.finish([]);
    assert.equal(game.bonusComplete, false); assert.equal(C.settle(profile, game), null);
    const frames = game.nextSpecialBonus();
    assert.ok(specialEvents(frames).some(event => event.type === type && event.tileId === id));
    assert.equal(frames.some(frame => frame.kind === 'bonus-shot'), false);
    assert.equal(game.bonusComplete, true); assert.equal(game.bonusUsed, 0);
    assert.deepEqual(game.nextBonus(), []);
    const score = game.score, reward = C.settle(profile, game);
    assert.ok(reward); assert.equal(reward.stars, game.stars);
    const coins = profile.coins;
    assert.equal(C.settle(profile, game), null); assert.deepEqual(game.nextSpecialBonus(), []);
    assert.equal(game.score, score); assert.equal(profile.coins, coins);
  }
});

test('直接调用步数奖励也按特效、下落、步数奖励顺序执行一次', () => {
  const game = bare(), profile = C.newProfile();
  game.board[27].special = 'bomb'; game.progress = game.config.target; game.moves = 4; game.finish([]);
  const frames = game.nextBonus(), shotIndex = frames.findIndex(frame => frame.kind === 'bonus-shot');
  assert.ok(shotIndex > 0);
  assert.ok(frames.slice(0, shotIndex).every(frame => frame.bonusPhase === 'specials' && frame.moves === 4));
  assert.equal(frames[shotIndex - 1].kind, 'fall');
  assert.ok(frames.slice(shotIndex).every(frame => frame.bonusPhase === 'moves'));
  assert.equal(frames[shotIndex].count, 4); assert.equal(game.bonusUsed, 4); assert.equal(game.moves, 0);
  assert.equal(C.findMatches(game.board).length, 0);
  const score = game.score; assert.deepEqual(game.nextBonus(), []); assert.equal(game.score, score);
  assert.ok(C.settle(profile, game));
});

test('各道具两个只作为新存档库存，旧库存和跨关库存保持实际数量', () => {
  assert.deepEqual(C.newProfile().inventory, { hammer: 2, shuffle: 2, moves: 2 });
  const profile = C.normalizeProfile({ version: 1, inventory: { hammer: 0, shuffle: 7, moves: 1 } });
  assert.deepEqual(profile.inventory, { hammer: 0, shuffle: 7, moves: 1 });
  C.enterLevel(profile, 1); C.enterLevel(profile, 2);
  assert.deepEqual(C.normalizeProfile(profile).inventory, { hammer: 0, shuffle: 7, moves: 1 });
});
