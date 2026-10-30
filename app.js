(async () => {
  'use strict';
  const C = Candy, { icon, sweet, tool } = CandyVisuals;
  const app = document.querySelector('#app'), modalRoot = document.querySelector('#modal-root');
  function resizePreview() {
    const scale=window.innerWidth>560?Math.max(.05,Math.min(1,(window.innerWidth-40)/390,(window.innerHeight-40)/720)):1;
    document.documentElement.style.setProperty('--preview-scale',String(scale));
  }
  const previewScale=()=>Number(document.documentElement.style.getPropertyValue('--preview-scale')) || 1;
  // Convert viewport coordinates back into the fixed canvas's CSS pixels.
  function layoutRect(node) {
    const r=node.getBoundingClientRect(),scale=previewScale();
    return {left:r.left/scale,top:r.top/scale,right:r.right/scale,bottom:r.bottom/scale,width:r.width/scale,height:r.height/scale};
  }
  resizePreview();
  const KEY = CandyProfiles.KEY;
  const unlimitedEnergy = C.TEST_UNLIMITED_ENERGY;
  const coachRoot = document.querySelector('#coach-root');
  let coachFrame = 0, homeLevel = null, mapLevel = null, homeGesture = null, hintVisible = false, boardLayout = null, settlingGame = null, comboTimer, albumScroll = 0, albumFocus = 0;
  const itemNames = { hammer: '糖果锤', shuffle: '洗牌', moves: '加 5 步' };
  const typeNames = { color: '目标关', collect: '收集关', ice: '冰块关' };
  const store = await CandyProfiles(C, KEY);
  let record = await store.read(), profile = record.profile, storageOK = store.persistent;
  // Normalize collection data in existing IndexedDB profiles.
  record = await store.update(p=>{C.normalizeCollections(p);delete p.settings.music;});profile=record.profile;
  if (profile.active) {
    record = await store.update(p => { if (p.active) { p.active = null; if(!C.Game.restore(p.temporary))p.streak = 0; } }); profile = record.profile;
  }
  let profilePending = false, gameResetId = profile.resetId;
  let discovery = null, discoveryQueue = [], queuedTypes = new Set(), layoutObserver;
  const candyLessons = {
    row: {name:'横条纹糖',copy:'参与消除时，清除所在的整行。也可以与其他特殊糖果交换组合。',tile:{color:3,special:'row'}},
    col: {name:'竖条纹糖',copy:'参与消除时，清除所在的整列。也可以与其他特殊糖果交换组合。',tile:{color:2,special:'col'}},
    bomb: {name:'炸弹糖',copy:'参与消除时，炸开周围 3×3 区域。与其他特殊糖果组合，范围更大。',tile:{color:4,special:'bomb'}},
    rainbow: {name:'彩虹糖',copy:'与相邻普通糖果交换，清除这种颜色。与特殊糖果交换还能放大效果。',tile:{special:'rainbow'}},
    star: {name:'小熊糖',copy:'消除下方糖果，让小熊糖落到最底部才能收集。锤子和爆炸不能直接收取它。',tile:{special:'star'}},
    ice: {name:'冰块',copy:'冰冻格里的糖果不能交换。消除本格或上下左右相邻的糖果，就能解冻。'}
  };
  let screen = 'home', game = null, chapter = Math.floor((C.resumeLevel(profile) - 1) / 10), selected = null;
  let busy = false, paused = false, hammerMode = false, hintPair = [], guidePair = [], guideStep = 0, guideAdvance = false;
  let pendingStart = null;
  let modalType = null, previousFocus = null, toastTimer, hintTimer, pointer = null, suppressClickUntil = 0, result = null, animationToken = 0;
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => profile.settings.motion && !motionQuery.matches;
  const gravityAnimations = new Set();
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function adopt(next) {
    if (next.revision < record.revision) return;
    record = next; profile = next.profile;
  }
  async function mutate(change) {
    const next = await store.update(change); adopt(next); return next.result;
  }
  function track(event, parameters = {}) {
    return mutate(p => {
      p.events.push({ event, at: new Date().toISOString(), ...parameters });
      p.events = p.events.slice(-300);
    }).catch(() => toast('这次记录未能保存，请稍后重试'));
  }
  function toast(text) {
    const node = document.querySelector('#toast'); clearTimeout(toastTimer); node.textContent = text;
    node.classList.add('show'); toastTimer = setTimeout(() => node.classList.remove('show'), 2600);
  }
  const feedback = window.CandyFeedback?.create({ enabledSound: () => profile.settings.sound, enabledMotion: motion, board: () => document.querySelector('#board') });
  const sound = (kind = 'match', combo = 1) => feedback?.sound(kind, combo);
  const collectionLabels={flowers:'花谱',animals:'动物谱',trees:'树谱'};
  let albumCategory=profile.selectedCollection;
  const collectionEntry=(type,id)=>type==='flowers'?CandyFlowers.forLevel(id):CandyCollections[type][id-1];
  const hasCollection=(type,id)=>(profile.collections[type] || []).includes(id);
  const collectionImage=(entry,cls='flower-photo')=>`<img class="${cls}" src="${esc(entry.image)}" alt="${esc(entry.name)}（${esc(entry.scientific)}）" loading="lazy">`;
  function resetLessons() { discovery = null; discoveryQueue = []; queuedTypes = new Set(); }
  function queueLessons(frames = []) {
    const found = new Set();
    const scan = board => board?.forEach(t => { if (t?.special && candyLessons[t.special]) found.add(t.special); });
    scan(game?.board);
    if (game?.ice.size) found.add('ice');
    for (const frame of frames) { scan(frame.board); frame.created?.forEach(t => found.add(t.type)); }
    for (const type of found) if (candyLessons[type] && !(profile.seenSpecials || []).includes(type) && !queuedTypes.has(type)) {
      queuedTypes.add(type); discoveryQueue.push(type);
    }
  }
  function presentLesson() {
    if (guideStep || busy || paused || modalType || discovery || !game) return false;
    while (discoveryQueue.length) {
      const type = discoveryQueue.shift();
      if (!(profile.seenSpecials || []).includes(type)) { discovery = type; renderGuide(); updateHUD(); drawBoard(); return true; }
    }
    return false;
  }
  async function afterGuidance() {
    if (!game) return;
    if (guideStep || discovery || presentLesson()) return;
    renderGuide(); updateHUD(); drawBoard();
    if (game?.state !== 'playing') await finishGame(); else scheduleHint();
  }
  function fitBoard() {
    if (screen !== 'play') return;
    const section = document.querySelector('.board-section'), wrap = document.querySelector('.board-wrap');
    if (!section || !wrap) return;
    const caption=section.querySelector('.board-caption'), tray=section.querySelector('.tool-tray'), actions=section.querySelector('.board-actions');
    if(caption && tray)caption.style.bottom=`${tray.offsetHeight+(actions?.offsetHeight || 0)+12}px`;
    const layoutKey = [section.clientWidth, section.clientHeight].join(':');
    if (boardLayout?.wrap === wrap && boardLayout.key === layoutKey) return;
    boardLayout = {wrap, key:layoutKey};
    // Floating guidance never participates in the board's measured layout.
    section.style.setProperty('--game-extra', '0px');
    const css = getComputedStyle(section), children = [...section.children].filter(n => n.getClientRects().length && getComputedStyle(n).position !== 'absolute');
    const px = value => parseFloat(value) || 0;
    let space = section.clientHeight - px(css.paddingTop) - px(css.paddingBottom) - px(css.rowGap) * Math.max(0,children.length-1);
    for (const child of children) if (child !== wrap) { const style=getComputedStyle(child); space -= child.offsetHeight + (child.matches('.board-caption,.tool-tray') ? 0 : px(style.marginTop)) + px(style.marginBottom); }
    const size = Math.max(72,Math.floor(Math.min(section.clientWidth-px(css.paddingLeft)-px(css.paddingRight)-8,space)));
    if(actions)actions.style.width=`${size}px`;
    if (wrap.style.width !== `${size}px`) { wrap.style.width = `${size}px`; wrap.style.height = `${size}px`; }

  }
  function observeLayout() {
    layoutObserver?.disconnect();
    for (const selector of ['.portrait-shell','.board-section','#guide']) { const node=document.querySelector(selector); if (node) layoutObserver?.observe(node); }
  }
  function applySettings() { document.documentElement.classList.toggle('reduce-motion', !motion()); if(!motion())for(const animation of gravityAnimations)animation.finish(); syncHeroDemo(); }
  const starIcons = n => [1, 2, 3].map(i => icon('star', i <= n ? 'filled' : 'empty')).join('');
  function resources() {
    C.refreshEnergy(profile);
    return `<div class="resources"><button class="resource energy" data-action="energy" aria-label="${unlimitedEnergy ? '无限体力，测试期间不限次数' : `体力 ${profile.energy}/5`}">${icon('heart')}<b id="energy-value">${unlimitedEnergy ? '∞' : `${profile.energy}<span>/5</span>`}</b></button><button class="resource money" data-action="shop" aria-label="金币 ${profile.coins}，打开道具小铺">${icon('coin')}<b id="coin-value">${profile.coins.toLocaleString()}</b>${icon('plus', 'tiny')}</button></div>`;
  }
  function header() {
    return `<header class="site-header"><div class="brand"><span class="brand-mark">${sweet({ color: 0 })}</span><span>糖果消消乐<small>CANDY GARDEN</small></span></div><nav aria-label="主导航"><button data-action="home" class="${screen === 'home' ? 'active' : ''}">花园首页</button><button data-action="levels" class="${screen === 'levels' ? 'active' : ''}">关卡地图</button></nav><div class="header-tools">${resources()}<button class="icon-button settings-button" data-action="settings" aria-label="设置">${icon('settings')}</button></div></header>`;
  }
  function footer() { return `<footer class="site-footer"><span>${icon('leaf')} 一点点消除，一整天好心情。</span><button data-action="help">玩法帮助 ${icon('help')}</button></footer>`; }
  function gardenArt() {
    const tiles = [0, 0, 0, 4, 2, 3, 1, 5, 3];
    return `<div class="garden-art" aria-hidden="true"><span class="art-star art-star-one">${icon('star')}</span><span class="art-star art-star-two">${icon('star')}</span><span class="art-dot dot-one"></span><span class="art-dot dot-two"></span><div class="candy-mosaic hero-match-board" data-demo-phase="match">${tiles.map((color, i) => `<span class="art-candy art-candy-${i}"><span class="hero-piece" data-color="${color}">${sweet({ color, special: i === 4 ? 'row' : null })}</span></span>`).join('')}<span class="hero-demo-fx">${[0,1,2].map(i=>`<span class="hero-spark-group" style="--spark-column:${i}">${[-1,0,1].map((direction,j)=>`<i style="--spark-dx:${direction*19}px;--spark-dy:${j===1?-27:-16}px;--spark-color:${['#ee8b9e','#efce68','#b79ad5'][j]}"></i>`).join('')}</span>`).join('')}</span></div><span class="art-caption">把小小快乐，连在一起。</span><span class="floating-label">${icon('heart')} 甜度刚刚好</span></div>`;
  }
  let heroDemo;
  function syncHeroDemo(restart = false) {
    const board = document.querySelector('.hero-match-board');
    const moving = !!board && screen === 'home' && motion() && !document.hidden && !modalType;
    if (!restart && heroDemo?.board === board && heroDemo.moving === moving) return;
    heroDemo?.controller.abort();
    heroDemo = null;
    if (!board) return;
    const controller = new AbortController(), signal = controller.signal, animations = new Set();
    heroDemo = { board, moving, controller };
    signal.addEventListener('abort', () => animations.forEach(a => a.cancel()), { once: true });
    const pieces = [...board.querySelectorAll('.hero-piece')];
    const paint = (index,color) => { pieces[index].innerHTML=sweet({color,special:index===4?'row':null});pieces[index].dataset.color=String(color); };
    const paintBoard = colors => colors.forEach((color,i)=>paint(i,color));
    const phase = value => { board.dataset.demoPhase=value; };
    const pause = ms => new Promise(resolve => {
      if (signal.aborted) return resolve(false);
      const end = () => { clearTimeout(timer);signal.removeEventListener('abort',end);resolve(!signal.aborted); };
      const timer=setTimeout(end,ms);signal.addEventListener('abort',end,{once:true});
    });
    const animate = (nodes,frames,options) => {
      const list=nodes.map((node,i)=>{const a=node.animate(typeof frames==='function'?frames(i):frames,{duration:420,easing:'cubic-bezier(.16,1,.3,1)',fill:'forwards',...options});animations.add(a);return a;});
      return { list, done:Promise.allSettled(list.map(a=>a.finished)), cancel:()=>list.forEach(a=>{a.cancel();animations.delete(a);}) };
    };
    const stillHere = () => !signal.aborted && board.isConnected;
    if (!moving) { paintBoard([0,0,0,4,2,3,1,5,3]);phase('match');return; }
    (async()=>{
      const initial=[0,0,3,4,2,0,1,5,3];
      while(stillHere()) {
        paintBoard(initial);phase('ready');
        if(!await pause(1100))return;
        phase('swap');
        const distance=pieces[5].parentElement.offsetTop-pieces[2].parentElement.offsetTop;
        const swap=animate([pieces[2],pieces[5]],i=>[
          {transform:'translate(0,0)'},
          {transform:`translate(${i? -7:7}px,${(i?-1:1)*distance*.5}px) scale(.95)`,offset:.5},
          {transform:`translate(0,${(i?-1:1)*distance}px)`}
        ],{duration:520,easing:'cubic-bezier(.45,0,.2,1)'});
        await swap.done;if(!stillHere())return;
        paint(2,0);paint(5,3);swap.cancel();phase('match');
        if(!await pause(650))return;
        phase('clear');
        const clear=animate(pieces.slice(0,3),[{transform:'scale(1)',opacity:1},{transform:'scale(1.1)',opacity:1,offset:.3},{transform:'scale(.25)',opacity:0}],{duration:280});
        const sparks=animate([...board.querySelectorAll('.hero-spark-group i')],[{transform:'translate(0,0) scale(.6)',opacity:0},{opacity:1,offset:.2},{transform:'translate(var(--spark-dx),var(--spark-dy)) scale(.2)',opacity:0}],{duration:480});
        await clear.done;if(!stillHere())return;
        [1,5,0].forEach((color,i)=>paint(i,color));
        const refill=animate(pieces.slice(0,3),[{transform:'translateY(-30px) scale(.92)',opacity:0},{transform:'translateY(0) scale(1)',opacity:1}],{duration:460});
        clear.cancel();phase('refill');
        await refill.done;if(!stillHere())return;
        refill.cancel();sparks.cancel();phase('settled');
        if(!await pause(2600))return;
        phase('reset');
        const fade=animate([pieces[0],pieces[1],pieces[2],pieces[5]],[{opacity:1},{opacity:0}],{duration:180});
        await fade.done;if(!stillHere())return;
        paintBoard(initial);
        const restore=animate([pieces[0],pieces[1],pieces[2],pieces[5]],[{opacity:0},{opacity:1}],{duration:240});
        fade.cancel();await restore.done;if(!stillHere())return;restore.cancel();
      }
    })().catch(()=>{
      if(stillHere()){animations.forEach(a=>a.cancel());paintBoard([0,0,0,4,2,3,1,5,3]);phase('match');}
    });
  }
  function dailyCard() {
    const claimed = profile.dailyDate === C.dateKey(Date.now());
    return `<button class="daily-checkin ${claimed ? 'claimed' : ''}" data-action="daily" aria-label="${claimed ? '今日签到奖励已领取，查看签到' : '每日签到，领取今日奖励'}"><span class="daily-checkin-icon">${icon('gift')}</span><span class="daily-checkin-label">${claimed ? '已领取' : '签到'}</span></button>`;
  }
  function collectionChoices() {
    const category=profile.selectedCollection;
    return `<div class="home-collection-controls"><details class="collection-picker"><summary aria-label="图谱选择，当前${collectionLabels[category]}"><span class="collection-picker-title">图谱选择</span> <b>${collectionLabels[category]}</b>${icon('arrow','collection-chevron')}</summary><div class="collection-menu"><div class="collection-options" role="group" aria-label="选择下一局图谱">${C.collectionTypes.map(type=>`<button data-action="quick-collection" data-category="${type}" aria-pressed="${category===type}">${collectionLabels[type]}${category===type?icon('check'):''}</button>`).join('')}</div><button class="collection-browse" data-action="flower-album">查看收藏 ${icon('arrow')}</button></div></details></div>`;
  }
  function home() {
    const resume = C.canEnterLevel(profile, homeLevel) ? homeLevel : C.resumeLevel(profile), current = C.levelConfig(resume);
    const saved=C.Game.restore(profile.temporary),continuing=saved?.config.id===resume;
    const beginning = Math.min(46, Math.max(1, resume - 2));
    return `<div class="page home-page">${header()}<main><section class="welcome-panel"><div class="welcome-copy">${collectionChoices()}<div class="hero-artwork"><div class="hero-scene"><span class="little-flower" aria-hidden="true">${icon('leaf')}</span>${gardenArt()}<span class="ground-candies" aria-hidden="true">${[
      [0,3,8,15,-22],[1,23,16,11,22],[2,42,7,10,-35],[3,53,18,12,15],[0,72,10,14,-18],[5,80,16,11,29]
    ].map(([color,x,y,size,angle])=>`<span class="ground-candy" style="--scatter-x:${x}%;--scatter-y:${y}px;--scatter-size:${size}px;--scatter-angle:${angle}deg">${sweet({color})}</span>`).join('')}</span></div></div>${dailyCard()}</div></section><section class="journey-preview"><div class="section-title"><h2>闯关选择</h2><button class="text-button" data-action="levels">查看全部 50 关 ${icon('arrow')}</button></div><div class="chapter-preview"><div class="home-level-picker"><button class="level-step" data-action="home-step" data-delta="-1" aria-label="选择上一关" ${resume===1?'disabled':''}>${icon('back')}</button><div class="mini-trail" aria-label="左右滑动选择关卡">${Array.from({length:5},(_,i)=>levelNode(beginning+i,true)).join('')}</div><button class="level-step" data-action="home-step" data-delta="1" aria-label="选择下一关" ${!C.canEnterLevel(profile,resume+1)?'disabled':''}>${icon('arrow')}</button></div></div></section><div class="home-action"><button class="button primary start-button" data-action="${continuing?'return-game':'start'}" data-id="${resume}">${continuing?'继续闯关':'开始闯关'}</button><span class="start-note">第 ${resume} 关 · ${current.chapter} <i></i> ${current.difficulty}</span></div></main>${footer()}</div>`;
  }
  function levelNode(id, mini = false) {
    const locked = !C.canEnterLevel(profile, id), current = id === (mini ? C.canEnterLevel(profile,homeLevel) ? homeLevel : C.resumeLevel(profile) : mapSelection()), stars = profile.stars[id] || 0;
    return `<button class="level-node ${locked ? 'locked' : current ? 'current' : stars ? 'complete' : 'unplayed'} ${mini ? 'mini' : ''}" data-action="${mini?'home-select':'level'}" data-id="${id}" aria-label="第 ${id} 关，${locked ? '未解锁' : stars ? `${stars} 星` : '可挑战'}" aria-disabled="${locked&&(mini||!stars)}" aria-pressed="${current}"><span class="node-circle">${mini?id:stars?`<img class="node-photo" src="${esc(collectionEntry(profile.selectedCollection,id).image)}" alt="" loading="lazy">`:'<span class="node-unknown" aria-hidden="true">?</span>'}${locked&&mini ? `<span class="node-lock">${icon('lock')}</span>` : ''}</span>${mini?'':`<span class="node-level-label">第 ${id} 关</span>`}<span class="node-stars">${starIcons(stars)}</span></button>`;
  }
  function chooseHomeLevel(id) {
    if (!C.canEnterLevel(profile,id)) return;
    homeLevel=id; render();
    document.querySelector('.mini.current')?.focus({preventScroll:true});
  }
  function mapSelection() {
    const preferred=C.canEnterLevel(profile,mapLevel)?mapLevel:C.resumeLevel(profile);
    if(Math.floor((preferred-1)/10)===chapter)return preferred;
    const beginning=chapter*10+1;
    return Array.from({length:10},(_,i)=>beginning+i).find(id=>C.canEnterLevel(profile,id)) || beginning;
  }
  function chooseMapLevel(id) {
    if(!C.canEnterLevel(profile,id))return;
    mapLevel=id;render();
    document.querySelector(`.level-path [data-id="${id}"]`)?.focus({preventScroll:true});
  }
  function collectedFlowerCount() { return profile.collections.flowers.length; }
  function levels() {
    const beginning = chapter * 10 + 1, info = C.chapterInfo(chapter), resume = mapSelection();
    return `<div class="page map-page">${header()}<main><div class="map-heading"><div class="map-title-row"><div class="map-title-main"><h1>${C.chapters[chapter]}</h1><button class="flower-collection" data-action="flower-album" aria-label="查看${collectionLabels[profile.selectedCollection]}，已收集${profile.collections[profile.selectedCollection].length}张"><span>图谱</span></button></div><div class="map-navigation play-navigation" role="group" aria-label="地图导航"><button class="icon-button map-home" data-action="home" aria-label="主页">${icon('home')}</button>${C.Game.restore(profile.temporary)&&C.canEnterLevel(profile,profile.temporary.id)?`<button class="challenge-button" data-action="return-game">${icon('undo')}<span>返回游戏</span></button>`:''}</div></div><p class="chapter-description">${info.description}</p><div class="chapter-pager"><button class="icon-button" data-action="chapter" data-delta="-1" ${chapter===0?'disabled':''} aria-label="上一章">${icon('back')}</button><span>第 ${chapter+1} 章 / 共 5 章</span><button class="icon-button" data-action="chapter" data-delta="1" ${chapter===4?'disabled':''} aria-label="下一章">${icon('arrow')}</button></div></div><section class="map-canvas" aria-label="关卡路径"><div class="map-decoration left">${sweet({color:chapter%6})}</div><div class="map-decoration right">${sweet({color:(chapter+3)%6})}</div><div class="path-line" aria-hidden="true"></div><div class="level-path">${Array.from({length:10},(_,i)=>levelNode(beginning+i)).join('')}</div></section><div class="map-bottom"><button class="button primary" data-action="start" data-id="${resume}" ${C.canEnterLevel(profile,resume)?'':'disabled'}>挑战第 ${resume} 关</button></div></main>${footer()}</div>`;
  }
  function targetVisual(config) { return config.type === 'color' ? sweet({ color: config.color }) : config.type === 'collect' ? sweet({ special: 'star' }) : `<span class="ice-symbol">${icon('ice')}</span>`; }
  function targetText(config) { return config.type === 'color' ? `收集${C.names[config.color]}` : config.type === 'collect' ? '让小熊糖落到最底部' : '消除冰块或其相邻糖果'; }
  function play() {
    const cfg = game.config;
    return `<div class="page play-page">${header()}<main class="game-layout"><aside class="game-sidebar"><button class="text-button" data-action="pause">${icon('back')} 返回地图</button><div class="level-title"><span class="level-flower">${icon('leaf')}</span><h1>第 ${cfg.id} 关</h1><p>${cfg.chapter} <span>· ${cfg.difficulty}</span></p></div><div class="goal-panel"><h2>本关小目标</h2><div class="goal-detail">${targetVisual(cfg)}<div><b id="goal-remaining">${cfg.target}</b><span>${cfg.type === 'color' ? C.names[cfg.color] : cfg.type === 'collect' ? '个小熊糖' : '块冰块'}</span></div><span id="goal-complete" hidden>${icon('check')}</span></div><div class="goal-track"><span id="goal-fill" style="transform:scaleX(0)"></span></div><p>${targetText(cfg)}</p></div><div class="score-panel"><span>本局得分</span><strong id="score">0</strong><div class="score-stars" id="score-stars">${starIcons(0)}</div></div><p class="sidebar-note">${icon('heart')} 慢慢想，好运会在下一步。</p></aside><section class="board-section"><div class="board-top"><div class="inline-goal" role="region" aria-label="本关目标"><span class="goal-focus">${targetVisual(cfg)}<span id="mobile-target">${cfg.target}</span></span><div class="inline-goal-copy"><span>目标</span><p class="inline-goal-text">${targetText(cfg)}</p></div></div><div class="play-navigation" role="group" aria-label="对局导航"><button class="icon-button exit-button" data-action="home" aria-label="返回首页">${icon('home')}</button><button class="challenge-button" data-action="exit" aria-label="地图，打开选关页">${icon('flag')}<span>地图</span></button></div></div><div class="mobile-goal" aria-label="对局信息"><div class="status-field board-chapter level-return"><span class="status-caption">关数</span><span class="level-return-label">第 <b class="level-number">${cfg.id}</b> 关</span></div><div class="status-field move-counter"><span class="status-caption">剩余步数</span><b id="moves">${game.moves}</b></div><div class="status-field mobile-score"><span class="status-caption">得分</span><b id="mobile-score">0</b><div class="mobile-score-stars" id="mobile-score-stars" role="img" aria-label="当前分数星级">${starIcons(0)}</div></div></div><div id="guide" class="guide" role="region" aria-label="游戏指引" hidden></div><div class="board-wrap"><div class="hint-slot" id="hint-slot" hidden><div class="hint-bubble" role="status">交换这两颗糖果，试试看${icon('arrow','hint-pointer')}</div></div><div class="board" id="board" role="group" aria-label="8 行 8 列糖果棋盘"></div><div class="combo-label" id="combo-label" aria-live="polite"></div></div><div class="board-actions"><span class="board-help">点击两颗相邻糖果，或轻轻滑动交换</span><button class="text-button hint-tool" data-action="hint" aria-label="提示可交换的糖果">${icon('hint')}<span>提示</span></button></div><div class="board-caption" hidden><span id="board-instruction"></span></div><div class="tool-tray"><span class="tool-tray-label">甜蜜小帮手</span>${Object.keys(C.prices).map(item => `<button class="tool-button ${item}" data-action="item" data-item="${item}" aria-label="${itemNames[item]}，库存 ${profile.inventory[item]}"><span class="tool-icon">${tool(item)}</span><span class="tool-name">${itemNames[item]}</span><b aria-live="polite" id="stock-${item}">${profile.inventory[item]}</b></button>`).join('')}</div></section><aside class="game-tips"><div class="tip-heading">${icon('hint')} 一点小灵感</div><h2>连得越多，<br>惊喜越大。</h2><div class="special-example">${sweet({ color: 0, special: 'row' })}<span><b>4 颗连成线</b><small>条纹糖，消除一整行或列</small></span></div><div class="special-example">${sweet({ color: 4, special: 'bomb' })}<span><b>糖果拐个弯</b><small>L / T 形，变成小炸弹</small></span></div><div class="special-example">${sweet({ special: 'rainbow' })}<span><b>5 颗连成线</b><small>彩虹糖，收集一整种颜色</small></span></div><button class="text-button" data-action="help">查看完整玩法 ${icon('arrow')}</button><div class="quiet-candy" aria-hidden="true">${sweet({ color: 3 })}</div></aside></main></div>`;
  }
  function render() {
    app.innerHTML = screen === 'home' ? home() : screen === 'levels' ? levels() : play();
    if (screen === 'play') { drawBoard(); updateHUD(); renderGuide(); fitBoard(); }
    applySettings(); observeLayout(); scheduleCoach();
  }
  function updateHUD(frame = null) {
    if (!game || screen !== 'play') return;
   
    const review=document.querySelector('.hint-tool'),help=document.querySelector('.board-help'),settled=!!game.settled;
    if(review){review.dataset.action=settled?'review-result':'hint';review.querySelector('span').textContent=settled?'查看结算':'提示';review.setAttribute('aria-label',settled?'查看本关结算':'提示可交换的糖果');if(settled)review.disabled=busy;}
    if(help)help.textContent=settled?'本关已结束，最终棋盘已保留':game.state==='won'&&busy?'':'点击两颗相邻糖果，或轻轻滑动交换';
    const tray=document.querySelector('.tool-tray'),showPostgame=settled&&['won','lost'].includes(game.state)&&!busy,showNext=showPostgame&&game.state==='won';
    document.querySelector('.play-page')?.classList.toggle('completed-focus',showNext);
    if(tray) {
      const wasShown=tray.classList.contains('has-postgame');
      if(showPostgame&&!tray.querySelector('.postgame-continue')) {
        const continuation=document.createElement('div');continuation.className='postgame-continue';
        continuation.innerHTML=game.state==='lost'?`<button class="button primary full" data-action="retry">再试一次 ${icon('undo')}</button>`:game.config.id<50?`<button class="button primary full" data-action="start" data-id="${game.config.id+1}" aria-label="下一关，第${game.config.id+1}关">下一关 ${icon('arrow')}</button>`:`<button class="button primary full" data-action="result-map">返回关卡地图 ${icon('flag')}</button>`;
        tray.append(continuation);
      }
      tray.classList.toggle('has-postgame',showPostgame);
      if(showPostgame&&!wasShown&&motion())tray.querySelector('.postgame-continue')?.animate([{transform:'translateY(8px)'},{transform:'translateY(0)'}],{duration:180,easing:'cubic-bezier(.16,1,.3,1)'});
    }
    const cfg = game.config, score = frame?.score ?? game.score, moves = frame?.moves ?? game.moves, progress = frame?.progress ?? game.progress;
    const remaining = Math.max(0, cfg.target - progress);
    for (const id of ['goal-remaining', 'mobile-target']) { const n = document.getElementById(id); if (n) n.textContent = remaining; }
    for (const id of ['score', 'mobile-score']) { const n = document.getElementById(id); if (n) n.textContent = score.toLocaleString(); }
    document.getElementById('moves').textContent = moves;
    document.getElementById('mobile-target').classList.toggle('long-value',String(remaining).length>3);
    document.getElementById('mobile-score').classList.toggle('compact-value',score.toLocaleString().length>3);
    document.getElementById('mobile-score').classList.toggle('long-value',score.toLocaleString().length>7);
    document.querySelector('.move-counter').classList.toggle('urgent', game.state === 'playing' && moves > 0 && moves < 5);
    document.getElementById('goal-fill').style.transform = `scaleX(${Math.min(1, progress / cfg.target)})`;
    document.getElementById('goal-complete').hidden = remaining > 0;
    document.getElementById('score-stars').innerHTML = starIcons(game.stars);
    const rating=document.getElementById('mobile-score-stars'), earned=game.state==='won' && game.bonusComplete && !busy;
    const count=game.state==='lost'?0:Math.max(earned?1:0,C.scoreStars(score,cfg));
    rating.innerHTML=`<small>${earned?'达成':game.state==='lost'?'未通关':'当前'}</small>${starIcons(count)}`;
    rating.dataset.stars=String(count);
    rating.setAttribute('aria-label',`${game.state==='lost'?'未通关，不获星级':`当前 ${count} 星`}，得分 ${score}`);
    rating.title=`完成目标保底 1 星；本关 2 / 3 星：${cfg.starScores.join(' / ')} 分。`;
    const instruction=document.querySelector('#board-instruction');
    if(instruction) {
      const message=hammerMode?`${tool('hammer')} 点击要敲掉的糖果 · <button class="inline-cancel" data-action="cancel-hammer">取消</button>`:game.state==='lost'?(showPostgame?'':'本局已结束'):'';
      if(instruction.dataset.message!==message) {instruction.innerHTML=message;instruction.dataset.message=message;}
      instruction.closest('.board-caption').hidden=!message;
      instruction.setAttribute('role','status');
    }
    const hint=document.querySelector('[data-action="hint"]');
    if(hint) hint.disabled=busy || paused || !!guideStep || !!discovery || hammerMode || game.state!=='playing';
    for (const item of Object.keys(C.prices)) {
      const button = document.querySelector(`.tool-button[data-item="${item}"]`);
      button.disabled = busy || paused || !!guideStep || !!discovery || game.state !== 'playing';
      button.classList.toggle('animation-locked', busy);
      button.classList.toggle('selected', item === 'hammer' && hammerMode);
      button.classList.toggle('needs-purchase', !profile.inventory[item]);
      button.setAttribute('aria-label', `${itemNames[item]}，库存 ${profile.inventory[item]}${item==='hammer' && hammerMode?'，请选择目标糖果':''}`);
      document.getElementById(`stock-${item}`).textContent = profile.inventory[item];
    }
    const b = document.querySelector('#board'); b?.setAttribute('aria-busy', String(busy));
  }
  function drawBoard(frame = null) {
    const board = frame?.board || game.board, ice = new Set(frame?.ice || [...game.ice]);
    const removed = new Set(frame?.removed || []);
    const container = document.querySelector('#board'); if (!container) return;
    container.dataset.phase = frame?.kind || 'idle';
    container.dataset.stage=frame?.stageIndex ?? '';container.dataset.trigger=frame?.triggerType || '';container.dataset.activatedAt=frame?.activatedAt ?? '';
    const focused = document.activeElement?.dataset.cell;
    container.innerHTML = board.map((tile, i) => {
      const label = tile?.drop ? itemNames[tile.drop] : tile?.special === 'star' ? '小熊糖' : tile?.special === 'rainbow' ? '彩虹糖' : `${C.names[tile?.color] || '糖果'}${{ row: '，横向条纹', col: '，纵向条纹', bomb: '，炸弹' }[tile?.special] || ''}`;
      const pickup=tile?.drop && itemNames[tile.drop]?tile.drop:null;
      const disabled = !!discovery || !!guideStep && (guideStep !== 1 || !guidePair.includes(i));
      return `<button class="cell ${selected === i ? 'selected' : ''} ${ice.has(i) ? 'frozen' : ''} ${removed.has(i) ? 'popping' : ''} ${frame?.kind === 'fall' ? 'falling' : ''} ${hintPair.includes(i) ? 'hinted' : ''} ${guideStep === 1 ? guidePair.includes(i) ? 'guide-lit' : 'guide-dim' : ''}" data-cell="${i}" data-tile-id="${tile?.id || ''}" aria-label="第 ${Math.floor(i / 8) + 1} 行第 ${i % 8 + 1} 列，${label}${pickup?'，独立道具格，相邻消除或命中后加入库存':""}${ice.has(i) ? '，冰冻' : ''}" aria-pressed="${selected === i}" ${disabled ? 'aria-disabled="true" tabindex="-1"' : guideStep === 1 ? 'aria-describedby="guide-copy"' : ''}>${pickup?`<span class="board-tool" data-drop="${pickup}" aria-hidden="true">${tool(pickup)}</span>`:sweet(tile)}${ice.has(i) ? `<span class="ice-overlay" aria-hidden="true"></span>` : ''}</button>`;
    }).join('');
    renderHint(); scheduleCoach();
    if (focused !== undefined && container.contains(document.activeElement) === false && document.activeElement === document.body) container.querySelector(`[data-cell="${focused}"]`)?.focus({ preventScroll: true });
  }
  function scheduleHint() {
    clearTimeout(hintTimer);
    if (!game || screen !== 'play' || game.state !== 'playing' || paused || guideStep || discovery) return;
    hintTimer = setTimeout(() => { if (!busy && !modalType && !hammerMode) showHint(false); }, 6500);
  }
  function showHint(announce = true) {
    if (!game || busy || paused || guideStep || discovery || game.state !== 'playing') return;
    hintPair = game.hint() || []; hintVisible=announce; drawBoard();
  }
  function renderHint() {
    const slot=document.querySelector('#hint-slot'), wrap=document.querySelector('.board-wrap');
    if (!slot || !wrap) return;
    slot.hidden=!hintVisible || hintPair.length!==2 || !!modalType || busy || !!guideStep || !!discovery;
    if(slot.hidden) return;
    positionHint();
  }
  function positionHint() {
    const slot=document.querySelector('#hint-slot');if(!slot || slot.hidden)return;
    const bubble=slot.querySelector('.hint-bubble'),board=document.querySelector('#board'),a=board.querySelector(`[data-cell="${hintPair[0]}"]`),b=board.querySelector(`[data-cell="${hintPair[1]}"]`);
    if(!a || !b)return;
    const ra=layoutRect(a),rb=layoutRect(b),rs=layoutRect(slot);
    const center=(ra.left+ra.width/2+rb.left+rb.width/2)/2-rs.left;
    const top=Math.min(ra.top,rb.top)-rs.top,bottom=Math.max(ra.bottom,rb.bottom)-rs.top;
    const above=top-bubble.offsetHeight-10>=4;
    slot.dataset.edge=above?'top':'bottom';
    const left=Math.max(4,Math.min(rs.width-bubble.offsetWidth-4,center-bubble.offsetWidth/2));
    bubble.style.left=`${left}px`;bubble.style.top=`${Math.max(4,Math.min(rs.height-bubble.offsetHeight-4,above?top-bubble.offsetHeight-10:bottom+10))}px`;
    bubble.style.setProperty('--hint-point',`${Math.max(12,Math.min(bubble.offsetWidth-12,center-left))}px`);
  }
  function cancelHammer() {
    hammerMode=false;
    document.querySelector('#board-instruction').innerHTML='';
    updateHUD(); scheduleHint();
  }
  async function begin(id, replayGuide = false, confirmed = false) {
    if (!confirmed) {
      if (!C.canEnterLevel(profile,id)) {toast('先完成前面的关卡，就能解锁这里');return;}
      pendingStart={id,replayGuide};showModal('level-goal',pendingStart);return;
    }
    const admission=await mutate(p=>{C.refreshEnergy(p);if(!C.canEnterLevel(p,id))return 'locked';if(p.energy<1)return 'energy';return C.enterLevel(p,id)?'entered':'locked';});
    if(admission!=='entered'){closeModal();refreshResources();if(admission==='energy')showModal('energy');else toast('先完成前面的关卡，就能解锁这里');return;}
    resetLessons(); feedback?.clear();
    clearTimeout(hintTimer); animationToken++; busy = false; paused = false; hammerMode = false; guideAdvance = false;
    selected = null; hintPair = []; result = null;
    homeLevel = null; hintVisible = false; game = new C.Game(id);
    game.collection=profile.selectedCollection;
    gameResetId = profile.resetId; screen = 'play'; closeModal();
    guideStep = id === 1 && (replayGuide || !profile.guide) ? 1 : 0; guidePair = guideStep ? game.hint() : [];
    track('level_start', { level_id: id, level_type: game.config.type, energy: profile.energy });
    if (guideStep) track('guide_step', { step: 1, skipped: false });
    queueLessons(); render(); presentLesson(); app.scrollTop = 0; scheduleHint();
  }
  function scheduleCoach() {
    cancelAnimationFrame(coachFrame);
    coachFrame = requestAnimationFrame(syncCoach);
  }
  function syncCoach() {
    fitBoard();
    positionHint();
    const node = document.querySelector('#guide');
    coachRoot.hidden = screen !== 'play' || (!guideStep && !discovery) || !!modalType || !node || node.hidden;
    if (coachRoot.hidden) { coachRoot.innerHTML = ''; return; }
    const shell = layoutRect(document.querySelector('.portrait-shell'));
    const section=layoutRect(node.offsetParent);
    const box = element => {
      const r = layoutRect(element);
      return { x: r.left - shell.left, y: r.top - shell.top, w: r.width, h: r.height };
    };
    const index = discovery === 'ice' ? [...game.ice][0] : game?.board.findIndex(t => t?.special === discovery);
    const selectors = discovery ? [index >= 0 ? `[data-cell="${index}"]` : '.guide-preview'] : guideStep === 1 ? guidePair.map(i => `[data-cell="${i}"]`) : guideStep === 2 ? ['.goal-focus'] : ['.move-counter'];
    const targets = selectors.map(s => document.querySelector(s)).filter(Boolean).map(box);
    if (!targets.length) { coachRoot.hidden = true; return; }
    const bounds={left:Math.min(...targets.map(r=>r.x)),right:Math.max(...targets.map(r=>r.x+r.w)),top:Math.min(...targets.map(r=>r.y)),bottom:Math.max(...targets.map(r=>r.y+r.h))};
    const width=Math.min(352,shell.width-24), center=(bounds.left+bounds.right)/2;
    node.style.width=`${width}px`;node.style.right='auto';node.style.maxHeight=`${shell.height-24}px`;
    const height=layoutRect(node).height, gap=16;
    const above=bounds.top-height-gap>=12, below=bounds.bottom+height+gap<=shell.height-12;
    const placeAbove=above || !below && bounds.top>shell.height-bounds.bottom;
    const left=Math.max(12,Math.min(shell.width-width-12,center-width/2));
    const top=Math.max(12,Math.min(shell.height-height-12,placeAbove?bounds.top-height-gap:bounds.bottom+gap));
    node.style.left=`${shell.left+left-section.left}px`;node.style.top=`${shell.top+top-section.top}px`;
    node.dataset.placement=placeAbove?'above':'below';
    const card = box(node);
    const pointerX=Math.max(card.x+18,Math.min(card.x+card.w-18,center));
    const pointerFrom=placeAbove?card.y+card.h:card.y, pointerTo=placeAbove?bounds.top-6:bounds.bottom+6;
    const pointer=`<path class="coach-pointer" d="M${pointerX} ${pointerFrom} L${center} ${pointerTo}" marker-end="url(#coach-pointer-head)"/>`;
    const hole = (r, pad = 5) => `<rect x="${r.x-pad}" y="${r.y-pad}" width="${r.w+pad*2}" height="${r.h+pad*2}" rx="12"/>`;
    const rings = targets.map(r => `<rect class="coach-ring" x="${r.x-3}" y="${r.y-3}" width="${r.w+6}" height="${r.h+6}" rx="11"/>`).join('');
    let arrow = '';
    if (guideStep === 1 && targets.length === 2) {
      const [a,b] = targets; let x = (a.x+a.w/2+b.x+b.w/2)/2, y = (a.y+a.h/2+b.y+b.h/2)/2;
      const angle = Math.atan2(b.y+b.h/2-a.y-a.h/2,b.x+b.w/2-a.x-a.w/2)*180/Math.PI;
      const radians = angle * Math.PI / 180, offset = Math.max(a.w,a.h)/2 + 17;
      const nx = Math.sin(radians)*offset, ny = -Math.cos(radians)*offset;
      const horizontal = Math.abs(nx) < Math.abs(ny), aw = horizontal ? 40 : 26, ah = horizontal ? 26 : 40;
      const clashes = (cx,cy) => cx+aw/2>card.x && cx-aw/2<card.x+card.w && cy+ah/2>card.y && cy-ah/2<card.y+card.h;
      const direction = x+nx > shell.width-24 || x+nx < 24 || y+ny < 24 || clashes(x+nx,y+ny) ? -1 : 1;
      x += nx*direction; y += ny*direction;
      arrow = `<g class="coach-arrow" transform="translate(${x} ${y}) rotate(${angle})"><rect x="-20" y="-13" width="40" height="26" rx="10"/><path d="M-12 -4H12m-5 -4 5 4-5 4M12 5H-12m5 -4-5 4 5 4"/></g>`;
    }
    coachRoot.dataset.step = discovery ? 'discovery' : guideStep;
    coachRoot.innerHTML = `<svg class="coach-spotlight" width="100%" height="100%" viewBox="0 0 ${shell.width} ${shell.height}" xmlns="http://www.w3.org/2000/svg"><defs><marker id="coach-pointer-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="#fff7cd"/></marker><mask id="coach-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${shell.width}" height="${shell.height}"><rect width="${shell.width}" height="${shell.height}" fill="white"/><g fill="black">${targets.map(r => hole(r)).join('')}${hole(card,6)}</g></mask></defs><rect width="${shell.width}" height="${shell.height}" fill="#271c3b" fill-opacity=".72" mask="url(#coach-mask)"/>${rings}${pointer}${arrow}</svg>`;
  }
  function renderGuide() {
    const node = document.querySelector('#guide'); if (!node) return;
    node.hidden = !guideStep && !discovery; node.dataset.step = discovery ? 'discovery' : guideStep;
    let title='', copy='', action='', badge=`<span class="guide-number">${guideStep}<small>/3</small></span>`, skip='';
    if (discovery) {
      const lesson = candyLessons[discovery]; title = `认识${lesson.name}`; copy=lesson.copy;
      badge=`<span class="guide-preview" aria-hidden="true">${lesson.tile?sweet(lesson.tile):icon('ice')}</span>`;
      action='<button class="button primary small" data-action="dismiss-discovery">知道了</button>';
    } else {
      skip='<button class="text-button guide-skip" data-action="skip-guide">跳过</button>';
      if (guideStep===1) { title='交换这两颗糖果'; copy='点击两颗亮起的糖果，或按箭头方向滑动，连成三颗就能消除。'; }
      if (guideStep===2) { title='这里是本关目标'; copy=`收集 ${game.config.target} 颗${C.names[game.config.color]}，目标数字会逐渐减少。`; action='<button class="button primary small" data-action="guide-next">下一步</button>'; }
      if (guideStep===3) { title='注意剩余步数'; copy=`还剩 ${game.moves} 步。每次有效交换扣 1 步，步数用完前完成目标。`; action='<button class="button primary small" data-action="guide-next">开始挑战</button>'; }
    }
    node.innerHTML=`<div class="guide-heading">${badge}<b>${title}</b>${skip}</div><div class="guide-copy-row"><p id="guide-copy" aria-live="polite">${copy}</p>${action?`<div class="guide-actions">${action}</div>`:''}</div>`;
    scheduleCoach();
  }
  async function endGuide(skipped) {
    await mutate(p=>{p.guide=true;}); track('guide_step',{step:guideStep,skipped,complete:!skipped});
    guideStep=0;guideAdvance=false;guidePair=[]; await afterGuidance();
  }
  async function claimBoardPickups(frame) {
    const activeGame=game,totals=frame.pickupTotals;
    if(!totals || !Object.keys(C.prices).some(item=>(totals[item]||0)>(activeGame.awardedItems[item]||0)))return;
    const added=await mutate(p=>p.resetId===gameResetId?C.awardPickups(p,activeGame.pickupRun,totals):null);
    if(game!==activeGame || !added || profile.resetId!==gameResetId)return;
    activeGame.awardedItems={...totals};updateHUD(frame);
    if(motion())for(const item of Object.keys(C.prices))if(added[item]>0)document.querySelector(`#stock-${item}`)?.animate([{transform:'scale(1)'},{transform:'scale(1.3)',offset:.4},{transform:'scale(1)'}],{duration:280,easing:'ease-out'});
  }
  async function animate(frames, bonus = false) {
    const token = animationToken; let announcedCombo = 0;
    for (const frame of frames) {
      if (token !== animationToken) return;
      if (frame.kind === 'bonus-shot') {
        drawBoard(frame); updateHUD(frame); await animateBonusShot(frame,token);
      } else if (frame.kind === 'clear') {
        const stages=motion() ? window.CandyFeedback?.sequence(frame) || [frame] : [frame];
        for(const stage of stages) {
          if(token!==animationToken) return;
          const timing=window.CandyFeedback?.timing(stage,motion()) || {preview:0,travel:0,clear:190};
          drawBoard(timing.preview+timing.travel?{...stage,kind:'preview',removed:[],ice:stage.iceBefore || stage.ice}:stage);
          feedback?.play(stage);
          if(stage.combo>=1 && stage.combo>announcedCombo) {
            announcedCombo=stage.combo;
            const n=document.querySelector('#combo-label'), wrap=n.closest('.board-wrap');
            n.textContent=`甜蜜暴击 ×${stage.combo}`;
            const emphasis=Math.min(stage.combo-1,5);
            n.style.fontSize=`${Math.min(17+emphasis*2,(wrap.clientWidth-32)/9)}px`;
            n.style.setProperty('--combo-scale',String(1+emphasis*.035));
            n.dataset.combo=String(stage.combo);
            clearTimeout(comboTimer);n.classList.remove('visible');void n.offsetWidth;n.classList.add('visible');
            comboTimer=setTimeout(()=>n.classList.remove('visible'),900);
          }
          if(timing.preview+timing.travel) {
            await new Promise(resolve=>setTimeout(resolve,timing.preview+timing.travel));
            if(token!==animationToken) return;
            drawBoard(stage);
          }
          updateHUD(stage);
          await new Promise(resolve=>setTimeout(resolve,timing.clear));
        }
        if(token!==animationToken)return;
        await claimBoardPickups(frame);
      } else if(frame.kind==='fall') {
        await animateFall(frame,token);
      } else if(frame.kind==='shuffle') {
        await animateShuffle(frame,token);
        if(token!==animationToken) return;
        toast(game.used.shuffle ? '糖果重新排好了，试试新思路' : '没有可消除的组合，已免费洗牌');
      } else {
        drawBoard(frame); updateHUD(frame);
        await new Promise(resolve => setTimeout(resolve, motion() ? 140 : 0));
      }
    }
    if (token !== animationToken) return;
    if(bonus) return;
    busy = false; drawBoard(); updateHUD();
    if(game.state!=='playing' && !guideStep) { await finishGame(); return; }
    queueLessons(frames);
    if (guideAdvance && guideStep === 1) { guideAdvance=false;guideStep=2;guidePair=[];track('guide_step',{step:2,skipped:false});drawBoard();renderGuide();updateHUD();return; }
    if (presentLesson()) return;
    if (game.state !== 'playing') await finishGame();
    else scheduleHint();
  }
  async function animateFall(frame,token) {
    drawBoard(frame);updateHUD(frame);
    if(!motion() || token!==animationToken)return;
    const board=document.querySelector('#board'),top=board?.querySelector('[data-cell="0"]'),below=board?.querySelector('[data-cell="8"]');
    if(!top||!below)return;
    const pitch=layoutRect(below).top-layoutRect(top).top,animations=[];
    for(const movement of frame.movements || []) {
      const pieces=board.querySelector(`[data-tile-id="${movement.id}"]`)?.querySelectorAll('.sweet,.board-tool');
      if(!pieces?.length || movement.toRow<=movement.fromRow)continue;
      const distance=(movement.fromRow-movement.toRow)*pitch,duration=Math.min(440,180+(movement.toRow-movement.fromRow)*28);
      for (const piece of pieces) {
      const animation=piece.animate([{transform:`translate3d(0,${distance}px,0)`},{transform:'translate3d(0,0,0)'}],{duration,easing:'cubic-bezier(.32,.02,.65,1)',fill:'both'});
      gravityAnimations.add(animation);
      animations.push(animation);
      }
    }
    await Promise.all(animations.map(animation=>animation.finished.catch(()=>{})));
    animations.forEach(animation=>{gravityAnimations.delete(animation);animation.cancel();});
  }
  async function animateBonusShot(frame, token) {
    if(!motion()) return;
    const wrap=document.querySelector('.board-wrap'); if(!wrap) return;
    const bounds=layoutRect(wrap), targets=(frame.targets || [frame.target]).slice(0,192);
    const layer=document.createElement('div');layer.className='bonus-layer';layer.setAttribute('aria-hidden','true');
    const flights=targets.flatMap((at,index)=>{
      const cell=document.querySelector(`[data-cell="${at}"]`);if(!cell) return [];
      const target=layoutRect(cell), endX=target.left-bounds.left+target.width/2, endY=target.top-bounds.top+target.height/2;
      const startX=bounds.width*(index+.5)/targets.length, startY=-18, angle=Math.atan2(endY-startY,endX-startX)*180/Math.PI;
      const meteor=document.createElement('span');meteor.className='bonus-meteor';meteor.dataset.target=String(at);
      meteor.innerHTML='<svg viewBox="0 0 72 24"><path d="M0 12 56 3 56 21Z" fill="#f5d38a" opacity=".7"/><path d="M20 12 58 7 58 17Z" fill="#fff1b0"/><circle cx="59" cy="12" r="9" fill="#efbb42"/><circle cx="60" cy="10" r="4" fill="#fff9df"/></svg>';
      layer.append(meteor);
      const pose=(x,y,scale)=>`translate(${x}px,${y}px) rotate(${angle}deg) scale(${scale}) translate(-59px,-12px)`;
      return [{meteor,poses:[{transform:pose(startX,startY,.7),opacity:0},{transform:pose(startX+(endX-startX)*.25,startY+(endY-startY)*.25,1),opacity:1,offset:.3},{transform:pose(endX,endY,1.15),opacity:1}]}];
    });
    wrap.append(layer);
    const running=flights.map(({meteor,poses})=>meteor.animate(poses,{duration:1440,easing:'cubic-bezier(.45,0,.8,.6)',fill:'forwards'}));
    try { await Promise.allSettled(running.map(flight=>flight.finished)); } finally { running.forEach(flight=>flight.cancel());layer.remove(); }
    if(token!==animationToken) return;
  }
  async function animateShuffle(frame,token) {
    if(!motion() || !frame.before) {drawBoard(frame);return;}
    drawBoard({...frame,kind:'shuffle-gather',board:frame.before});
    const board=document.querySelector('#board'), wrap=board.closest('.board-wrap'), bounds=layoutRect(wrap);
    const layer=document.createElement('div'); layer.className='shuffle-layer'; layer.setAttribute('aria-hidden','true');
    const destinations=new Map(frame.board.map((tile,i)=>[tile?.id,i]));
    const cells=[...board.children], animations=[];
    for(let i=0;i<64;i++) {
      const tile=frame.before[i]; if(!tile) continue;
      const r=layoutRect(cells[i]), next=destinations.get(tile.id), target=next===undefined?r:layoutRect(cells[next]);
      const ghost=document.createElement('div');ghost.className='shuffle-candy';ghost.innerHTML=sweet(tile);
      Object.assign(ghost.style,{left:`${r.left-bounds.left}px`,top:`${r.top-bounds.top}px`,width:`${r.width}px`,height:`${r.height}px`});
      layer.appendChild(ghost);
      const cx=bounds.width/2-(r.left-bounds.left+r.width/2), cy=bounds.height/2-(r.top-bounds.top+r.height/2), angle=i*2.4;
      animations.push({ghost,frames:[{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${cx+Math.cos(angle)*22}px,${cy+Math.sin(angle)*22}px) scale(.5) rotate(-45deg)`,opacity:.8,offset:.34},{transform:`translate(${cx+Math.sin(angle)*26}px,${cy-Math.cos(angle)*26}px) scale(.55) rotate(55deg)`,opacity:.9,offset:.58},{transform:`translate(${target.left-r.left}px,${target.top-r.top}px) scale(1) rotate(0deg)`,opacity:next===undefined?0:1}]});
    }
    wrap.appendChild(layer); board.classList.add('is-shuffling');
    const running=animations.map(({ghost,frames})=>ghost.animate(frames,{duration:980,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'}));
    try {await Promise.allSettled(running.map(a=>a.finished));}
    finally {running.forEach(a=>a.cancel());layer.remove();board.classList.remove('is-shuffling');}
    if(token===animationToken) drawBoard(frame);
  }
  async function exchange(a, b) {
    if (busy || paused || discovery || modalType || game?.state !== 'playing' || guideStep > 1) return;
    if (guideStep === 1 && (!guidePair.includes(a) || !guidePair.includes(b))) return;
    clearTimeout(hintTimer); selected = null; hintPair = [];
    const outcome = game.swap(a, b);
    if (!outcome.valid) {
      if (outcome.reason === 'locked') { toast('冰块里的糖果不能交换，先消除旁边的糖果'); drawBoard(); return; }
      busy = true; sound('invalid'); updateHUD(); drawBoard(outcome.frames[0]);
      await new Promise(resolve => setTimeout(resolve, motion() ? 180 : 0)); busy = false; drawBoard(); updateHUD(); scheduleHint(); return;
    }
    busy = true;
    if (guideStep === 1) { guideAdvance = true; renderGuide(); }
    updateHUD(outcome.frames[0]); track('move_made', { level_id: game.config.id, special_created: outcome.created });
    await animate(outcome.frames);
  }
  function chooseCell(index) {
    if (busy || paused || discovery || modalType || !game || game.state !== 'playing' || guideStep > 1) return;
    hintVisible=false;
    if (guideStep === 1 && !guidePair.includes(index)) return;
    if (hammerMode) {
      if (game.board[index]?.special === 'star') { toast('小熊糖需要落到底部才能收集'); return; }
      useItem('hammer', index).catch(error => {busy=false;updateHUD();toast('存档更新失败，请重试');console.error(error);}); return;
    }
    if (selected === index) selected = null;
    else if (selected !== null && C.adjacent(selected, index)) { exchange(selected, index); return; }
    else { selected = index; hintPair = []; }
    drawBoard();
  }
  async function finishGame() {
    if (!game || game.settled || guideStep || discovery || settlingGame===game) return;
    clearTimeout(hintTimer); hammerMode = false;
    const finished = game, token=animationToken;
    settlingGame=finished; busy=true; updateHUD();
    try {
      if(finished.state==='won' && !finished.specialBonusComplete) {
        finished.settlementPhase='specials';
        const frames=finished.nextSpecialBonus();
        if(frames.length) await animate(frames,true);
        if(game!==finished || token!==animationToken || profile.resetId!==gameResetId) return;
      }
      if(finished.state==='won' && !finished.bonusComplete) {
        finished.settlementPhase='moves';
        const frames=finished.nextBonus();
        if(frames.length) await animate(frames,true);
        if(game!==finished || token!==animationToken || profile.resetId!==gameResetId) return;
      }
      if(finished.state==='won') {
        finished.settlementPhase='cleanup';
        const frames=finished.nextCleanup();
        if(frames.length) await animate(frames,true);
        if(game!==finished || token!==animationToken || profile.resetId!==gameResetId) return;
      }
      finished.settlementPhase='done';
      const settlement = Object.create(finished);
      const settled = await mutate(p => p.resetId === gameResetId ? C.settle(p, settlement) : null);
      if (game !== finished || token!==animationToken || profile.resetId !== gameResetId) return;
      result = settled; homeLevel = null;
      if (result) finished.settled = true;
      drawBoard(); updateHUD();
      if (!result) {busy=false;updateHUD();toast('这局奖励已结算，不会重复领取');return;}
      await new Promise(resolve=>setTimeout(resolve,1000));
      if(game!==finished || token!==animationToken || profile.resetId!==gameResetId) return;
      busy=false;updateHUD();
      track('level_end', { level_id: game.config.id, result: game.state, moves: game.moves, bonus_meteors: game.bonusUsed, score:game.score, duration: Math.round((Date.now() - game.startedAt) / 1000), stars: result.stars });
      showModal('result', {entrance:true}); if (game.state === 'won') sound('win');
    } finally { if(settlingGame===finished) settlingGame=null; }
  }
  async function navigate(next) {
    if (screen === 'play' && game?.state === 'playing') { await leaveGame(next); return; }
    if (next === 'levels' && screen === 'home') {mapLevel=null;chapter = Math.floor((C.resumeLevel(profile)-1)/10);}
    resetLessons(); feedback?.clear(); screen = next; selected = null; clearTimeout(hintTimer); render(); app.scrollTop = 0;
  }
  async function leaveGame(next) {
    if(!await mutate(p=>p.resetId===gameResetId && C.saveTemporary(p,game)))throw new Error('当前对局未能保存');
    homeLevel=null;hintVisible=false;animationToken++;guideStep=0;paused=false;selected=null;
    closeModal();screen=next;
    if(next==='levels'){mapLevel=game.config.id;chapter=Math.floor((mapLevel-1)/10);}
    resetLessons();feedback?.clear();clearTimeout(hintTimer);render();app.scrollTop=0;
    requestAnimationFrame(()=>document.querySelector(`.level-path [data-id="${mapLevel}"]`)?.focus({preventScroll:true}));
  }
  async function restoreTemporary() {
    const snapshot=await mutate(p=>{
      const saved=C.Game.restore(p.temporary);if(!saved || !C.canEnterLevel(p,saved.config.id) || p.settledRuns?.includes(saved.pickupRun))return null;
      p.active={id:saved.config.id,startedAt:saved.startedAt};p.lastLevel=saved.config.id;
      return saved.serialize();
    });
    const restored=C.Game.restore(snapshot);
    if(!restored){const existing=C.Game.restore(profile.temporary);toast(existing&&!C.canEnterLevel(profile,existing.config.id)?'该存档关卡尚未解锁，请先完成前面的关卡':'暂无可继续的对局');render();return;}
    clearTimeout(hintTimer);animationToken++;resetLessons();feedback?.clear();
    game=restored;gameResetId=profile.resetId;screen='play';busy=false;paused=false;hammerMode=false;
    selected=null;hintPair=[];hintVisible=false;guideStep=0;guideAdvance=false;result=null;
    closeModal();queueLessons();render();presentLesson();scheduleHint();
  }
  function closeModal() {
    if(modalType==='level-goal')pendingStart=null;
    modalRoot.innerHTML = ''; modalType = null; document.body.classList.remove('modal-open'); app.inert = false; scheduleCoach(); syncHeroDemo();
    previousFocus?.focus?.({ preventScroll: true }); previousFocus = null;
  }
  function referenceContent(type) {
    const lesson=candyLessons[type], origins={row:'横向 4 连生成',col:'纵向 4 连生成',bomb:'L / T 形连线生成',rainbow:'直线 5 连生成',star:'收集关定期补充',ice:'冰块关的固定冰层'};
    return `<span class="candy-reference-art">${lesson.tile?sweet(lesson.tile):icon('ice')}</span><h3>${lesson.name}</h3><p class="fine-print">${origins[type]}</p><p>${lesson.copy}</p>`;
  }
  function showModal(type, data = null) {
    if(type==='candy-help' && modalType==='candy-help') {
      const chosen=candyLessons[data]?data:'row';
      modalRoot.querySelector('.candy-reference').innerHTML=referenceContent(chosen);
      for(const tab of modalRoot.querySelectorAll('.candy-tabs button')) {const active=tab.dataset.type===chosen;tab.classList.toggle('active',active);tab.setAttribute('aria-pressed',String(active));}
      return;
    }
    if (!modalType) previousFocus = document.activeElement;
    modalType = type; syncHeroDemo(); hintVisible=false; renderHint(); coachRoot.hidden = true; feedback?.clear(); let title = '', body = '', actions = '', cls = '';
    if (type === 'level-goal') {
      const cfg=C.levelConfig(data.id);title=`第 ${cfg.id} 关 · 目标任务`;cls='level-goal-modal';
      const goal=cfg.type==='color'?`收集 ${cfg.target} 颗${C.names[cfg.color]}`:cfg.type==='collect'?`让 ${cfg.target} 个小熊糖落到最底部`:`消除 ${cfg.target} 块冰块`;
      body=`<div class="level-goal-art">${targetVisual(cfg)}</div><p class="level-goal-copy">${goal}</p><p class="level-goal-moves">可用步数 <b>${cfg.moves}</b> 步</p>`;
      actions='<button class="button primary full" data-action="confirm-start">开始挑战</button>';
    }
    if (type === 'result') {
      const won = game.state === 'won'; cls = 'result-modal'; title = won ? '又收集了一份快乐！' : '就差一点点';
      body = `<span class="modal-subtitle">第 ${game.config.id} 关 · ${game.config.chapter}</span><div class="result-emblem ${won ? 'win' : 'lose'}">${icon(won ? 'trophy' : 'heart')}</div>${won ? `<div class="result-stars" role="img" aria-label="本次获得 ${result.stars} 星" data-stars="${result.stars}">${[1,2,3].map(i=>`<span class="settlement-star" data-earned="${i<=result.stars}">${icon('star','star-outline')}<span class="star-color">${icon('star','filled')}</span></span>`).join('')}</div><p>这份甜蜜，属于认真思考的你。</p><div class="reward-line"><span>${icon('coin')} 金币</span><b>+${result.coins}</b></div>${result.item ? `<div class="reward-line"><span>${tool(result.item)} ${itemNames[result.item]}</span><b>+1</b></div>` : ''}${result.combo ? `<p class="fine-print">含连锁奖励 +${result.combo} 金币</p>` : ''}${result.streakBonus ? `<p class="fine-print">连续通关奖励 +${result.streakBonus} 金币</p>` : ''}<div class="result-summary"><span>流星奖励 ${game.bonusUsed} 颗</span><span>得分 ${game.score.toLocaleString()}</span></div>` : `<p>还差 <b>${Math.max(0, game.config.target - game.progress)}</b> ${game.config.type === 'ice' ? '块冰块' : game.config.type === 'collect' ? '个小熊糖' : '颗目标糖果'}，换个思路再试试吧。</p>`}`;
      actions = won ? `<button class="button primary full" data-action="flower">查看奖励 ${icon('arrow')}</button>` : `<button class="button primary full" data-action="retry">再试一次</button><button class="button secondary full" data-action="result-map">返回关卡地图</button>`;

    }
    if (type === 'flower' || type === 'map-flower' || type === 'album-flower') {
      const entryId=type==='flower'?game.config.id:Number(data),category=type==='flower'?game.collection:type==='album-flower'?albumCategory:profile.selectedCollection;
      const entry=collectionEntry(category,entryId);title=entry.name;cls='flower-modal';
      const isFlower=category==='flowers';
      body=`<span class="modal-subtitle">第 ${entryId} 关 · ${collectionLabels[category]}</span><i class="flower-scientific">${esc(entry.scientific)}</i>${collectionImage(entry)}<p class="flower-story">${esc(entry.description)}</p><dl class="flower-facts">${category!=='animals'?`<div><dt>${isFlower?'季节':'观赏季节'}</dt><dd>${esc(entry.season)}</dd></div>`:''}${isFlower?`<div><dt>常见花期</dt><dd>${esc(entry.bloom)}</dd></div>`:''}<div><dt>${category==='animals'?'栖息环境':'生长习性'}</dt><dd>${esc(entry.habitat)}</dd></div></dl>${category!=='animals'?`<p class="flower-season-note">${isFlower?'花期随地区、品种及栽培条件变化。':'按代表性观赏季节排序；常绿树不限冬季观赏，物候随地区变化。'}</p>`:''}<details class="flower-sources"><summary>资料与图片来源</summary><p><a href="${esc(entry.source)}" target="_blank" rel="noopener noreferrer">物种资料</a> · <a href="${esc(entry.reference)}" target="_blank" rel="noopener noreferrer">更多参考</a></p><p>摄影：${esc(entry.artist)} · <a href="${esc(entry.photoSource)}" target="_blank" rel="noopener noreferrer">原始照片</a> · <a href="${esc(entry.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(entry.license)}</a></p></details>`;
      actions=type!=='flower'?'':game.config.id<50?`<button class="button primary full" data-action="start" data-id="${game.config.id+1}">继续下一关</button>`:'<p class="fine-print">第 50 关完成了，回图谱看看收藏吧。</p>';
      if(type==='flower')actions+='<button class="button secondary full" data-action="result-map">返回关卡地图</button>';
    }
    if (type === 'flower-album') {
      title='收藏图谱';cls='flower-album-modal';
      const category=albumCategory,count=profile.collections[category].length,chosen=profile.selectedCollection===category;
      body=`<div class="atlas-tabs" role="group" aria-label="选择图谱类别">${C.collectionTypes.map(key=>`<button data-action="album-category" data-category="${key}" aria-pressed="${key===category}">${collectionLabels[key]}</button>`).join('')}</div><div class="atlas-selection"><p class="album-summary">已收集 <b>${count}</b> / 50 张</p><button class="atlas-select" data-action="select-collection" data-category="${category}" ${chosen?'disabled':''}>${chosen?'已选择'+collectionLabels[category]:'选择'+collectionLabels[category]+'闯关'}</button></div><p class="atlas-note">${category==='animals'?'':'按春、夏、秋、冬排列。'}通关只收集所选图谱；切换后从下一局生效。</p><div class="flower-album-grid" aria-label="${collectionLabels[category]}的50张收藏">${Array.from({length:50},(_,i)=>{
        const id=i+1,entry=collectionEntry(category,id),collected=hasCollection(category,id);
        return `<button class="album-card ${collected?'collected':'unknown'}" data-action="album-flower" data-id="${id}" aria-label="第${id}关，${collected?esc(entry.name)+'，已收集，查看详情':'未知，通关后收集'}" ${collected?'':'disabled'}>${collected?collectionImage(entry,'album-photo'):'<span class="album-placeholder" aria-hidden="true">?</span>'}<span class="album-card-name">${collected?esc(entry.name):'未知'}</span><small>第 ${id} 关 · ${collected?'已收集':'待收集'}</small></button>`;
      }).join('')}</div>`;
    }
    if (type === 'settings') {
      title = '花园设置';
      body = `<div class="settings-row"><span>${icon('sound')} 游戏音效</span><button class="switch ${profile.settings.sound ? 'on' : ''}" data-action="toggle-sound" role="switch" aria-checked="${profile.settings.sound}" aria-label="游戏音效"><span></span></button></div><div class="settings-row"><span>${icon('star')} 动画效果</span><button class="switch ${profile.settings.motion ? 'on' : ''}" data-action="toggle-motion" role="switch" aria-checked="${profile.settings.motion}" aria-label="动画效果"><span></span></button></div><p class="fine-print">进度自动保存在当前浏览器。更换设备或清理浏览器数据后，存档无法恢复。</p>${!storageOK ? '<p class="storage-error">当前浏览器存储不可用，本次进度无法跨刷新保存。</p>' : ''}${screen !== 'play' ? '<button class="text-button replay-guide" data-action="replay-guide">重看新手引导</button>' : ''}<button class="text-button replay-guide" data-action="candy-help">特殊糖果图鉴</button><button class="text-button danger" data-action="reset">清除本地进度</button>`;
      actions = '<button class="button primary full" data-action="close">设置好了</button>';
    }
    if (type === 'reset') {
      title = '重新种一座花园？'; body = '<p>将清除全部关卡星级、金币、道具和签到记录。此操作无法撤销。</p>';
      actions = '<button class="button secondary full" data-action="close">保留我的花园</button><button class="button danger-button full" data-action="confirm-reset">确认清除进度</button>';
    }
    if (type === 'help') {
      title = '快乐，就这么简单'; cls = 'help-modal';
      body = `<div class="help-line"><b>01</b><div><h3>相邻交换，三颗消除</h3><p>点击两颗上下或左右相邻的糖果，或在棋盘上滑动。无效交换会回弹，不扣步数。键盘方向键移动焦点，空格选中交换。</p></div></div><div class="help-line"><b>02</b><div><h3>多连一颗，惊喜加倍</h3><p>横 / 竖 4 连生成同行 / 同列条纹糖；L / T 形生成 3×3 炸弹；直线 5 连生成彩虹糖，交换后消除对方颜色。</p></div></div><div class="help-line"><b>03</b><div><h3>特殊糖果，也能搭配</h3><p>两颗横糖清各自所在行，同一行只清一行；两颗竖糖清各自所在列，同一列只清一列；横糖 + 竖糖清一行一列；炸弹 + 横糖清 3 行，炸弹 + 竖糖清 3 列，靠近边缘时按棋盘范围消除；双炸弹清 5×5；双彩虹清全场普通糖果。</p></div></div><div class="help-line"><b>04</b><div><h3>记住每一关的小目标</h3><p>颜色关收集指定糖果；冰块可通过本格或相邻消除解冻；小熊糖需要落到底部收集。小熊糖开局带 1 颗，后续按本关节奏补充。</p></div></div><div class="help-line"><b>05</b><div><h3>让花园慢慢长大</h3><p>${unlimitedEnergy ? '测试期间无限体力，入场、失败、退出均不扣体力。' : '入场暂扣 1 点体力，通关返还；每 30 分钟恢复 1 点，上限 5 点。'}完成目标后，先触发达标时场上已有的特效并完成连锁，再把全部剩余步数一次性化成流星。期间新生成、未被命中的特效留到流星阶段处理，流星结束后，再触发剩余特效；这次收尾不再生成新特效，全部得分计入最终评星。二星 / 三星门槛按目标类型区分：颜色收集 15,000 / 24,000 分，冰块 5,000 / 9,000 分，小熊糖落底 20,000 / 33,000 分。完成目标保底 1 星，失败不获星级。${unlimitedEnergy ? '' : '退出不返还体力。'}</p></div></div><p class="fine-print">当前为测试版本：无需登录，无广告和内购。每章包含热身、渐进挑战与放松关，第 5、10 关有专门的开局布局。</p>`;
      actions = '<button class="button primary full" data-action="candy-help">认识特殊糖果</button><button class="button secondary full" data-action="close">知道啦</button>';
    }
    if (type === 'daily') {
      title = '每天，一点小甜头'; const claimed = profile.dailyDate === C.dateKey(Date.now());
      const nextDay = claimed ? profile.dailyStreak : profile.dailyDate === C.yesterdayKey(Date.now()) ? profile.dailyStreak % 7 + 1 : 1;
      body = `<div class="modal-emblem gift-emblem">${icon('gift')}</div><p>连续来花园散散步，惊喜会慢慢变多。</p><div class="daily-grid">${[20,30,40,50,60,80,100].map((coins, i) => `<div class="daily-day ${i + 1 === nextDay ? 'today' : ''} ${i + 1 < nextDay || claimed && i + 1 === nextDay ? 'claimed' : ''}"><small>第 ${i + 1} 天</small>${icon(i + 1 < nextDay || claimed && i + 1 === nextDay ? 'check' : 'coin')}<b>+${coins}</b></div>`).join('')}</div><p class="fine-print">7 天循环，间隔一天未签到则重新开始。</p>`;
      actions = `<button class="button primary full" data-action="claim" ${claimed ? 'disabled' : ''}>${claimed ? '今日已领取，明天见' : `领取 ${[20,30,40,50,60,80,100][nextDay - 1]} 金币`}</button>`;
    }
    if (type === 'candy-help') {
      const selected = candyLessons[data] ? data : 'row';
      title='特殊糖果图鉴'; cls='candy-help-modal';
      body=`<p class="fine-print">棋盘上独立的糖果锤、洗牌或加5步道具格，在上下左右相邻糖果消除，或被条纹、炸弹、锤子命中后加入底部库存。</p><div class="candy-tabs" role="group" aria-label="选择糖果说明">${Object.keys(candyLessons).map(type=>`<button data-action="candy-help" data-type="${type}" aria-pressed="${type===selected}" class="${type===selected?'active':''}">${candyLessons[type].name}</button>`).join('')}</div><div class="candy-reference" aria-live="polite">${referenceContent(selected)}</div>`;
      actions='<button class="button primary full" data-action="close">知道了</button>';
    }
    if (type === 'energy') {
      title = unlimitedEnergy ? '测试期间无限体力' : '甜蜜能量';
      body = unlimitedEnergy ? `<div class="unlimited-emblem">${icon('heart')}<b>∞</b></div><h3>想玩就玩，不限次数</h3><p>入场、失败、退出都不消耗体力，无需等待恢复。</p><p class="fine-print">金币、道具和关卡成绩正常保存。</p>` : `<div class="energy-hearts">${Array.from({ length: 5 }, (_, i) => icon('heart', i < profile.energy ? 'filled' : 'empty')).join('')}</div><h3>${profile.energy} / 5 体力</h3><p>${profile.energy === 5 ? '体力满满，随时开始甜蜜冒险。' : `下一点体力将在 <b id="energy-countdown">${energyCountdown()}</b> 后恢复。`}</p><p class="fine-print">每 30 分钟恢复 1 点，入场暂扣 1 点，通关返还。</p>`;
      actions = '<button class="button primary full" data-action="close">知道了</button>';
    }
    if (type === 'shop') {
      title = '甜蜜道具小铺'; body = `<p class="shop-balance">${icon('coin')} 我的金币 <b>${profile.coins.toLocaleString()}</b></p><div class="shop-items">${Object.keys(C.prices).map(item => `<div class="shop-item"><span class="shop-icon ${item}">${tool(item)}</span><div><h3>${itemNames[item]}</h3><small>已拥有 ${profile.inventory[item]} 个</small></div><button class="button secondary small" data-action="buy" data-item="${item}" ${profile.coins < C.prices[item] ? 'disabled' : ''}>${icon('coin')} ${C.prices[item]}</button></div>`).join('')}</div><p class="fine-print">金币通过通关和每日奖励获得。</p>`;
      actions = '<button class="button primary full" data-action="close">收好小帮手</button>';
    }
    if (type === 'item') {
      const item = data, owned = profile.inventory[item] > 0;
      title = owned ? `使用${itemNames[item]}？` : `需要一个${itemNames[item]}？`;
      const descriptions = { hammer: '确认后选择一颗糖果，点击即敲碎。不消耗步数。', shuffle: '确认后打散并重新排列糖果，保留小熊糖与特殊糖果，不消耗步数。', moves: '本关立即增加 5 步，每次消耗 1 个加步道具。' };
      body = `<div class="modal-emblem tool-emblem ${item}">${tool(item)}</div><p>${descriptions[item]}</p><p class="fine-print">库存 ${profile.inventory[item]} 个</p>${!owned ? `<p>使用金币购买：${C.prices[item]} 金币<br>当前金币：${profile.coins}</p>` : ''}`;
      actions = `<button class="button primary full" data-action="${owned ? 'use-item' : 'buy-use'}" data-item="${item}" ${!owned && profile.coins < C.prices[item] ? 'disabled' : ''}>${owned ? '确认使用' : '购买并使用'}</button><button class="button secondary full" data-action="close">再想想</button>`;
    }
    const canClose = type !== 'result' || game.state === 'lost';
    modalRoot.innerHTML = `<div class="modal-backdrop"><section class="modal ${cls}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">${canClose ? `<button class="icon-button modal-close" data-action="close" aria-label="关闭">${icon('close')}</button>` : ''}<h2 id="modal-title">${title}</h2><div class="modal-body">${body}</div>${actions?`<div class="modal-actions">${actions}</div>`:''}</section></div>`;
    document.body.classList.add('modal-open'); app.inert = true;
    modalRoot.querySelector('.modal').focus({ preventScroll: true });
    if(type==='flower-album'){const grid=modalRoot.querySelector('.flower-album-grid');grid.scrollTop=albumScroll;if(albumFocus)grid.querySelector(`[data-id="${albumFocus}"]`)?.focus({preventScroll:true});}
    if(type==='result') {
      const card=modalRoot.querySelector('.modal');
      const entering=motion() && data?.entrance;
      if(entering) {
        card.dataset.entrance='revealing';
        const fade=card.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:650,easing:'cubic-bezier(.16,1,.3,1)'});
        const buttons=[...card.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
        fade.finished.then(()=>{if(card.isConnected){card.dataset.entrance='complete';buttons.forEach(b=>b.disabled=false);if(game.state==='won')animateResultStars();}}).catch(()=>{});
      } else {card.dataset.entrance='complete';if(game.state==='won')animateResultStars();}
    }
    if (screen === 'play') updateHUD();
  }
  function animateResultStars() {
    const rating=modalRoot.querySelector('.result-stars'); if(!rating) return;
    const play=motion() && !game.resultStarsPresented;
    game.resultStarsPresented=true;
    rating.dataset.phase=play?'filling':'complete';
    const animations=[];
    for(const [index,star] of [...rating.children].entries()) {
      if(star.dataset.earned!=='true') continue;
      const color=star.querySelector('.star-color');
      if(!play) {color.style.clipPath='inset(0 0 0 0)';continue;}
      const animation=color.animate([{clipPath:'inset(100% 0 0 0)'},{clipPath:'inset(0 0 0 0)'}],{duration:320,delay:100+index*360,easing:'cubic-bezier(.16,1,.3,1)',fill:'both'});
      animations.push(animation.finished.then(()=>{color.style.clipPath='inset(0 0 0 0)';animation.cancel();}));
    }
    if(play) Promise.allSettled(animations).then(()=>{if(rating.isConnected)rating.dataset.phase='complete';});
  }
  function energyCountdown() {
    C.refreshEnergy(profile); const seconds = Math.ceil(Math.max(0, C.ENERGY_INTERVAL - (Date.now() - profile.energyAt)) / 1000);
    return `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`;
  }
  async function useItem(item, target) {
    if (!game || busy || discovery || game.state !== 'playing' || !profile.inventory[item]) return;
    if (item === 'hammer' && target === undefined) {
      closeModal(); hammerMode = true; selected = null;
      document.querySelector('#board-instruction').innerHTML = `${tool('hammer')} 点击要敲掉的糖果 · <button class="inline-cancel" data-action="cancel-hammer">取消</button>`;
      updateHUD(); return;
    }
    const activeGame = game;
    busy = true; hintVisible=false; renderHint(); clearTimeout(hintTimer); updateHUD();
    const consumed = await mutate(p => {
      if (p.resetId !== gameResetId || !p.inventory[item]) return false;
      p.inventory[item]--; return true;
    });
    if (game !== activeGame || profile.resetId !== gameResetId) return;
    if (!consumed) { busy = false; closeModal(); updateHUD(); toast('道具库存已更新，请重新选择'); return; }
    closeModal();
    const frames = activeGame.use(item, target);
    if (!frames) {
      await mutate(p => { if (p.resetId === gameResetId) p.inventory[item]++; });
      busy = false; return;
    }
    closeModal(); hammerMode = false;
    document.querySelector('#board-instruction').innerHTML = '';
    track('item_use', { level_id: game.config.id, item, remaining: profile.inventory[item] }); updateHUD(); await animate(frames);
  }
  document.addEventListener('click', async event => {
    const picker=document.querySelector('.collection-picker[open]');if(picker&&!picker.contains(event.target))picker.open=false;
    if (profilePending) return;
    const button = event.target.closest('button'); if (!button || button.disabled) return;
    if (button.dataset.cell !== undefined) { if (performance.now() < suppressClickUntil) return; chooseCell(Number(button.dataset.cell)); return; }
    const action = button.dataset.action, id = Number(button.dataset.id), item = button.dataset.item;
    if (!action || screen==='home' && performance.now()<suppressClickUntil) return;
    // Keep the board's state immutable while its resolution is being shown.
    if (screen === 'play' && busy && !['close'].includes(action)) return;
    if (screen === 'play' && (guideStep || discovery) && ['item', 'hint', 'settings', 'shop'].includes(action)) { toast('先完成引导，或点击“跳过”'); return; }
    profilePending = true;
    try { switch (action) {
      case 'home': case 'levels': await navigate(action); break;
      case 'return-game': await restoreTemporary(); break;
      case 'home-step': chooseHomeLevel((homeLevel || C.resumeLevel(profile))+Number(button.dataset.delta)); break;
      case 'home-select': if(performance.now()>=suppressClickUntil) chooseHomeLevel(id); break;
      case 'chapter': chapter = Math.max(0, Math.min(4, chapter + Number(button.dataset.delta))); render(); break;
      case 'level': if(profile.stars[id]){if(C.canEnterLevel(profile,id))chooseMapLevel(id);showModal('map-flower',id);}else if(!C.canEnterLevel(profile,id))toast(`先完成第 ${id - 1} 关，就能解锁这里`);else chooseMapLevel(id);break;
      case 'start': await begin(id); break;
      case 'confirm-start': {const pending=pendingStart;closeModal();if(pending)await begin(pending.id,pending.replayGuide,true);break;}
      case 'replay-guide': await begin(1, true); break;
      case 'pause': case 'exit': await navigate('levels'); break;
      case 'flower': if(game?.state==='won' && result) showModal('flower'); break;
      case 'flower-album': albumCategory=profile.selectedCollection;albumScroll=0;albumFocus=0;showModal('flower-album');break;
      case 'album-category': if(C.collectionTypes.includes(button.dataset.category)){albumCategory=button.dataset.category;albumScroll=0;albumFocus=0;showModal('flower-album');modalRoot.querySelector(`[data-category="${albumCategory}"]`)?.focus();}break;
      case 'select-collection': if(C.collectionTypes.includes(button.dataset.category)){await mutate(p=>{p.selectedCollection=button.dataset.category;});showModal('flower-album');toast(`已选择${collectionLabels[profile.selectedCollection]}，下一局收集这一类`);}break;
      case 'quick-collection': if(C.collectionTypes.includes(button.dataset.category)){await mutate(p=>{p.selectedCollection=button.dataset.category;});render();document.querySelector('.collection-picker summary')?.focus({preventScroll:true});}break;
      case 'album-flower': if(hasCollection(albumCategory,id)){albumScroll=modalRoot.querySelector('.flower-album-grid').scrollTop;albumFocus=id;showModal('album-flower',id);}break;
      case 'close': if(modalType==='album-flower'){showModal('flower-album');break;} if(modalType==='flower') {closeModal();drawBoard();updateHUD();document.querySelector('.exit-button')?.focus();break;} closeModal();updateHUD();scheduleHint();break;
      case 'help': case 'settings': case 'daily': case 'energy': case 'shop': showModal(action); break;
      case 'claim': { const amount = await mutate(p => C.claimDaily(p)); if (amount) { track('daily_claim', { coins: amount }); closeModal(); render(); toast(`收好今天的小惊喜，+${amount} 金币`); } else { showModal('daily'); refreshResources(); toast('今天的礼物已经领取'); } break; }
      case 'review-result': if(game?.settled && result)showModal('result');break;
      case 'toggle-sound': feedback?.clear(); await mutate(p => { p.settings.sound = !p.settings.sound; }); showModal('settings'); break;
      case 'toggle-motion': feedback?.clear(); await mutate(p => { p.settings.motion = !p.settings.motion; }); applySettings(); showModal('settings'); break;
      case 'reset': showModal('reset'); break;
      case 'confirm-reset': await mutate(p => store.reset(p)); resetLessons(); feedback?.clear(); animationToken++; game = null; guideStep = 0; busy = false; paused = false; screen = 'home'; closeModal(); render(); toast('新的花园已经准备好了'); break;
      case 'dismiss-discovery': { const seen=discovery; await mutate(p=>{p.seenSpecials=[...new Set([...(p.seenSpecials||[]),seen])];}); discovery=null; await afterGuidance(); break; }
      case 'candy-help': showModal('candy-help',button.dataset.type||'row'); break;
      case 'hint': showHint(); break;
      case 'item': if(item==='hammer' && hammerMode) cancelHammer(); else showModal('item', item); break;
      case 'use-item': await useItem(item); break;
      case 'buy': if (await mutate(p => C.buy(p, item))) { track('item_buy', { item }); showModal('shop'); refreshResources(); toast(`已获得 1 个${itemNames[item]}`); } else { showModal('shop'); refreshResources(); toast('金币余额已更新，暂时不够购买'); } break;
      case 'buy-use': if (await mutate(p => C.buy(p, item))) { refreshResources(); await useItem(item); } else { showModal('item', item); refreshResources(); toast('金币余额已更新，暂时不够购买'); } break;
      case 'cancel-hammer': cancelHammer(); break;
      case 'skip-guide': await endGuide(true); break;
      case 'guide-next': if (guideStep < 3) { guideStep++; track('guide_step', { step: guideStep, skipped: false }); renderGuide(); } else await endGuide(false); break;
      case 'retry': track('retry_click', { level_id: game.config.id, reason: 'moves_exhausted' }); await begin(game.config.id); break;
      case 'result-map': closeModal(); resetLessons(); feedback?.clear(); guideStep = 0; screen = 'levels'; mapLevel=game.config.id; chapter = Math.floor((game.config.id - 1) / 10); render(); break;
    } } catch (error) { busy = false; toast('存档更新失败，请重试这次操作'); console.error(error); }
    finally { profilePending = false; }
  });
  function refreshResources() {
    const coins = document.querySelector('#coin-value'), energy = document.querySelector('#energy-value');
    if (coins) coins.textContent = profile.coins.toLocaleString();
    if (energy) energy.innerHTML = unlimitedEnergy ? '∞' : `${profile.energy}<span>/5</span>`;
  }
  document.addEventListener('pointerdown', event => {
    if(screen==='home' && event.target.closest('.mini-trail')) {
      homeGesture={x:(event.clientX / previewScale()),y:(event.clientY / previewScale()),id:event.pointerId};return;
    }
    const cell = event.target.closest('[data-cell]');
    suppressClickUntil = 0;
    pointer = null;
    if (!cell || busy || paused || discovery || hammerMode || modalType) return;
    pointer = { x: (event.clientX / previewScale()), y: (event.clientY / previewScale()), index: Number(cell.dataset.cell), id: event.pointerId };
  });
  document.addEventListener('pointerup', event => {
    if(homeGesture && event.pointerId===homeGesture.id) {
      const g=homeGesture;homeGesture=null;
      const dx=(event.clientX / previewScale())-g.x, dy=(event.clientY / previewScale())-g.y;
      if(Math.abs(dx)>30 && Math.abs(dx)>Math.abs(dy)*1.3) {
        suppressClickUntil=performance.now()+450;
        chooseHomeLevel(Math.max(1,Math.min(50,(homeLevel || C.resumeLevel(profile))+(dx<0?1:-1))));
      }
      return;
    }
    if (!pointer || event.pointerId !== pointer.id) return;
    const gesture = pointer; pointer = null;
    const dx = (event.clientX / previewScale()) - gesture.x, dy = (event.clientY / previewScale()) - gesture.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) return;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 1 : -1 : dy > 0 ? 8 : -8;
    const end = gesture.index + delta; suppressClickUntil = performance.now() + 400;
    if (end >= 0 && end < 64 && C.adjacent(gesture.index, end)) exchange(gesture.index, end);
  });
  document.addEventListener('pointercancel', () => { pointer = null;homeGesture=null; });
  document.addEventListener('keydown', event => {
    if (modalType) {
      const dialog = modalRoot.querySelector('.modal');
      if (event.key === 'Tab') {
        const focusable = [...dialog.querySelectorAll('button:not(:disabled), [tabindex="0"]')];
        if (!focusable.length) return;
        const first = focusable[0], last = focusable.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { event.preventDefault(); first.focus(); }
      }
      if (event.key === 'Escape') {
        if(modalType==='album-flower'){showModal('flower-album');}
        else if(modalType==='flower') {closeModal();drawBoard();updateHUD();}
        else if (modalType !== 'result' || game?.state === 'lost') {closeModal();updateHUD();scheduleHint();}
      }
      return;
    }
    const picker=document.querySelector('.collection-picker[open]');if(event.key==='Escape'&&picker){event.preventDefault();picker.open=false;picker.querySelector('summary').focus();return;}
    if (screen !== 'play') return;
    if (event.key === 'Escape' && !busy) { event.preventDefault();if(game?.state==='playing')navigate('levels').catch(()=>toast('对局保存失败，请重试'));else if(result)showModal('result');return; }
    const cell = event.target.closest('[data-cell]'); if (!cell) return;
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[event.key];
    if (delta) { event.preventDefault(); const index = Number(cell.dataset.cell), next = index + delta; if (next >= 0 && next < 64 && C.adjacent(index, next)) document.querySelector(`[data-cell="${next}"]`)?.focus(); }
  });
  setInterval(() => {
    const before = profile.energy; C.refreshEnergy(profile); refreshResources();
    if (profile.energy !== before) mutate(p => C.refreshEnergy(p)).catch(() => {});
    const timer = document.querySelector('#energy-countdown'); if (timer) { if (profile.energy === 5) showModal('energy'); else timer.textContent = energyCountdown(); }
    if (modalType === 'daily' && profile.dailyDate !== C.dateKey(Date.now()) && modalRoot.querySelector('[data-action="claim"]')?.disabled) showModal('daily');
  }, 1000);
  store.subscribe(next => {
    if (next.revision <= record.revision) return;
    const reset = next.profile.resetId !== profile.resetId;
    adopt(next);
    if (reset) { resetLessons(); feedback?.clear();
      animationToken++; game = null; guideStep = 0; busy = false; paused = false;
      screen = 'home'; closeModal(); render(); toast('存档已在另一个页面重置'); return;
    }
    applySettings();
    if (screen === 'play') updateHUD();
    else if (!modalType) render();
    refreshResources();
    if (['settings', 'shop', 'daily', 'energy'].includes(modalType)) showModal(modalType);
  });
  layoutObserver = new ResizeObserver(scheduleCoach);
  app.addEventListener('scroll', scheduleCoach, { passive: true });
  window.addEventListener('resize',()=>{resizePreview();scheduleCoach();syncHeroDemo(true);});
  document.addEventListener('visibilitychange',()=>syncHeroDemo());
  motionQuery.addEventListener('change',()=>applySettings());
  await track('app_launch', { platform: 'web', language: navigator.language }); render();
  if (!storageOK) toast('浏览器无法持久保存，当前进度仅在本页面保留');
})();
