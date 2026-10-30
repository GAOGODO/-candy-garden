const test = require('node:test'), assert = require('node:assert/strict'), C = require('../engine.js');
const now = 1900000000000;
function win(game) {
  game.board = Array.from({ length: 64 }, (_, i) => game.tile((i % 8 + Math.floor(i / 8) * 2) % game.config.colors));
  game.state = 'won'; game.progress = game.config.target; game.moves = 0;
  game.bonusComplete = game.specialBonusComplete = true; game.score = 1800;
  return game;
}

test('首次、重复和第50关通关均返还1点，失败不返还', () => {
  const p = C.newProfile(now);
  for (let n = 0; n < 2; n++) {
    const before = p.energy; assert.ok(C.enterLevel(p, 1, now)); assert.equal(p.energy, before - 1);
    assert.ok(C.settle(p, win(new C.Game(1)), now + 1000)); assert.equal(p.energy, before);
  }
  p.unlocked = 50; p.energy = 1; p.energyAt = now;
  assert.ok(C.enterLevel(p, 50, now)); assert.equal(p.energy, 0);
  assert.ok(C.settle(p, win(new C.Game(50)), now + 1000)); assert.equal(p.energy, 1);
  assert.ok(C.enterLevel(p, 50, now + 1000));
  const lost = new C.Game(50); lost.state = 'lost';
  assert.ok(C.settle(p, lost, now + 1000)); assert.equal(p.energy, 0);
});

test('零体力续局通关返还，跨刷新和跨页面重复结算不能重复返还', () => {
  const p = C.newProfile(now); p.energy = 1;
  assert.ok(C.enterLevel(p, 1, now)); const original = new C.Game(1);
  assert.ok(C.saveTemporary(p, original));
  const restoredProfile = C.normalizeProfile(JSON.parse(JSON.stringify(p)), now + 1000);
  assert.equal(restoredProfile.energy, 0);
  const a = win(C.Game.restore(restoredProfile.temporary)), b = win(C.Game.restore(restoredProfile.temporary));
  assert.ok(C.settle(restoredProfile, a, now + 1000)); assert.equal(restoredProfile.energy, 1);
  assert.equal(C.settle(restoredProfile, a, now + 1000), null);
  const reloaded = C.normalizeProfile(JSON.parse(JSON.stringify(restoredProfile)), now + 1000);
  assert.equal(C.settle(reloaded, b, now + 1000), null); assert.equal(reloaded.energy, 1);
});

test('通关返还保留未满体力的恢复计时，并与自然恢复叠加且不超过5点', () => {
  const p = C.newProfile(now); p.energy = 3;
  assert.ok(C.enterLevel(p, 1, now));
  assert.ok(C.settle(p, win(new C.Game(1)), now + C.ENERGY_INTERVAL + 1000));
  assert.equal(p.energy, 4); assert.equal(p.energyAt, now + C.ENERGY_INTERVAL);
  const full = C.newProfile(now); assert.ok(C.enterLevel(full, 1, now));
  assert.ok(C.settle(full, win(new C.Game(1)), now + C.ENERGY_INTERVAL + 1000));
  assert.equal(full.energy, 5); assert.equal(full.energyAt, now + C.ENERGY_INTERVAL + 1000);
  C.refreshEnergy(full, now + 10 * C.ENERGY_INTERVAL); assert.equal(full.energy, 5);
});

test('结算动画未完成时不提前返还，最终结算只返还一次', () => {
  const p = C.newProfile(now); p.energy = 1; C.enterLevel(p, 1, now);
  const game = win(new C.Game(1)); game.bonusComplete = false;
  assert.equal(C.settle(p, game, now), null); assert.equal(p.energy, 0);
  game.bonusComplete = true; assert.ok(C.settle(p, game, now)); assert.equal(p.energy, 1);
  assert.equal(C.settle(p, game, now), null); assert.equal(p.energy, 1);
});
