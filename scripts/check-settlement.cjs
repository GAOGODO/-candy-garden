const {openFlower}=require('./browser-actions.cjs');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const out=path.join(__dirname,'..','.runtime'),report={cases:[],errors:[]};
async function idle(p){await p.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false'&&!document.querySelector('.modal'));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function swap(p,pair){for(const i of pair||await p.evaluate(()=>qaGame.hint()))await p.locator(`[data-cell="${i}"]`).click();}
async function saved(p){return p.evaluate(async()=> (await(await CandyProfiles(Candy,'candy-garden.profile.v1')).read()).profile);}
(async()=>{const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});let p;try{
 for(const [width,height,motion] of [[390,752,true],[320,480,false]]){
  const ctx=await b.newContext({viewport:{width,height},reducedMotion:motion?'no-preference':'reduce'});
  await ctx.addInitScript(()=>localStorage.setItem('candy-garden.profile.v1',JSON.stringify({version:1,guide:true,lastLevel:1,coins:0,inventory:{hammer:2,shuffle:1,moves:1},seenSpecials:['row','col','bomb','rainbow','star','ice']})));
  p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(process.env.CANDY_URL||'http://127.0.0.1:5197/');await p.locator('.home-page').waitFor();
  await p.evaluate(()=>{const O=Candy.Game;Candy.Game=class extends O{constructor(id){let seed=111;super(id,()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;});window.qaGame=this;}};});
  await p.locator('.start-button').click();await idle(p);
  assert.equal(await p.locator('#mobile-score-stars').getAttribute('data-stars'),'0');
  assert.equal(await p.locator('.mobile-goal').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(255, 255, 255)');
  assert.equal(await p.locator('.challenge-button').innerText(),'地图');
  const before=await saved(p);
  await p.evaluate(()=>{
   qaGame.randomDrops=false;qaGame.board=Array.from({length:64},(_,i)=>qaGame.tile((i%8+Math.floor(i/8)*2)%qaGame.config.colors));
   for(const [at,color] of [[0,0],[1,1],[2,0],[3,0]])qaGame.board[at]=qaGame.tile(color);
   qaGame.board[63].special='row';qaGame.moves=4;qaGame.config.target=1;qaGame.config.color=0;
   window.qaShots=[];const original=qaGame.nextBonus.bind(qaGame);
   qaGame.nextBonus=function(){const random=this.random;let first=true;
    const targets=this.board.flatMap((t,i)=>t&&t.special!=='star'?[i]:[]),special=targets.find(i=>this.board[i].special);
    this.random=()=>{if(first){first=false;return (targets.indexOf(special===undefined?targets[0]:special)+.1)/targets.length;}return random();};
    const frames=original();this.random=random;if(frames.length)qaShots.push({moves:frames[0].moves,targets:frames[0].targets,count:frames[0].count,target:frames[0].target,special:frames[0].board[frames[0].target].special,effects:frames.filter(f=>f.kind==='clear').flatMap(f=>f.effects.map(e=>e.type)),score:this.score});return frames;
   };
   window.qaGeometry=[];window.qaCombos=[];window.qaWatching=true;
   const watch=()=>{if(!qaWatching)return;const n=document.querySelector('.board-wrap');if(n){const r=n.getBoundingClientRect();qaGeometry.push([r.x,r.y,r.width,r.height]);}
    const combo=document.querySelector('#combo-label.visible');if(combo)qaCombos.push({n:Number(combo.dataset.combo),size:parseFloat(combo.style.fontSize),text:combo.textContent});requestAnimationFrame(watch);};watch();
  });
  await swap(p,[0,1]);await p.waitForFunction(()=>qaShots.length>0);
  assert.equal(await p.locator('.result-modal').count(),0,'No premature result');
  assert.equal(await p.locator('.tool-button').evaluateAll(ns=>ns.every(n=>n.disabled)),true,'Bonus locks tools');
  assert.equal((await saved(p)).coins,before.coins,'No premature reward');
  await p.locator('.challenge-button').click({force:true});assert.equal(await p.locator('.play-page').count(),1,'Navigation cannot interrupt bonus');
  if(motion){
   await p.locator('.bonus-layer').waitFor({timeout:5000});
   const hit=await p.evaluate(()=>{const meteors=[...document.querySelectorAll('.bonus-meteor')];if(meteors.length!==3)throw new Error('Expected all three meteors together');if(meteors.some(n=>n.getAnimations()[0].effect.getTiming().duration!==1440))throw new Error('Meteor flight must last 1440ms');const starts=meteors.map(n=>n.getAnimations()[0].startTime);if(Math.max(...starts)-Math.min(...starts)>32)throw new Error('Meteors start sequentially');const meteor=meteors[0],flight=meteor.getAnimations()[0],time=flight.currentTime;flight.pause();flight.currentTime=1440;
    const head=meteor.querySelector('circle').getBoundingClientRect(),target=document.querySelector(`[data-cell="${qaShots.at(-1).target}"]`).getBoundingClientRect();
    const distance=Math.hypot(head.left+head.width/2-target.left-target.width/2,head.top+head.height/2-target.top-target.height/2);flight.currentTime=time;flight.play();return distance;});
   assert.ok(hit<1,'Meteor head reaches the selected candy center');
  }
  await p.locator('.result-modal').waitFor({timeout:30000});
  const result=await p.evaluate(()=>{qaWatching=false;return {moves:qaGame.moves,used:qaGame.bonusUsed,score:qaGame.score,stars:qaGame.stars,thresholds:qaGame.config.starScores,shots:qaShots,geometry:qaGeometry,combos:qaCombos};});
  assert.equal(result.moves,0);assert.equal(result.used,3);assert.equal(result.shots.length,1);assert.equal(result.shots[0].moves,0);assert.equal(result.shots[0].count,3);assert.equal(new Set(result.shots[0].targets).size,3);assert.ok(result.shots.some(s=>s.special==='row'&&s.effects.includes('row')),'Bonus activates a striped candy');
  assert.equal(result.stars,Math.max(1,(result.score>0?1:0)+result.thresholds.filter(t=>result.score>=t).length));
  assert.equal((await saved(p)).stars[1],result.stars);assert.deepEqual((await saved(p)).inventory,before.inventory);
  assert.equal(await p.locator('#mobile-score').innerText(),result.score.toLocaleString());assert.equal(await p.locator('#mobile-score-stars').getAttribute('data-stars'),String(result.stars));
  const first=result.geometry[0];assert.ok(result.geometry.every(r=>r.every((v,i)=>Math.abs(v-first[i])<.6)),'Board bounds are fixed through bonus');
  assert.ok(result.combos.some(c=>c.n===1&&c.text==='甜蜜暴击 ×1'));
  const byCombo=new Map(result.combos.map(c=>[c.n,c.size]));let entries=[...byCombo].sort((a,b)=>a[0]-b[0]);for(let i=1;i<entries.length;i++)assert.ok(entries[i][1]>=entries[i-1][1],'Combo emphasis grows');
  await p.screenshot({path:path.join(out,`settlement-win-${width}.png`)});
  const rewardBeforeFlower=await saved(p);await openFlower(p);
  assert.equal(await p.locator('#modal-title').innerText(),'迎春花');assert.ok((await p.locator('.flower-story').innerText()).length>25);
  const imageStatus=await p.locator('.flower-photo').evaluate(async n=>{await n.decode();return n.naturalWidth>0;});assert.equal(imageStatus,true);
  const cardBounds=await p.locator('.flower-modal').evaluate(n=>{const r=n.getBoundingClientRect(),s=n.closest('.portrait-shell').getBoundingClientRect();return r.top>=s.top&&r.bottom<=s.bottom&&n.scrollHeight<=n.clientHeight+1;});assert.equal(cardBounds,true,'Flower and story fit without scrolling');
  await p.screenshot({path:path.join(out,`flower-story-${width}.png`)});
  await p.locator('.flower-modal .modal-close').click();assert.equal(await p.locator('.result-modal').count(),1);await openFlower(p);assert.equal((await saved(p)).coins,rewardBeforeFlower.coins,'Reading the story awards no duplicate reward');
  await p.locator('[data-action=result-map]').click();assert.equal(await p.locator('.level-path [data-id="1"] .filled').count(),result.stars);
  await p.locator('.level-path [data-id="1"]').click();await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await idle(p);
  await p.evaluate(()=>{
   qaGame.moves=6;qaGame.config.target=9999;qaGame.score=14900;
   qaGame.randomDrops=false;qaGame.board=Array.from({length:64},(_,i)=>qaGame.tile((i%8+Math.floor(i/8)*2)%qaGame.config.colors));
   for(const [at,color] of [[0,0],[1,1],[2,0],[3,0]])qaGame.board[at]=qaGame.tile(color);
   let seed=34;qaGame.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
   window.qaNextCombos=[];window.qaComboObserver=new MutationObserver(()=>{const n=document.querySelector('#combo-label.visible');if(n)qaNextCombos.push({n:Number(n.dataset.combo),size:parseFloat(n.style.fontSize),text:n.textContent});});qaComboObserver.observe(document.querySelector('#combo-label'),{attributes:true,childList:true});
  });await swap(p,[0,1]);await idle(p);
  assert.equal(await p.locator('#mobile-score').innerText(),'15,980');assert.equal(await p.locator('#mobile-score-stars').getAttribute('data-stars'),'2');
  const growth=await p.evaluate(()=>{qaComboObserver.disconnect();return qaNextCombos;});entries=[...new Map(growth.map(c=>[c.n,c.size]))].sort((a,b)=>a[0]-b[0]);
  assert.deepEqual(entries.map(e=>e[0]),[1,2,3]);assert.ok(entries[0][1]<entries[1][1]&&entries[1][1]<entries[2][1],'Each successive combo has a larger type size');
  assert.equal(await p.locator('#moves').innerText(),'5');assert.equal(await p.locator('.move-counter').evaluate(n=>n.classList.contains('urgent')),false);
  await swap(p);await idle(p);assert.equal(await p.locator('#moves').innerText(),'4');assert.equal(await p.locator('.move-counter').evaluate(n=>n.classList.contains('urgent')),true);assert.ok((await p.locator('#board-instruction').innerText()).includes('只剩 4 步'));
  await p.screenshot({path:path.join(out,`settlement-low-${width}.png`)});
  await p.locator('[data-action=item][data-item=moves]').click();await p.locator('[data-action=use-item]').click();await idle(p);assert.equal(await p.locator('#moves').innerText(),'9');assert.equal(await p.locator('.move-counter').evaluate(n=>n.classList.contains('urgent')),false);
  await p.evaluate(()=>{qaGame.moves=1;qaGame.config.target=9999;});await swap(p);await p.locator('.result-modal').waitFor();assert.equal(await p.evaluate(()=>qaGame.state),'lost');
  const board=await p.locator('#board').innerHTML(),lostScore=await p.locator('#mobile-score').innerText();await p.locator('.result-modal .modal-close').click();
  assert.equal(await p.locator('.modal').count(),0);assert.equal(await p.locator('#board').innerHTML(),board);assert.equal(await p.locator('#mobile-score').innerText(),lostScore);assert.equal(await p.locator('.tool-button').evaluateAll(ns=>ns.every(n=>n.disabled)),true);
  await p.screenshot({path:path.join(out,`settlement-failed-board-${width}.png`)});
  await p.locator('.board-caption [data-action=retry]').click();await idle(p);assert.equal(await p.evaluate(()=>qaGame.state),'playing');
  await p.locator('.exit-button').click();assert.equal(await p.locator('[data-action=quit]').innerText(),'回到花园');await p.locator('[data-action=quit]').click();await p.locator('.home-page').waitFor();assert.equal(await p.locator('.start-button').innerText(),'开始闯关');await p.locator('[data-action=home-select][data-id="2"]').click();assert.equal(await p.locator('.start-button').innerText(),'开始闯关');
  if(!motion){
   await p.locator('.journey-preview [data-action=levels]').click();for(let chapter=0;chapter<4;chapter++)await p.locator('[data-action=chapter][data-delta="1"]').click();
   await p.locator('.level-path [data-id="50"]').click();await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await idle(p);await p.evaluate(()=>{qaGame.moves=1;qaGame.config.target=0;});await swap(p);await p.locator('.result-modal').waitFor();await openFlower(p);
   assert.equal(await p.locator('#modal-title').innerText(),'蜡梅');assert.equal(await p.locator('.flower-modal [data-action=start]').count(),0,'Last flower has no level 51 action');await p.locator('[data-action=result-map]').click();assert.ok((await p.locator('.chapter-pager').innerText()).includes('第 5 章'));
  }
  report.cases.push({width,height,motion,score:result.score,stars:result.stars,shots:result.shots,stableBoard:true,lowMoves:true,failedClose:true,comboSizes:entries});await ctx.close();
 }
 assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: final score stars, simultaneous meteor batch and special activation, locked stable board, zero-step settlement, live low-move warning, failed-board close/retry and requested labels.');
}catch(e){report.ok=false;report.error=e.stack;console.error(e);process.exitCode=1;if(p&&!p.isClosed())await p.screenshot({path:path.join(out,'settlement-failure.png')}).catch(()=>{});}finally{fs.writeFileSync(path.join(out,'settlement-report.json'),JSON.stringify(report,null,2));await b.close();}})();
