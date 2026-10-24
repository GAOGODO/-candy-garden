const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),F=require('../flowers.js');
const out=path.join(__dirname,'..','.runtime'),report={layouts:[],coaches:[],settlements:[],errors:[]};
const base=process.env.CANDY_URL||'http://127.0.0.1:5197/';
async function context(b,width,height,extra={},motion=false){const c=await b.newContext({viewport:{width,height},reducedMotion:motion?'no-preference':'reduce'});await c.addInitScript(extra=>localStorage.setItem('candy-garden.profile.v1',JSON.stringify({version:1,guide:true,seenSpecials:['row','col','bomb','rainbow','star','ice'],...extra})),extra);return c;}
async function settled(p){await p.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false'&&!document.querySelector('.modal'));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function nearby(p,selector){
 await p.locator('#coach-root:not([hidden])').waitFor();await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const g=await p.evaluate(selector=>{const box=n=>{const r=n.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};const nodes=[...document.querySelectorAll(selector)],targets=nodes.map(box),card=box(document.querySelector('#guide')),shell=box(document.querySelector('.portrait-shell'));const top=Math.min(...targets.map(r=>r.top)),bottom=Math.max(...targets.map(r=>r.bottom));return {card,shell,targets,gap:card.bottom<=top?top-card.bottom:card.top>=bottom?card.top-bottom:-1,board:box(document.querySelector('.board-wrap')),pointer:document.querySelectorAll('.coach-pointer').length,clipped:[...document.querySelectorAll('#guide p,#guide button')].some(n=>n.scrollHeight>n.clientHeight+1||n.scrollWidth>n.clientWidth+1)};},selector);
 assert.ok(g.card.top>=g.shell.top&&g.card.bottom<=g.shell.bottom,'Card within screen');assert.ok(g.card.left>=g.shell.left&&g.card.right<=g.shell.right);assert.ok(g.gap>=8&&g.gap<=25,`Nearby gap ${g.gap}`);assert.equal(g.pointer,1);assert.equal(g.clipped,false);return g;
}
(async()=>{const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});try{
 // Inspect all original photos without altering the assets.
 const gallery=await b.newPage({viewport:{width:1400,height:600}});
 for(let page=0;page<5;page++){
  const list=Array.from({length:10},(_,i)=>F.forLevel(page*10+i+1));
  await gallery.setContent('<style>body{margin:0;background:#faf8fd;font:14px Arial}main{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;padding:8px}article{height:280px;text-align:center}img{width:100%;height:220px;object-fit:contain;background:#eee}p{margin:4px}</style><main>'+list.map(f=>`<article><img src="data:image/jpeg;base64,${fs.readFileSync(path.join(__dirname,'..',f.image)).toString('base64')}"><p>${f.id}. ${f.name}</p><p>${f.scientific}</p></article>`).join('')+'</main>');
  await gallery.locator('img').evaluateAll(ns=>Promise.all(ns.map(n=>n.decode())));await gallery.screenshot({path:path.join(out,`season-photos-${page+1}.png`)});
 }await gallery.close();
 for(const [width,height]of [[390,752],[320,480]]){
  const c=await context(b,width,height,{stars:{1:2,2:1,43:3},lastLevel:9});const p=await c.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(base);await p.locator('.home-page').waitFor();
  assert.equal(await p.locator('.brand>span:last-child').evaluate(n=>n.firstChild.textContent),'糖果消消乐');assert.equal(await p.locator('.section-title h2').innerText(),'闯关选择');assert.equal(await p.locator('.garden-sign').count(),0);assert.equal(await p.locator('.ground-candy').count(),6);
  await p.screenshot({path:path.join(out,`round14-home-${width}.png`)});await p.locator('.journey-preview [data-action=levels]').click();
  assert.equal(await p.locator('.level-node[data-id="1"] small').innerText(),F.forLevel(1).name);assert.equal(await p.locator('.level-node[data-id="3"] small').innerText(),'未知');
  const homePosition=await p.locator('.map-title-row').evaluate(n=>{const title=n.querySelector('h1').getBoundingClientRect(),back=n.querySelector('.map-home').getBoundingClientRect();return back.left>title.right&&Math.abs(back.top-title.top)<8;});assert.equal(homePosition,true);
  await p.screenshot({path:path.join(out,`round14-map-${width}.png`)});await p.locator('.level-node[data-id="9"]').click();await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await settled(p);
  const stats=await p.locator('.status-field').evaluateAll(ns=>ns.map(n=>{const cap=n.querySelector('.status-caption').getBoundingClientRect(),value=n.querySelector('.level-number,b').getBoundingClientRect();return {caption:cap.top,value:value.top,baseline:value.bottom};}));
  assert.ok(stats.every(x=>Math.abs(x.caption-stats[0].caption)<.5),'Captions align');assert.ok(stats.every(x=>Math.abs(x.value-stats[0].value)<.5),'Values align');assert.equal(await p.locator('.tool-tray').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
  await p.screenshot({path:path.join(out,`round14-game-${width}.png`)});await p.locator('.challenge-button').click();
  assert.deepEqual(await p.locator('.modal-actions>button').evaluateAll(ns=>ns.slice(0,2).map(n=>n.textContent.trim())),['进入地图','继续游戏']);
  assert.equal(await p.locator('.modal-actions>button').first().getAttribute('data-action'),'quit');await p.locator('[data-action=quit]').click();await p.locator('.map-page').waitFor();
  report.layouts.push({width,height,stats,mapNames:true});await c.close();
 }
 // Both vertical and horizontal two-candy highlights remain fixed while all three guide steps move nearby.
 for(const [width,height]of [[390,752],[320,480]]){
  const c=await context(b,width,height,{guide:false}),p=await c.newPage();await p.goto(base);await p.locator('.home-page').waitFor();
  await p.evaluate(()=>{const O=Candy.Game;Candy.Game=class extends O{constructor(id){let seed=111;super(id,()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},{randomDrops:false});window.qaGame=this;this.config.target=9999;}};});
  await p.locator('.start-button').click();const a=await nearby(p,'.guide-lit');await p.screenshot({path:path.join(out,`round14-guide-${width}.png`)});
  for(const i of await p.locator('.guide-lit').evaluateAll(ns=>ns.map(n=>Number(n.dataset.cell))))await p.locator(`[data-cell="${i}"]`).click();await p.locator('#guide[data-step="2"]').waitFor();const target=await nearby(p,'.goal-focus');
  await p.locator('[data-action=guide-next]').click();const moves=await nearby(p,'.move-counter');await p.locator('[data-action=guide-next]').click();await settled(p);
  const end=await p.locator('.board-wrap').boundingBox();assert.ok(Math.abs(a.board.top-end.y)<1&&Math.abs(a.board.width-end.width)<1);report.coaches.push({width,height,guideGaps:[a.gap,target.gap,moves.gap],fixedBoard:true});await c.close();
 }
 for(const [type,at]of [['ice',0],['ice',7],['row',56],['rainbow',63]]){
  const c=await context(b,320,480,{lastLevel:9,seenSpecials:['row','col','bomb','rainbow','star','ice'].filter(t=>t!==type)}),p=await c.newPage();await p.goto(base);await p.locator('.home-page').waitFor();
  await p.evaluate(({type,at})=>{const O=Candy.Game;Candy.Game=class extends O{constructor(id){super(id,Math.random,{randomDrops:false});this.ice=new Set(type==='ice'?[at]:[]);if(type!=='ice')this.board[at]=this.tile(type==='rainbow'?-2:0,type);}};},{type,at});
  await p.locator('.start-button').click();const g=await nearby(p,`[data-cell="${at}"]`);await p.screenshot({path:path.join(out,`round14-discovery-${type}-${at}.png`)});report.coaches.push({type,at,gap:g.gap});await c.close();
 }
 // Observe wall-clock buffer, reveal duration, lock and delayed star fills through a real win.
 for(const motion of [true,false]){
  const c=await context(b,390,752,{},motion),p=await c.newPage();await p.goto(base);await p.locator('.home-page').waitFor();
  await p.evaluate(()=>{const O=Candy.Game;Candy.Game=class extends O{constructor(id){super(id,Math.random,{randomDrops:false});window.qaGame=this;}};const animate=Element.prototype.animate;window.qaAnimations=[];Element.prototype.animate=function(frames,options){const a=animate.call(this,frames,options);if(this.matches('.result-modal,.star-color'))qaAnimations.push({type:this.className,at:performance.now(),duration:options.duration});return a;};});
  await p.locator('.start-button').click();await settled(p);await p.evaluate(()=>{qaGame.board=Array.from({length:64},(_,i)=>qaGame.tile((i%8+Math.floor(i/8)*2)%qaGame.config.colors));for(const [i,c]of [[0,0],[1,1],[2,0],[3,0]])qaGame.board[i]=qaGame.tile(c);let seed=34;qaGame.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};qaGame.config.target=0;qaGame.moves=1;window.qaSettledAt=0;const original=Candy.settle;Candy.settle=function(...args){const r=original(...args);if(r)qaSettledAt=performance.now();return r;};});
  for(const i of [0,1])await p.locator(`[data-cell="${i}"]`).click();await p.waitForFunction(()=>qaSettledAt>0);assert.equal(await p.locator('.result-modal').count(),0);assert.equal(await p.locator('#board').getAttribute('aria-busy'),'true');
  await p.locator('.result-modal').waitFor();const shownAt=await p.evaluate(()=>performance.now()-qaSettledAt);assert.ok(shownAt>=990,`Buffer ${shownAt}`);await p.locator('.result-modal[data-entrance=complete]').waitFor();
  const animations=await p.evaluate(()=>qaAnimations);if(motion){const entrance=animations.find(x=>x.type.includes('result-modal')),fill=animations.find(x=>x.type==='star-color');assert.equal(entrance.duration,650);assert.ok(fill.at-entrance.at>=630,'Stars start after reveal');}else assert.equal(animations.length,0);
  report.settlements.push({motion,shownAt,animations});await c.close();
 }
 assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: season photos, home artwork/titles, map names/return position, aligned white HUD/tools, reordered exit actions, nearby guides at corners and delayed gentle settlement.');
}catch(e){report.failure=e.stack;throw e;}finally{fs.writeFileSync(path.join(out,'round14-report.json'),JSON.stringify(report,null,2));await b.close();}})();
