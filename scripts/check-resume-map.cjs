const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const key='candy-garden.profile.v1',out=path.join(__dirname,'..','.runtime'),report={cases:[],errors:[]};
const base=process.env.CANDY_URL||'http://127.0.0.1:5197/';
async function idle(p){await p.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false'&&!document.querySelector('.modal'));}
async function saved(p){return p.evaluate(async key=>(await(await CandyProfiles(Candy,key)).read()).profile,key);}
async function instrument(p){await p.evaluate(()=>{const Original=Candy.Game;const restore=Original.restore.bind(Original);Candy.Game=class extends Original{constructor(...args){super(...args);window.qaGame=this;}static restore(s){const g=restore(s);if(g)window.qaGame=g;return g;}};});}
async function leave(p,destination='levels'){await p.locator(destination==='home'?'.exit-button':'.challenge-button').click();assert.ok((await p.locator('.modal-body').innerText()).includes('自动保存'));await p.locator('[data-action=quit]').click();await p.locator(destination==='home'?'.home-page':'.map-page').waitFor();}
async function snapshot(p){return p.evaluate(()=>qaGame.serialize());}
async function map(p){await p.locator('.journey-preview [data-action=levels]').click();await p.locator('.map-page').waitFor();}
(async()=>{const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});let p;try{
 for(const [width,height,safe]of [[390,752,false],[320,480,false],[390,752,true]]){
  const c=await b.newContext({viewport:{width,height},reducedMotion:'reduce'});await c.addInitScript(()=>{const key='candy-garden.profile.v1';if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,guide:true,lastLevel:9,coins:1980,inventory:{hammer:2,shuffle:2,moves:2},stars:{1:3,2:3,3:3,4:3,5:3},seenSpecials:['row','col','bomb','rainbow','star','ice']}));});
  p=await c.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(base);await p.locator('.home-page').waitFor();await instrument(p);
  if(safe)await p.addStyleTag({content:'.page{padding-top:20px!important;padding-bottom:34px!important}'});
  await map(p);assert.equal(await p.locator('[data-action=return-game]').count(),0);
  const initial=await saved(p);await p.locator('.level-path [data-id="1"]').click();await p.locator('.flower-modal').waitFor();assert.equal(await p.locator('#modal-title').innerText(),'迎春花');assert.equal(await p.locator('.result-modal,.play-page').count(),0);
  assert.equal(await p.locator('.flower-modal .modal-actions').count(),0);await p.locator('.flower-modal .modal-close').click();assert.equal(await p.locator('.map-bottom [data-action=start]').getAttribute('data-id'),'1');
  await p.locator('.level-path [data-id="2"]').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('#modal-title').innerText(),'梅');await p.keyboard.press('Escape');assert.equal(await p.locator('.modal').count(),0);assert.equal(await p.locator('.level-path [data-id="2"]').evaluate(n=>n===document.activeElement),true);
  assert.deepEqual((await saved(p)).inventory,initial.inventory);await p.locator('.level-path [data-id="9"]').click();assert.equal(await p.locator('.modal').count(),0);await p.locator('.map-bottom [data-action=start]').click();await idle(p);await p.waitForTimeout(250);
  assert.equal(await p.locator('.tool-tray .tool-button').count(),3);assert.equal(await p.locator('.tool-tray [data-action=hint]').count(),0);assert.equal(await p.locator('.board-actions [data-action=hint]').count(),1);
  const hintLocation=await p.locator('.board-actions .hint-tool').boundingBox(),gridLocation=await p.locator('.board-wrap').boundingBox(),trayLocation=await p.locator('.tool-tray').boundingBox();
  assert.ok(hintLocation.y>=gridLocation.y+gridLocation.height-1&&hintLocation.y+hintLocation.height<=trayLocation.y+1);assert.ok(Math.abs(hintLocation.x+hintLocation.width-gridLocation.x-gridLocation.width)<2);
  assert.equal(await p.locator('.ice-overlay').count(),8);assert.equal(await p.locator('.board-tool').count(),1);assert.equal(await p.locator('.drop-badge').count(),0);assert.equal(await p.locator('.cell:has(.board-tool)>.sweet').count(),0);
  assert.ok(await p.locator('.ice-overlay').first().evaluate(n=>parseInt(getComputedStyle(n).zIndex)>=6&&getComputedStyle(n).backgroundImage.includes('gradient')));
  const shell=await p.locator('.portrait-shell').boundingBox(),board=await p.locator('.board-wrap').boundingBox();await p.locator('.hint-tool').click();assert.deepEqual(await p.locator('.board-wrap').boundingBox(),board);
  await p.screenshot({path:path.join(out,`resume-ice-${width}-${safe}.png`)});
  // Three standalone tools adjacent to a real three-candy swap.
  await p.evaluate(()=>{qaGame.randomDrops=false;qaGame.board=Array.from({length:64},(_,i)=>qaGame.tile((i%8+Math.floor(i/8)*2)%qaGame.config.colors));for(const [i,color]of [[0,0],[1,1],[2,0],[3,0]])qaGame.board[i]=qaGame.tile(color);for(const [at,drop]of [[10,'hammer'],[11,'shuffle'],[4,'moves']])qaGame.board[at]={...qaGame.tile(-3),drop};let seed=34;qaGame.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};});
  await p.locator('.hint-tool').click();assert.equal(await p.locator('.board-tool').count(),3);await p.screenshot({path:path.join(out,`resume-tools-${width}-${safe}.png`)});
  const before=await saved(p);await p.locator('[data-cell="0"]').click();assert.deepEqual((await saved(p)).inventory,before.inventory);await p.locator('[data-cell="1"]').click();await idle(p);
  for(const item of ['hammer','shuffle','moves'])assert.equal((await saved(p)).inventory[item],before.inventory[item]+1);
  assert.deepEqual(await p.evaluate(()=>qaGame.used),{hammer:0,shuffle:0,moves:0});assert.equal(await p.evaluate(()=>qaGame.moves),24);
  const current=await snapshot(p);await leave(p);let record=await saved(p);assert.deepEqual(record.temporary,current);assert.equal(record.active,null);
  assert.equal(await p.locator('.map-navigation [data-action=home]').getAttribute('aria-label'),'主页');assert.equal(await p.locator('[data-action=return-game]').count(),1);
  const nav=await p.locator('.map-navigation').boundingBox();assert.ok(nav.x>=shell.x&&nav.x+nav.width<=shell.x+shell.width+1);await p.screenshot({path:path.join(out,`resume-map-${width}-${safe}.png`)});
  await p.locator('.level-path [data-id="1"]').click();await p.locator('.flower-modal').waitFor();assert.equal(await p.locator('#modal-title').innerText(),'迎春花');await p.locator('.flower-modal .modal-close').click();assert.deepEqual((await saved(p)).temporary,current);
  await p.locator('[data-action=return-game]').click();await idle(p);assert.deepEqual(await snapshot(p),current);
  const stock=(await saved(p)).inventory;await p.evaluate(async key=>{const store=await CandyProfiles(Candy,key);await store.update(p=>Candy.awardPickups(p,qaGame.pickupRun,qaGame.collectedItems));},key);assert.deepEqual((await saved(p)).inventory,stock);
  await p.locator('.tool-button.moves').click();await p.locator('[data-action=use-item]').click();await idle(p);const updated=await snapshot(p);assert.equal(updated.moves,current.moves+5);
  await leave(p,'home');assert.deepEqual((await saved(p)).temporary,updated);await p.reload();await p.locator('.home-page').waitFor();await instrument(p);await map(p);await p.locator('[data-action=return-game]').click();await idle(p);assert.deepEqual(await snapshot(p),updated);assert.deepEqual((await saved(p)).inventory,{...stock,moves:stock.moves-1});
  // A later round replaces the only saved slot and keeps its collectible.
  await leave(p);await p.locator('.level-path [data-id="5"]').click();await p.locator('.flower-modal .modal-close').click();await p.locator('.map-bottom [data-action=start]').click();await idle(p);assert.equal(await p.evaluate(()=>qaGame.config.id),5);
  const next=await snapshot(p);assert.ok(next.board.some(t=>t.special==='star'));await leave(p,'home');const nextSaved=(await saved(p)).temporary;assert.equal(nextSaved.id,5);assert.notEqual(nextSaved.pickupRun,current.pickupRun);
  await p.reload();await p.locator('.home-page').waitFor();await instrument(p);await map(p);await p.locator('[data-action=return-game]').click();await idle(p);assert.deepEqual(await snapshot(p),nextSaved);assert.equal(await p.locator('.cell .character-candy').count(),1);
  await p.evaluate(()=>{qaGame.randomDrops=false;qaGame.board=Array.from({length:64},(_,i)=>qaGame.tile((i%8+Math.floor(i/8)*2)%qaGame.config.colors));for(const [at,color]of [[0,0],[1,1],[2,0],[3,0]])qaGame.board[at]=qaGame.tile(color);qaGame.moves=1;qaGame.config.target=0;});for(const at of [0,1])await p.locator(`[data-cell="${at}"]`).click();await p.locator('.result-modal').waitFor();assert.equal((await saved(p)).temporary,null);
  await p.locator('.result-modal [data-action=flower]').click();await p.locator('.flower-modal').waitFor();assert.equal(await p.locator('.flower-modal [data-action=start]').count(),1);assert.equal(await p.locator('.flower-modal [data-action=result-map]').count(),1);await p.locator('.flower-modal .modal-close').click();
  const concurrent=await p.evaluate(async key=>{
   const g=new Candy.Game(1),first=Candy.Game.restore(g.serialize()),second=Candy.Game.restore(g.serialize());
   first.state=second.state='won';first.bonusComplete=second.bonusComplete=true;first.score=second.score=1000;
   const a=await CandyProfiles(Candy,key),b=await CandyProfiles(Candy,key),before=(await a.read()).profile;
   const results=await Promise.all([a.update(p=>Candy.settle(p,first)),b.update(p=>Candy.settle(p,second))]);
   const after=(await a.read()).profile,awards=results.filter(r=>r.result).map(r=>r.result);
   return {awards:awards.length,delta:after.coins-before.coins,expected:awards[0].coins,streak:after.streak-before.streak};
  },key);assert.equal(concurrent.awards,1);assert.equal(concurrent.delta,concurrent.expected);assert.equal(concurrent.streak,1);
  report.cases.push({width,height,safe,flowerByCompletedNode:true,independentTools:true,adjacentPickup:true,fullBoardRestored:true,refreshRestored:true,singleSlotOverwritten:true,noDuplicateItems:true,finishedClearsSlot:true});await c.close();
 }
 assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: completed-node flower cards, map home/return controls, whole-cell tools and adjacency pickup, top ice slab, full saved round across refresh, overwrite and no duplicate awards.');
 }catch(e){report.error=e.stack;console.error(e.stack);process.exitCode=1;if(p&&!p.isClosed())await p.screenshot({path:path.join(out,'resume-map-failure.png')}).catch(()=>{});}finally{fs.writeFileSync(path.join(out,'resume-map-report.json'),JSON.stringify(report,null,2));await b.close();}})();

