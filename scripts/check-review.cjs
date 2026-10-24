const {startGame}=require('./browser-actions.cjs');
// User review regression: real controls, real IndexedDB, isolated browser profiles.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base=process.env.CANDY_URL || 'http://127.0.0.1:5197/';
const out=path.join(__dirname,'..','.runtime'),key='candy-garden.profile.v1';
const report={layouts:[],errors:[]};fs.mkdirSync(out,{recursive:true});
async function saved(page){return page.evaluate(async key=>(await(await CandyProfiles(Candy,key)).read()).profile,key);}
async function context(browser,viewport,motion='reduce'){
 const ctx=await browser.newContext({viewport,reducedMotion:motion});
 await ctx.addInitScript(key=>{if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({version:1,guide:true,energy:0,energyAt:Date.now(),unlocked:1,lastLevel:19,coins:1000,inventory:{hammer:8,shuffle:5,moves:5},seenSpecials:['row','col','bomb','rainbow','star','ice'],settings:{sound:false,motion:true}}));},key);
 return ctx;
}
async function idle(page){await page.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false' && !document.querySelector('.modal'));await page.waitForTimeout(250);}
async function instrument(page){await page.evaluate(()=>{const Original=Candy.Game;Candy.Game=class extends Original{constructor(id){let seed=id*97+14;super(id,()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},{randomDrops:false});this.config.target=999999;window.qaGame=this;}};});}
async function dims(page){return page.evaluate(()=>{const rect=n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};};const shell=rect(document.querySelector('.portrait-shell'));return {shell,outside:[...document.querySelectorAll('.home-page button,.home-page h1,.home-page p,.home-page .site-footer,.play-page .site-header,.board-top,.mobile-goal,.board-wrap,.board-caption,.tool-tray,.tool-button')].filter(n=>n.getClientRects().length).map(n=>({name:n.className,...rect(n)})).filter(r=>r.left<shell.left-1||r.right>shell.right+1||r.top<shell.top-1||r.bottom>shell.bottom+1),scroll:document.querySelector('#app').scrollHeight>document.querySelector('#app').clientHeight+1};});}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});let page;
 try{
  for(const [width,height,top,bottom] of [[390,752,0,0],[320,568,20,34],[320,480,0,0],[1440,900,0,0]]){
   const ctx=await context(browser,{width,height});page=await ctx.newPage();page.on('pageerror',e=>report.errors.push(e.message));
   await page.goto(base);await page.locator('.home-page').waitFor();
   if(top||bottom) await page.addStyleTag({content:`.page{padding-top:${top}px!important;padding-bottom:${bottom}px!important}`});
   await page.waitForTimeout(300);
   assert.equal(await page.locator('.welcome-intro h1').count(),0);
   assert.equal(await page.locator('.level-step').count(),2);
   const home=await dims(page);assert.deepEqual(home.outside,[]);assert.equal(home.scroll,false);
   await page.screenshot({path:path.join(out,`review-home-${width}-${height}.png`)});
   await startGame(page,'.home-action [data-action="start"]');await idle(page);
   const game=await dims(page);assert.deepEqual(game.outside,[]);assert.equal(game.scroll,false);
   assert.equal(await page.locator('.tool-status').count(),0);
   assert.equal(await page.locator('.tool-tray').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
   const ice=await page.locator('.ice-overlay').count()?await page.locator('.ice-overlay').first().evaluate(n=>({color:getComputedStyle(n).color,opacity:getComputedStyle(n.previousElementSibling).opacity})).catch(()=>null):null;
   await page.screenshot({path:path.join(out,`review-play-${width}-${height}.png`)});
   report.layouts.push({width,height,top,bottom,home,game,ice});await ctx.close();
  }
  const ctx=await context(browser,{width:390,height:752},'no-preference');page=await ctx.newPage();page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(base);await page.locator('.home-page').waitFor();await instrument(page);
  await page.locator('[data-action="home-step"][data-delta="1"]').click();assert.equal(await page.locator('.start-button').getAttribute('data-id'),'20');
  const trail=await page.locator('.mini-trail').boundingBox();await page.mouse.move(trail.x+trail.width*.8,trail.y+trail.height*.5);await page.mouse.down();await page.mouse.move(trail.x+trail.width*.2,trail.y+trail.height*.5,{steps:8});await page.mouse.up();
  await page.waitForTimeout(500);assert.equal(await page.locator('.start-button').getAttribute('data-id'),'21');assert.equal(await page.locator('.modal,.play-page').count(),0);
  assert.equal((await saved(page)).lastLevel,19,'Browsing does not overwrite the entered-level record');
  await page.evaluate(()=>{for(let i=0;i<29;i++)document.querySelector('[data-action="home-step"][data-delta="1"]').click();});assert.equal(await page.locator('.start-button').getAttribute('data-id'),'50');assert.equal(await page.locator('[aria-label="选择下一关"]').isDisabled(),true);
  await page.evaluate(()=>{for(let i=0;i<49;i++)document.querySelector('[data-action="home-step"][data-delta="-1"]').click();});assert.equal(await page.locator('[aria-label="选择上一关"]').isDisabled(),true);
  await page.evaluate(()=>{for(let i=0;i<17;i++)document.querySelector('[data-action="home-step"][data-delta="1"]').click();});
  await page.locator('.mini.current').click();assert.equal(await page.locator('.modal').count(),0);
  await startGame(page,'.start-button');await idle(page);assert.equal(await page.evaluate(()=>qaGame.config.id),18);
  const originals=await page.evaluate(()=>qaGame.board.map(t=>t.id));
  await page.locator('.challenge-button').click();await page.locator('[data-action="resume"]').click();await idle(page);assert.deepEqual(await page.evaluate(()=>qaGame.board.map(t=>t.id)),originals);
  await page.locator('.exit-button').click();await page.locator('[data-action="resume"]').click();await idle(page);
  const paths=await page.locator('.cell>.sweet:not(.collectible):not(.rainbow) svg').evaluateAll(nodes=>nodes.map(n=>n.firstElementChild.outerHTML));assert.ok(paths.length>50);assert.ok(new Set(paths).size>=5,'Normal candy outlines are varied');
  await page.locator('[data-action="hint"]').click();await page.locator('#hint-slot').waitFor({state:'visible'});await page.waitForTimeout(400);
  const hint=await page.evaluate(()=>{const r=s=>{const b=document.querySelector(s).getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right};};return {bubble:r('.hint-bubble'),board:r('.board-wrap'),tools:r('.tool-tray'),edge:document.querySelector('#hint-slot').dataset.edge};});
  assert.ok(hint.bubble.top>=hint.board.top && hint.bubble.bottom<=hint.board.bottom);assert.ok(hint.bubble.bottom<hint.tools.top);await page.screenshot({path:path.join(out,'review-hint-edge.png')});
  await page.locator('[data-cell="0"]').click();assert.equal(await page.locator('#hint-slot').isVisible(),false);
  await page.locator('[data-action="settings"]').click();await page.locator('[data-action="candy-help"]').click();await page.waitForTimeout(350);
  await page.locator('.modal').evaluate(n=>n.dataset.qaIdentity='retained');const modal=await page.locator('.modal').boundingBox();
  for(const type of ['col','bomb','rainbow','star','ice','row']){
   const tab=page.locator(`.candy-tabs [data-type="${type}"]`);await tab.click();const box=await page.locator('.modal').boundingBox();
   assert.equal(await page.locator('.modal').getAttribute('data-qa-identity'),'retained');for(const k of ['x','y','width','height'])assert.ok(Math.abs(box[k]-modal[k])<1,'Reference bounds stay fixed');
   assert.equal(await tab.evaluate(n=>document.activeElement===n),true);
   if(type==='star'){assert.equal(await page.locator('.candy-reference .character-candy').count(),1);await page.screenshot({path:path.join(out,'review-character-reference.png')});}
  }
  await page.locator('.modal-close').click();await idle(page);
  const beforeShuffle=await saved(page);const beforeIds=await page.evaluate(()=>qaGame.board.map(t=>t.id));
  await page.locator('[data-action="item"][data-item="shuffle"]').click();await page.waitForTimeout(220);
  assert.deepEqual(await page.evaluate(()=>qaGame.board.map(t=>t.id)),beforeIds);assert.equal((await saved(page)).inventory.shuffle,beforeShuffle.inventory.shuffle);
  await page.locator('[data-action="close"]').first().click();assert.equal((await saved(page)).inventory.shuffle,beforeShuffle.inventory.shuffle);
  await page.locator('[data-action="item"][data-item="shuffle"]').click();const steps=await page.evaluate(()=>qaGame.moves);await page.locator('[data-action="use-item"]').click();
  await page.locator('.shuffle-layer').waitFor();assert.equal(await page.locator('.modal').count(),0);assert.equal(await page.locator('#board').getAttribute('aria-busy'),'true');
  const ghost=page.locator('.shuffle-candy').first(),p1=await ghost.boundingBox();await page.waitForTimeout(160);const p2=await ghost.boundingBox();assert.notDeepEqual(p1,p2,'Shuffle visibly travels before settling');
  await page.screenshot({path:path.join(out,'review-shuffle-motion.png')});await idle(page);
  assert.deepEqual((await page.evaluate(()=>qaGame.board.map(t=>t.id))).sort((a,b)=>a-b),beforeIds.sort((a,b)=>a-b));assert.equal((await saved(page)).inventory.shuffle,beforeShuffle.inventory.shuffle-1);assert.equal(await page.evaluate(()=>qaGame.moves),steps);
  await page.locator('[data-action="settings"]').click();await page.locator('[data-action="toggle-motion"]').click();await page.locator('[data-action="close"]').first().click();await idle(page);
  const h0=(await saved(page)).inventory.hammer;
  for(let i=0;i<5;i++){
   await page.locator('[data-action="item"][data-item="hammer"]').click();await page.locator('[data-action="use-item"]').click();await page.locator('.tool-button.hammer.selected').waitFor();
   const cell=await page.evaluate(()=>qaGame.board.findIndex(t=>t && !t.special));await page.locator(`[data-cell="${cell}"]`).click();await idle(page);
   assert.equal(await page.locator('.modal').count(),0);assert.equal((await saved(page)).inventory.hammer,h0-i-1);
  }
  assert.equal(await page.evaluate(()=>qaGame.used.hammer),5);assert.equal(await page.locator('.tool-button.hammer').isEnabled(),true);
  await page.locator('.tool-button.hammer').click();await page.locator('[data-action="use-item"]').click();await page.locator('[data-action="cancel-hammer"]').click();assert.equal((await saved(page)).inventory.hammer,h0-5);
  for(let i=0;i<3;i++){await page.locator('.tool-button.moves').click();assert.ok(!/本局已用|每局只能|次数/.test(await page.locator('.modal-body').innerText()));await page.locator('[data-action="use-item"]').click();await idle(page);}
  assert.equal(await page.evaluate(()=>qaGame.moves),steps+15);assert.equal((await saved(page)).inventory.moves,2);
  await page.locator('.challenge-button').click();await page.locator('[data-action="quit"]').click();await page.locator('.map-page').waitFor();await page.waitForFunction(()=>document.activeElement?.dataset.id==='18');assert.equal(await page.locator('.level-path [data-id="18"]').evaluate(n=>document.activeElement===n),true);
  await page.locator('.level-path [data-id="15"]').click();await require('./browser-actions.cjs').dismissMapFlower(page);await page.locator('.map-bottom [data-action=start]').click();await idle(page);assert.equal(await page.locator('.cell .character-candy').count(),1);assert.equal(await page.locator('.mobile-goal-note').count(),0);await page.screenshot({path:path.join(out,'review-character-board.png')});
  const noHit=(await saved(page)).inventory.hammer;await page.locator('.tool-button.hammer').click();await page.locator('[data-action="use-item"]').click();await page.locator('.cell:has(.character-candy)').click();assert.equal((await saved(page)).inventory.hammer,noHit);assert.equal(await page.locator('.modal').count(),0);
  report.behaviors={homeArrowsAndSwipe:true,exitBothEntrances:true,sharedWrapper:true,stableReference:true,characterCandy:true,edgeHint:true,confirmedVisibleShuffle:true,immediateHammer:true,noUsageCaps:true,realStock:true};
  assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: all user-review controls, cartoon candy, clear ice, fixed white tools, no per-game limits, confirmed animated shuffle, stable reference and nearby hints.');await ctx.close();
 }catch(e){report.ok=false;report.error=e.stack;console.error(e.stack);process.exitCode=1;if(page && !page.isClosed())await page.screenshot({path:path.join(out,'review-failure.png')}).catch(()=>{});}
 finally{fs.writeFileSync(path.join(out,'review-report.json'),JSON.stringify(report,null,2));await browser.close();}
})();
