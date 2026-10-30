const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict'), { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..'), assets = require('./public-assets.cjs');
const key = 'candy-garden.profile.v2', legacy = 'candy-garden.profile.v1';
const report = { cases: [], errors: [], assets: 0 };
let server, browser;
async function saved(page) {
  return page.evaluate(async key => (await (await CandyProfiles(Candy, key)).read()).profile, key);
}
async function ready(page, base) {
  await page.goto(base); await page.locator('.start-button').waitFor();
}
function watch(page, base) {
  page.on('pageerror', e => report.errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(base)) report.errors.push(`${r.status()} ${r.url()}`); });
}
(async () => {
  try {
    let base = process.env.CANDY_RELEASE_URL;
    if (!base) {
      server = http.createServer((request, response) => {
        const file = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1) || 'index.html';
        if (!assets.includes(file)) { response.writeHead(404); return response.end(); }
        response.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.md': 'text/plain' })[path.extname(file)]);
        response.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        response.end(fs.readFileSync(path.join(root, 'dist', file)));
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      base = `http://127.0.0.1:${server.address().port}/`;
    }
    base = base.replace(/\/?$/, '/');
    const entry = await fetch(base), html = await entry.text();
    assert.equal(entry.status, 200);
    assert.match(entry.headers.get('cache-control') || '', /(?:must-revalidate|no-cache|no-store)/);
    const refs = [...html.matchAll(/(?:src|href)="([^"?]+\.(?:js|css|svg))\?v=([a-f0-9]{12})"/g)];
    assert.equal(refs.length, 10);
    assert.equal(refs.filter(m => m[1] === 'collections-data.js').length, 1);
    for (const [, file, version] of refs) {
      const response = await fetch(`${base}${file}?v=${version}`);
      assert.equal(response.status, 200);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0, 12), version);
    }
    for (const file of assets) {
      const response = await fetch(base + file); assert.equal(response.status, 200);
      assert.ok(Buffer.from(await response.arrayBuffer()).equals(fs.readFileSync(path.join(root, 'dist', file))), file);
      report.assets++;
    }
    report.cases.push('生产入口内容版本、163 个静态资源与缓存头');
    browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    for (const [width, height] of [[390, 752], [320, 480], [1440, 900]]) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      const page = await context.newPage(); watch(page, base); await ready(page, base);
      const fresh = await saved(page);
      assert.equal(fresh.energy, 5); assert.equal(fresh.coins, 0); assert.equal(fresh.unlocked, 1);
      assert.deepEqual(fresh.inventory, { hammer: 2, shuffle: 2, moves: 2 });
      assert.deepEqual(fresh.stars, {}); assert.equal(fresh.guide, false);
      assert.deepEqual(fresh.collections, { flowers: [], animals: [], trees: [] });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.locator('.journey-preview [data-action="levels"]').click();
      await page.locator('.map-page').waitFor();
      assert.equal(await page.locator('.node-unknown').count(), 10);
      assert.equal(await page.locator('.level-path [data-id="2"]').getAttribute('aria-disabled'), 'true');
      await page.locator('.level-path [data-id="2"]').click({ force: true });
      assert.match(await page.locator('.map-bottom button').innerText(), /第 1 关/);
      await context.close();
      report.cases.push(`全新用户 ${width}×${height}：初始库存、体力、逐关解锁、地图问号`);
    }
    const context = await browser.newContext({ viewport: { width: 390, height: 752 }, reducedMotion: 'reduce' });
    const page = await context.newPage(); watch(page, base);
    // Seed both legacy stores before loading the formal app, without touching a real user's browser.
    await page.goto(base + 'favicon.svg');
    await page.evaluate(async ({ key, legacy }) => {
      const old = { version: 1, coins: 9876, energy: 0, energyAt: Date.now(), unlocked: 50, lastLevel: 30, stars: { 1: 3, 30: 3 }, inventory: { hammer: 77, shuffle: 88, moves: 99 }, collections: { flowers: [1, 30], animals: [2], trees: [3] }, guide: true, settings: { sound: false, motion: false, music: false } };
      localStorage.setItem(legacy, JSON.stringify(old)); localStorage.removeItem(key);
      localStorage.setItem('unrelated-app.example', 'keep');
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open('candy-garden', 1); r.onupgradeneeded = () => r.result.createObjectStore('profiles');
        r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
      });
      await new Promise((resolve, reject) => { const tx = db.transaction('profiles', 'readwrite'), store = tx.objectStore('profiles'); store.delete(key); store.put({ profile: old, revision: 71, epoch: 'test' }, legacy); store.put({ keep: true }, 'unrelated-app.example'); tx.oncomplete = resolve; tx.onabort = () => reject(tx.error); }); db.close();
    }, { key, legacy });
    await ready(page, base);
    let profile = await saved(page);
    assert.equal(profile.coins, 0); assert.equal(profile.energy, 5); assert.equal(profile.unlocked, 1); assert.equal(profile.lastLevel, 1);
    assert.deepEqual(profile.stars, {}); assert.deepEqual(profile.inventory, { hammer: 2, shuffle: 2, moves: 2 });
    assert.deepEqual(profile.collections, { flowers: [], animals: [], trees: [] });
    assert.deepEqual(profile.settings, { sound: true, motion: true }); assert.equal(profile.guide, false); assert.equal(profile.temporary, null);
    const cleanup = await page.evaluate(async legacy => {
      const db = await new Promise(resolve => { const r = indexedDB.open('candy-garden', 1); r.onsuccess = () => resolve(r.result); });
      const result = await new Promise(resolve => { const tx = db.transaction('profiles'), store = tx.objectStore('profiles'), old = store.get(legacy), unrelated = store.get('unrelated-app.example'); tx.oncomplete = () => resolve({ old: old.result, unrelated: unrelated.result }); }); db.close();
      return { ...result, oldLocal: localStorage.getItem(legacy), unrelatedLocal: localStorage.getItem('unrelated-app.example') };
    }, legacy);
    assert.equal(cleanup.old, undefined); assert.equal(cleanup.oldLocal, null);
    assert.deepEqual(cleanup.unrelated, { keep: true }); assert.equal(cleanup.unrelatedLocal, 'keep');
    report.cases.push('旧测试用户：IndexedDB 与 localStorage 均清理，仅删除本游戏旧数据');
    await page.evaluate(async key => { const store = await CandyProfiles(Candy, key); await store.update(p => { p.guide = true; p.settings = { sound: false, motion: false }; p.seenSpecials = ['row', 'col', 'bomb', 'rainbow', 'star', 'ice']; }); }, key);
    await ready(page, base); await page.locator('.start-button').click(); await page.locator('.level-goal-modal').waitFor();
    assert.equal((await saved(page)).energy, 5);
    await page.locator('.modal-close').click(); assert.equal((await saved(page)).energy, 5);
    await page.locator('.start-button').click(); await page.locator('[data-action="confirm-start"]').click();
    await page.waitForFunction(() => document.querySelector('#board')?.getAttribute('aria-busy') === 'false');
    assert.equal((await saved(page)).energy, 4);
    await page.locator('.play-navigation [data-action="home"]').click(); await page.locator('.start-button').waitFor();
    const before = await saved(page); assert.ok(before.temporary);
    await ready(page, base); assert.deepEqual((await saved(page)).temporary, before.temporary);
    await page.locator('.start-button').click(); await page.waitForFunction(() => document.querySelector('#board')?.getAttribute('aria-busy') === 'false');
    assert.equal(await page.locator('.level-goal-modal').count(), 0); assert.equal((await saved(page)).energy, 4);
    report.cases.push('正式进度刷新保留；目标确认扣体力，取消免费，续局免费');
    // An old test tab may still write v1; it cannot overwrite the formal namespace.
    await page.evaluate(async legacy => { const oldStore = await CandyProfiles(Candy, legacy); await oldStore.update(p => { p.coins = 99999; p.unlocked = 50; }); }, legacy);
    assert.equal((await saved(page)).coins, before.coins); assert.equal((await saved(page)).unlocked, 1);
    await ready(page, base); assert.equal((await saved(page)).energy, 4); assert.equal((await saved(page)).coins, before.coins);
    report.cases.push('旧标签页写入测试存档不覆盖正式进度，重复刷新不再次重置');
    const other = await context.newPage(); watch(other, base); await ready(other, base);
    const addCoin = p => p.evaluate(async key => { const store = await CandyProfiles(Candy, key); await store.update(p => p.coins++); }, key);
    await Promise.all([addCoin(page), addCoin(other)]); assert.equal((await saved(page)).coins, before.coins + 2);
    await context.close(); report.cases.push('正式存档多标签页事务更新无丢失');
    const energyContext = await browser.newContext({ viewport: { width: 390, height: 752 }, reducedMotion: 'reduce' });
    await energyContext.addInitScript(key => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, energy: 1, energyAt: Date.now(), guide: true, seenSpecials: ['row', 'col', 'bomb', 'rainbow', 'star', 'ice'], settings: { sound: false, motion: false } }));
      Object.defineProperty(window, 'Candy', { configurable: true, set(api) {
        const Game = api.Game;
        api.Game = class extends Game {
          constructor(...args) { super(...args); window.qaGame = this; }
          static restore(...args) { const g = Game.restore(...args); if (g) window.qaGame = g; return g; }
        };
        Object.defineProperty(window, 'Candy', { value: api, writable: true, configurable: true });
      } });
    }, key);
    const energyPage = await energyContext.newPage(); watch(energyPage, base); await ready(energyPage, base);
    await energyPage.locator('.start-button').click(); await energyPage.locator('[data-action="confirm-start"]').click();
    await energyPage.waitForFunction(() => document.querySelector('#board')?.getAttribute('aria-busy') === 'false');
    assert.equal((await saved(energyPage)).energy, 0);
    await energyPage.locator('.play-navigation [data-action="home"]').click();
    await energyPage.locator('.start-button').waitFor();
    assert.ok((await saved(energyPage)).temporary);
    await ready(energyPage, base); assert.ok((await saved(energyPage)).temporary);
    await energyPage.locator('.start-button').click(); await energyPage.waitForFunction(() => document.querySelector('#board')?.getAttribute('aria-busy') === 'false');
    assert.equal((await saved(energyPage)).energy, 0);
    async function finalMove(won) {
      await energyPage.evaluate(won => {
        const g = qaGame; let seed = 8; g.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
        g.randomDrops = false; g.moves = 1; g.progress = won ? g.config.target - 1 : 0;
        g.board = Array.from({ length: 64 }, (_, i) => g.tile((i % 8 + Math.floor(i / 8) * 2) % g.config.colors));
        for (const at of [0, 2, 9]) g.board[at] = g.tile(won ? g.config.color : (g.config.color + 1) % g.config.colors);
        g.board[1] = g.tile(won ? (g.config.color + 1) % g.config.colors : g.config.color);
      }, won);
      await energyPage.locator('[data-cell="1"]').click(); await energyPage.locator('[data-cell="9"]').click();
      await energyPage.locator('.result-modal').waitFor();
    }
    await finalMove(true); assert.equal(await energyPage.evaluate(() => qaGame.state), 'won');
    assert.equal((await saved(energyPage)).energy, 1); assert.equal(await energyPage.locator('#energy-value').textContent(), '1/5');
    await energyPage.locator('[data-action="flower"]').click(); await energyPage.locator('.flower-modal .modal-close').click();
    await energyPage.locator('[data-action="review-result"]').click();
    await energyPage.locator('.result-modal').waitFor(); assert.equal((await saved(energyPage)).energy, 1);
    await energyPage.locator('[data-action="flower"]').click(); await energyPage.locator('.flower-modal .modal-close').click();
    await energyPage.locator('.postgame-continue button').click();
    await energyPage.locator('[data-action="confirm-start"]').click();
    await energyPage.waitForFunction(() => document.querySelector('#board')?.getAttribute('aria-busy') === 'false');
    assert.equal((await saved(energyPage)).energy, 0);
    await finalMove(false); assert.equal(await energyPage.evaluate(() => qaGame.state), 'lost');
    assert.equal((await saved(energyPage)).energy, 0);
    await ready(energyPage, base); assert.equal((await saved(energyPage)).energy, 0);
    await energyContext.close(); report.cases.push('1点入场→0点续局→通关返还1点；查看结算不重复返还，下一局失败不返还');
    // Denied IndexedDB still uses only the new namespace and preserves its local backup.
    const fallback = await browser.newContext();
    await fallback.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw Error('denied'); } }));
    const fallbackPage = await fallback.newPage(); watch(fallbackPage, base); await ready(fallbackPage, base);
    await fallbackPage.evaluate(async key => { const store = await CandyProfiles(Candy, key); await store.update(p => p.coins = 42); }, key);
    await ready(fallbackPage, base); assert.equal((await saved(fallbackPage)).coins, 42);
    await fallback.close(); report.cases.push('IndexedDB 不可用时，正式版本地备份不重复重置');
    assert.deepEqual(report.errors, []); report.ok = true;
    console.log(`PASS: ${report.cases.length} release cases, ${report.assets} production assets, no browser errors.`);
  } catch (error) { report.error = error.stack; console.error(error.stack); process.exitCode = 1; }
  finally {
    fs.mkdirSync(path.join(root, '.runtime'), { recursive: true });
    fs.writeFileSync(path.join(root, '.runtime', 'release-browser-report.json'), JSON.stringify(report, null, 2));
    await browser?.close(); if (server) await new Promise(resolve => server.close(resolve));
  }
})();
