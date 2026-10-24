const {openFlower}=require('./browser-actions.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const out=path.join(__dirname,'..','.runtime'),report={cases:[],errors:[]};
async function saved(p){return p.evaluate(async()=>{const r=await(await CandyProfiles(Candy,'candy-garden.profile.v1')).read();return {lastLevel:r.profile.lastLevel,coins:r.profile.coins,inventory:r.profile.inventory};});}
async function idle(p){await p.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false');await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await p.locator('.level-modal').count(),0);}
async function exchange(p){for(const i of await p.evaluate(()=>qaGame.hint()))await p.locator(`[data-cell="${i}"]`).click();}
async function toMap(p){await p.locator('.challenge-button').click();await p.locator('[data-action=quit]').click();await p.locator('.map-page').waitFor();}
(async()=>{const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});let p;try{
 for(const [width,height] of [[390,752],[320,480]]){
  const ctx=await b.newContext({viewport:{width,height},reducedMotion:'reduce'});await ctx.addInitScript(()=>localStorage.setItem('candy-garden.profile.v1',JSON.stringify({version:1,guide:true,lastLevel:19,coins:430,inventory:{hammer:2,shuffle:1,moves:1},seenSpecials:['row','col','bomb','rainbow','star','ice']})));
  p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(process.env.CANDY_URL||'http://127.0.0.1:5197/');await p.locator('.home-page').waitFor();await p.evaluate(()=>{const Original=Candy.Game;Candy.Game=class extends Original{constructor(...args){super(...args);window.qaGame=this;}};});
  const original=await saved(p);await p.locator('.start-button').click();await idle(p);assert.equal(await p.evaluate(()=>qaGame.config.id),19);assert.deepEqual((await saved(p)).inventory,original.inventory);
  const types=[];
  for(const [id,word] of [[19,'收集'],[18,'冰块'],[15,'最底部']]){
   if(id!==19){await toMap(p);await p.locator(`.level-path [data-id="${id}"]`).click();await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await idle(p);}
   assert.equal(await p.evaluate(()=>qaGame.config.id),id);assert.ok((await p.locator('.inline-goal-text').innerText()).includes(word));assert.equal(await p.locator('.inline-goal #mobile-target').innerText(),String(await p.evaluate(()=>qaGame.config.target)));assert.equal(await p.locator('.mobile-goal .goal-focus').count(),0);assert.equal(await p.locator('.mobile-goal>.status-field').count(),3);
   const separated=await p.evaluate(()=>{const g=document.querySelector('.inline-goal').getBoundingClientRect(),n=document.querySelector('.play-navigation').getBoundingClientRect();return g.right<=n.left+1;});assert.equal(separated,true);await p.screenshot({path:path.join(out,`inline-goal-${id}-${width}-${height}.png`)});types.push(id);
  }
  await p.evaluate(()=>{qaGame.moves=1;qaGame.config.target=9999;qaGame.progress=0;});await exchange(p);await p.locator('.result-modal').waitFor();assert.equal(await p.evaluate(()=>qaGame.state),'lost');
  const failed=await saved(p);await p.locator('[data-action=retry]').click();await idle(p);assert.equal(await p.evaluate(()=>qaGame.moves===qaGame.config.moves),true);assert.deepEqual((await saved(p)).inventory,failed.inventory);
  await p.evaluate(()=>{qaGame.config.target=0;qaGame.moves=6;});await exchange(p);await p.locator('.result-modal').waitFor();assert.equal(await p.evaluate(()=>qaGame.state),'won');
  await openFlower(p);await p.locator('.flower-modal [data-action=start]').click();await idle(p);assert.equal(await p.evaluate(()=>qaGame.config.id),16);
  await p.locator('.exit-button').click();await p.locator('[data-action=quit]').click();await p.locator('.home-page').waitFor();await p.locator('.journey-preview [data-action=levels]').click();await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await idle(p);assert.equal(await p.evaluate(()=>qaGame.config.id),16);
  report.cases.push({width,height,types,homeMapNodeRetryNextDirect:true,standaloneGoal:true,noPreview:true});await ctx.close();
 }
 assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: home, confirmed map selection, map challenge, retry and next enter directly; all three goals sit beside navigation with live counts and no duplicate goal column or preview.');
}catch(e){report.ok=false;report.error=e.stack;console.error(e);process.exitCode=1;if(p&&!p.isClosed())await p.screenshot({path:path.join(out,'entry-failure.png')}).catch(()=>{});}finally{fs.writeFileSync(path.join(out,'entry-report.json'),JSON.stringify(report,null,2));await b.close();}})();
