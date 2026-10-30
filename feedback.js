(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CandyFeedback = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const palette = ['#ee83a7', '#eec556', '#75bfd8', '#9ac979', '#b492d0', '#eea45e'];
  const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || 0));
  const validCell = n => Number.isInteger(n) && n >= 0 && n < 64;
  const unique = values => [...new Set(values)];
  const supported = ['match', 'row', 'col', 'bomb', 'rainbow', 'combo'];

  // Combo sources are consumed by the engine before the clear snapshot. Restore
  // their identities from the event instead of guessing from the resulting board.
  function normalizeEffects(frame = {}) {
    const removed = unique((frame.removed || []).filter(validCell)), effects = [];
    const add = effect => {
      if (!supported.includes(effect.type)) return;
      const targets = unique((effect.targets || effect.cells || removed).filter(validCell));
      const at = validCell(effect.at) ? effect.at : targets[0];
      if (!validCell(at)) return;
      const existing = effects.find(other => other.type === effect.type && other.at === at);
      if (existing) {
        existing.targets = unique([...existing.targets, ...targets]);
        if (effect.radius) existing.radius = Math.max(existing.radius || 1, effect.radius);
      } else effects.push({ ...effect, at, targets });
    };
    for (const effect of frame.effects || []) {
      if (!effect || !supported.includes(effect.type)) continue;
      add(effect);
      if (effect.type !== 'combo') continue;
      const sources = effect.sources || [];
      const sourceTypes = effect.sourceTypes || sources.map(source => source.type);
      const at = validCell(effect.at) ? effect.at : removed[0];
      if (!validCell(at)) continue;
      const targets = effect.targets || effect.cells || removed;
      const sourceAt = type => sources.find(source => source.type === type && validCell(source.at))?.at ?? at;
      const identity = (type, position = sourceAt(type), extra = {}) => add({ type, at: position, targets, ...extra });
      const lineIdentity = (type, position) => identity(type, position, { targets: targets.filter(cell =>
        type === 'row' ? Math.floor(cell / 8) === Math.floor(position / 8) : cell % 8 === position % 8) });
      const cross = radius => {
        const row = Math.floor(at / 8), col = at % 8;
        for (let offset = -radius; offset <= radius; offset++) {
          if (row + offset >= 0 && row + offset < 8) identity('row', (row + offset) * 8 + col);
          if (col + offset >= 0 && col + offset < 8) identity('col', row * 8 + col + offset);
        }
      };
      if (effect.pattern === 'rainbow-color' || effect.pattern === 'rainbow-all') identity('rainbow');
      else if (effect.pattern === 'rainbow-special') {
        identity('rainbow');
        if(!effect.sequential) for (const type of unique(sourceTypes)) if (['row', 'col', 'bomb'].includes(type) && !(frame.effects || []).some(other=>other.type===type)) identity(type);
      } else if (effect.pattern === 'row' || effect.pattern === 'col') {
        const origins = sources.filter(source => source.type === effect.pattern && validCell(source.at)).map(source => source.at);
        for (const origin of origins.length ? origins : [at]) lineIdentity(effect.pattern, origin);
      } else if (effect.pattern === 'triple-row' || effect.pattern === 'triple-col') {
        const type = effect.pattern === 'triple-row' ? 'row' : 'col', line = type === 'row' ? Math.floor(at / 8) : at % 8;
        for (let offset = -1; offset <= 1; offset++) if (line + offset >= 0 && line + offset < 8)
          lineIdentity(type, at + offset * (type === 'row' ? 8 : 1));
      }
      else if (effect.pattern === 'cross') cross(0);
      else if (effect.pattern === 'triple-cross') { cross(1); identity('bomb', at); }
      else if (effect.pattern === 'blast') identity('bomb', at, { radius: 2 });
      else for (const type of unique(sourceTypes)) if (['row', 'col', 'bomb', 'rainbow'].includes(type)) identity(type);
    }
    if (!effects.length && removed.length) add({ type: 'match', at: removed[0] });
    return effects;
  }

  function describeFrame(frame = {}) {
    const effects = normalizeEffects(frame);
    const kinds = unique(effects.map(effect => effect.type));
    const identities = kinds.filter(kind => kind !== 'match' && kind !== 'combo').slice(0, 3);
    const sounds = identities.length ? [...identities] : kinds.includes('combo') ? [] : ['match'];
    if (kinds.includes('combo') || (frame.combo || 1) >= 3) sounds.push('combo');
    const pattern = effects.find(effect => effect.type === 'combo')?.pattern;
    const comboWeights = { 'rainbow-color': .19, 'rainbow-special': .36, 'rainbow-all': .48, cross: .3, 'triple-row': .4, 'triple-col': .4, 'triple-cross': .4, blast: .46 };
    const comboLifts = { 'rainbow-color': 0, 'rainbow-special': .5, 'rainbow-all': 2, cross: .3, 'triple-row': 1, 'triple-col': 1, 'triple-cross': 1, blast: 1.5 };
    return { effects, sounds: sounds.map(kind => ({
      kind, combo: (frame.combo || 1) + (kind === 'combo' ? comboLifts[pattern] || 0 : 0),
      volume: kind === 'combo' && sounds.length > 1 ? comboWeights[pattern] || .32 : sounds.length > 1 ? .58 : 1
    })) };
  }

  // One clear snapshot is one wave: multiple powers share this timeline.
  function timing(frame = {}, motion = true) {
    frame ||= {};
    const special = frame.kind === 'clear' && normalizeEffects(frame).some(effect => effect.type !== 'match');
    const effects = normalizeEffects(frame);
    const kinds = effects.map(effect => effect.type);
    const range = new Set(effects.filter(effect => effect.type !== 'match').flatMap(effect => effect.targets)).size;
    const combo = effects.find(effect => effect.type === 'combo');
    const strongerCombo = combo && combo.pattern !== 'rainbow-color';
    let duration = kinds.includes('rainbow') ? 1800 : kinds.includes('bomb') ? 1500 : 1200;
    if (strongerCombo) duration = ['rainbow-all','rainbow-special','triple-row','triple-col','triple-cross'].includes(combo.pattern) ? 2300 : 2000;
    if (range >= 40) duration = Math.max(duration, 2300);
    else if (range >= 24) duration = Math.max(duration, 2000);
    else if (range >= 16) duration = Math.max(duration, 1500);
    const preview = special && motion ? Math.round((duration - 190) * .22) : 0;
    const travel = special && motion ? duration - 190 - preview : 0;
    const clear = 190;
    return { special, preview, travel, clear, total: preview + travel + clear };
  }

  // Events at the same causal depth share a clock. A later hit starts the next
  // wave; future power-ups survive earlier impacts and cleared candy stays gone.
  function sequence(frame = {}) {
    if(frame.kind !== 'clear') return [frame];
    const raw=(frame.effects || []).filter(effect=>supported.includes(effect.type));
    if(!raw.some(effect=>effect.type!=='match')) return [frame];
    const allowed=new Set(frame.removed || []), removed=new Set(), ice=new Set(frame.iceBefore || [...(frame.ice || []),...(frame.broken || [])]);
    const board=(frame.board || []).map(tile=>tile?{...tile}:null), stages=[];
    for(const effect of raw) if(effect.type==='combo') for(const source of effect.sources || []) if(source.tile && validCell(source.at)) board[source.at]={...source.tile};
    // Rainbow combinations are one simultaneous activation. Keep every real
    // origin/range on the same clock rather than serializing converted candies.
    const rainbowCombo=raw.find(effect=>effect.type==='combo' && effect.pattern==='rainbow-special');
    if(rainbowCombo) return [{...frame,board,effects:raw.map(effect=>({...effect,sequential:true})),
      simultaneous:true,stageIndex:0,stageCount:1,triggerType:rainbowCombo?'combo':'bonus',activatedAt:rainbowCombo?.at ?? raw[0]?.at,causedBy:null,removedBefore:[]}];
    const byId=new Map(raw.filter(event=>event.id!==undefined).map(event=>[event.id,event])), depths=new Map();
    const depth=(event,seen=new Set())=>{
      if(depths.has(event))return depths.get(event);
      const parent=byId.get(event.causedBy);
      const value=!parent || seen.has(event) ? 0 : depth(parent,new Set([...seen,event]))+1;
      depths.set(event,value);return value;
    };
    const grouped=new Map();
    for(const event of raw){const wave=depth(event);if(!grouped.has(wave))grouped.set(wave,[]);grouped.get(wave).push(event);}
    const waves=[...grouped].sort(([a],[b])=>a-b).map(([,events])=>events);
    for(let index=0;index<waves.length;index++) {
      const events=waves[index], future=new Set(waves.slice(index+1).flat().filter(e=>['row','col','bomb','rainbow'].includes(e.type)).map(e=>e.at));
      const targets=unique(events.flatMap(event=>event.cells || event.targets || []).filter(at=>allowed.has(at) && !removed.has(at)));
      const cells=targets.filter(at=>!future.has(at));
      if(events.every(event=>event.type==='match') && !cells.length) continue;
      const current=board.map((tile,at)=>removed.has(at)?null:tile?{...tile}:null);
      const broken=[], priorIce=[...ice];
      for(const at of ice) if(cells.some(cell=>cell===at || (!board[cell]?.drop && (Math.abs(Math.floor(cell/8)-Math.floor(at/8))+Math.abs(cell%8-at%8)===1)))) {ice.delete(at);broken.push(at);}
      const effects=events.map(event=>({...event,cells:(event.cells || event.targets || []).filter(at=>allowed.has(at)),sequential:true}));
      stages.push({...frame,board:current,iceBefore:priorIce,ice:[...ice],removed:cells,broken,effects,created:[],simultaneous:events.length>1,stageIndex:stages.length,triggerType:events.length===1?events[0].type:'wave',activatedAt:events[0].at,activatedAts:events.map(event=>event.at),causedBy:events[0].causedBy ?? null,removedBefore:[...removed]});
      cells.forEach(at=>removed.add(at));
    }
    const remainder=[...allowed].filter(at=>!removed.has(at));
    if(remainder.length) stages.push({...frame,board:board.map((tile,at)=>removed.has(at)?null:tile),removed:remainder,effects:[{type:'match',at:remainder[0],cells:remainder}],stageIndex:stages.length,triggerType:'match',removedBefore:[...removed]});
    return stages.map(stage=>({...stage,stageCount:stages.length}));
  }

  const colorAt = (frame, at) => {
    const color = frame.board?.[at]?.color;
    return Number.isInteger(color) && color >= 0 ? palette[color % palette.length] : '#fff6d6';
  };

  // Pure drawing instructions keep target colors and ranges testable. Rainbow
  // paths read the original clear snapshot, before the app removes any candy.
  function describeVisuals(frame = {}) {
    const effects = normalizeEffects(frame), special = effects.some(effect => effect.type !== 'match');
    const targetCells = special ? unique(effects.filter(effect => effect.type !== 'match').flatMap(effect => effect.targets)) : [];
    const targets = targetCells.map(at => ({ at, color: colorAt(frame, at) }));
    const meteors = [], seen = new Set();
    const add = meteor => {
      const key = `${meteor.type}:${meteor.axis ?? ''}:${meteor.line ?? meteor.at}:${meteor.target ?? ''}`;
      if (!seen.has(key)) { seen.add(key); meteors.push(meteor); }
    };
    for (const effect of effects) {
      if (effect.type === 'row' || effect.type === 'col') {
        const vertical = effect.type === 'col';
        add({ type: effect.type, at: effect.at, axis: vertical ? 'y' : 'x',
          line: vertical ? effect.at % 8 : Math.floor(effect.at / 8), color: colorAt(frame, effect.at) });
      } else if (effect.type === 'rainbow' || effect.type === 'bomb') {
        for (const target of effect.targets) if (target !== effect.at) {
          add({ type: effect.type, at: effect.at, target, color: colorAt(frame, target) });
        }
      } else if (effect.type === 'combo' && !effects.some(other => ['row', 'col', 'bomb', 'rainbow'].includes(other.type))) {
        for (const target of effect.targets) if (target !== effect.at) {
          add({ type: 'combo', at: effect.at, target, color: colorAt(frame, target) });
        }
      }
    }
    return { special, targets, meteors };
  }

  // Values are deliberately exposed as data so sound identity can be verified
  // without audio hardware. All clips are synthesized locally, with a soft cap.
  function describeSound(kind = 'match', combo = 1) {
    const lift = 1 + clamp(combo - 1, 0, 5) * .065;
    const note = (frequency, at, duration, gain = .45, wave = 'sine', end) =>
      ({ frequency, at, duration, gain, wave, end });
    let notes, noise = false, duration;
    switch (kind) {
      case 'row':
        notes = [note(310, 0, .24, .35, 'triangle', 1280), note(830, .07, .18, .16, 'sine', 1570)]; duration = .3; break;
      case 'col':
        notes = [note(1420, 0, .25, .32, 'triangle', 340), note(1090, .07, .18, .15, 'sine', 520)]; duration = .3; break;
      case 'bomb':
        notes = [note(142, 0, .29, .65, 'sine', 46), note(78, .015, .23, .22, 'triangle', 35)]; noise = true; duration = .32; break;
      case 'rainbow':
        notes = [523, 659, 784, 1047, 1319].map((frequency, i) => note(frequency, i * .052, .21, .27)); duration = .45; break;
      case 'combo':
        notes = [392, 523, 659, 784].map((frequency, i) => note(frequency, i * .042, .24, .24, i % 2 ? 'sine' : 'triangle'));
        notes.push(note(170, 0, .23, .28, 'sine', 68)); duration = .42; break;
      case 'meteor-flight':
        notes = [note(380, 0, .64, .18, 'triangle', 1180), note(680, .12, .52, .1, 'sine', 1480)]; duration = .7; break;
      case 'meteor-hit':
        notes = [note(1180, 0, .12, .22, 'sine', 740), note(210, .015, .14, .16, 'triangle', 90)]; duration = .17; break;
      case 'win':
        notes = [523, 659, 784, 1047].map((frequency, i) => note(frequency, i * .09, .27, .3)); duration = .59; break;
      case 'invalid':
        notes = [note(240, 0, .09, .25, 'triangle'), note(195, .08, .12, .23, 'triangle')]; duration = .22; break;
      default:
        kind = 'match'; notes = [note(630, 0, .13, .4), note(945, .045, .14, .21)]; duration = .2;
    }
    return { kind, duration, noise, notes: notes.map(n => ({ ...n, frequency: n.frequency * lift, end: n.end && n.end * lift })) };
  }

  function installStyle(doc) {
    if (doc.getElementById('candy-feedback-style')) return;
    const style = doc.createElement('style');
    style.id = 'candy-feedback-style';
    style.textContent = `
      .candy-feedback-overlay{position:absolute;inset:0;z-index:8;pointer-events:none;overflow:hidden;border-radius:inherit;isolation:isolate}
      .candy-feedback-overlay svg{display:block;width:100%;height:100%;overflow:hidden;pointer-events:none}
      .candy-fx-path{fill:none;stroke-linecap:round;stroke-linejoin:round}
      .candy-fx-target{opacity:.78}
      .candy-fx-meteor{opacity:0}
      .candy-feedback-overlay[data-stage=travel] .candy-fx-meteor{animation:candy-fx-flight var(--meteor-travel,.78s) linear both}
      .candy-feedback-overlay[data-stage=impact] .candy-fx-target{opacity:.45}
      .candy-fx-spark{transform-box:fill-box;transform-origin:center;animation:candy-fx-spark .19s ease-out both}
      .candy-fx-range{opacity:.7}
      .candy-fx-static *{animation:none!important}
      @keyframes candy-fx-flight{0%{opacity:0}7%,88%{opacity:1}100%{opacity:0}}
      @keyframes candy-fx-spark{0%{transform:scale(.45);opacity:0}35%{transform:scale(1);opacity:.85}100%{transform:scale(1.15);opacity:0}}
      @media(prefers-reduced-motion:reduce){.candy-feedback-overlay *{animation:none!important}}
    `;
    doc.head.appendChild(style);
  }

  function create(options = {}) {
    const doc = typeof document === 'undefined' ? null : document;
    const enabledSound = options.enabledSound || (() => true);
    const enabledMotion = options.enabledMotion || (() => true);
    const getBoard = options.board || (() => doc && doc.getElementById('board'));
    let audio = null, master = null, compressor = null, overlay = null;
    let generation = 0, closed = false, lastSoundAt = -Infinity;
    const timers = new Set();
    const voices = new Set();
    const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

    function initAudio() {
      if (closed || !enabledSound()) return null;
      try {
        if (!audio) {
          const Audio = root.AudioContext || root.webkitAudioContext;
          if (!Audio) return null;
          audio = new Audio();
          master = audio.createGain(); master.gain.value = .13;
          compressor = audio.createDynamicsCompressor();
          compressor.threshold.value = -15; compressor.knee.value = 12; compressor.ratio.value = 5;
          master.connect(compressor); compressor.connect(audio.destination);
        }
        if (audio.state === 'suspended') audio.resume().catch(() => {});
        return audio;
      } catch (_) { return null; }
    }

    function release(voice) {
      voices.delete(voice);
      try { voice.source.disconnect(); voice.gain.disconnect(); } catch (_) {}
    }
    function stopVoice(voice) {
      try { voice.source.stop(); } catch (_) {}
      release(voice);
    }
    function addVoice(source, gain, starts, ends) {
      while (voices.size >= 24) stopVoice(voices.values().next().value);
      const voice = { source, gain };
      voices.add(voice); source.onended = () => release(voice);
      source.connect(gain); gain.connect(master); source.start(starts); source.stop(ends);
    }

    function playSignature(kind, combo, volume = 1) {
      const context = initAudio();
      if (!context || !enabledSound()) return;
      const signature = describeSound(kind, combo), now = context.currentTime + .007;
      signature.notes.forEach(note => {
        const source = context.createOscillator(), gain = context.createGain();
        const start = now + note.at, end = start + note.duration;
        source.type = note.wave; source.frequency.setValueAtTime(note.frequency, start);
        if (note.end) source.frequency.exponentialRampToValueAtTime(note.end, end);
        gain.gain.setValueAtTime(.0001, start);
        gain.gain.exponentialRampToValueAtTime(Math.max(.001, note.gain * volume), start + .009);
        gain.gain.exponentialRampToValueAtTime(.0001, end);
        addVoice(source, gain, start, end + .015);
      });
      if (signature.noise) {
        const length = Math.floor(context.sampleRate * .15);
        const buffer = context.createBuffer(1, length, context.sampleRate), samples = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length);
        const source = context.createBufferSource(), gain = context.createGain(); source.buffer = buffer;
        gain.gain.setValueAtTime(.13 * volume, now);
        gain.gain.exponentialRampToValueAtTime(.0001, now + .15);
        addVoice(source, gain, now, now + .155);
      }
    }

    function sound(kind = 'match', combo = 1) {
      if (closed || !enabledSound()) return;
      try { playSignature(kind, combo); } catch (_) { /* Audio is optional on restricted browsers. */ }
    }

    function later(callback, delay, token = generation) {
      const id = setTimeout(() => {
        timers.delete(id);
        if (!closed && token === generation) callback();
      }, delay);
      timers.add(id);
    }
    function removeOverlay() {
      generation++;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      if (overlay) { overlay.remove(); overlay = null; }
    }
    function clear() {
      removeOverlay();
      for (const voice of [...voices]) stopVoice(voice);
    }

    function draw(frame, effects, plan, motion) {
      if (!doc || closed) return;
      const requested = getBoard();
      if (!requested || !requested.isConnected) return;
      const board = requested.matches('.board') ? requested : requested.querySelector('.board') || requested;
      const host = board.closest('.board-wrap') || board;
      const scale=host.getBoundingClientRect().width/host.offsetWidth || 1;
      const rectOf=node=>{const r=node.getBoundingClientRect();return {left:r.left/scale,top:r.top/scale,width:r.width/scale,height:r.height/scale};};
      const hostRect = rectOf(host), boardRect = rectOf(board);
      if (!hostRect.width || !hostRect.height) return;
      const centers = Array.from({ length: 64 }, (_, i) => {
        const cell = board.querySelector(`[data-cell="${i}"]`);
        const rect = cell && rectOf(cell);
        return rect && rect.width ? {
          x: rect.left + rect.width / 2 - hostRect.left, y: rect.top + rect.height / 2 - hostRect.top,
          width: rect.width, height: rect.height
        } : {
          x: boardRect.left - hostRect.left + (i % 8 + .5) * boardRect.width / 8,
          y: boardRect.top - hostRect.top + (Math.floor(i / 8) + .5) * boardRect.height / 8,
          width: boardRect.width / 8, height: boardRect.height / 8
        };
      });
      const left = centers[0].x - centers[0].width * .45, right = centers[7].x + centers[7].width * .45;
      const top = centers[0].y - centers[0].height * .45, bottom = centers[56].y + centers[56].height * .45;
      const visuals = describeVisuals(frame), parts = [];
      const spark = (point, color, size, cls = 'candy-fx-spark') =>
        `<path class="candy-fx-path ${cls}" d="M${point.x - size} ${point.y}h${size * 2}m${-size} ${-size}v${size * 2}" stroke="${color}" stroke-width="2.2"/>`;
      if (plan.special) {
        for (const target of visuals.targets) {
          const p = centers[target.at], radius = Math.min(p.width, p.height) * .18;
          parts.push(`<rect class="candy-fx-target" data-target="${target.at}" data-color="${target.color}" x="${p.x - p.width * .45}" y="${p.y - p.height * .45}" width="${p.width * .9}" height="${p.height * .9}" rx="${radius}" fill="${target.color}" fill-opacity=".18" stroke="${target.color}" stroke-width="2.3"/>`);
        }
        const paths = new Set();
        // Dense combinations still mark every affected cell; their moving paths
        // are bounded so a full-board effect stays responsive on a phone.
        for (const meteor of visuals.meteors.slice(0, 192)) {
          const point = centers[meteor.at], endpoint = centers[meteor.target];
          let path;
          if (meteor.axis === 'x') path = `M${left} ${point.y}L${right} ${point.y}`;
          else if (meteor.axis === 'y') path = `M${point.x} ${top}L${point.x} ${bottom}`;
          else {
            const bend = meteor.type === 'rainbow' ? Math.min(point.width * .6, Math.abs(point.x - endpoint.x) * .16) : 0;
            path = `M${point.x} ${point.y}Q${(point.x + endpoint.x) / 2 + bend} ${(point.y + endpoint.y) / 2 - bend} ${endpoint.x} ${endpoint.y}`;
          }
          const pathKey = `${path}:${meteor.color}`;
          if (paths.has(pathKey)) continue;
          paths.add(pathKey);
          if (!motion) {
            parts.push(`<path class="candy-fx-path candy-fx-range" d="${path}" stroke="${meteor.color}" stroke-width="2"/>`);
            continue;
          }
          const size = Math.min(point.width, point.height), tail = size * (meteor.axis ? 1.35 : .72), head = Math.max(2.6, size * .105);
          parts.push(`<g class="candy-fx-meteor" data-meteor="${meteor.type}" data-target="${meteor.target ?? ''}" data-color="${meteor.color}"><g><animateMotion begin="indefinite" dur="${plan.travel}ms" path="${path}" rotate="auto" fill="freeze"/><path d="M${-tail} 0L0 0" stroke="${meteor.color}" stroke-width="${head * 2.4}" stroke-linecap="round" opacity=".26"/><path d="M${-tail * .65} 0L0 0" stroke="${meteor.color}" stroke-width="${head * 1.25}" stroke-linecap="round" opacity=".78"/><circle r="${head * 1.6}" fill="${meteor.color}" opacity=".4"/><circle r="${head}" fill="#fffdf3" stroke="${meteor.color}" stroke-width="1.3"/></g></g>`);
        }
      } else {
        const targets = unique(effects.flatMap(effect => effect.targets)).slice(0, 64);
        for (const target of targets) parts.push(spark(centers[target], '#fff8d8', centers[target].width * .19));
      }
      if (!parts.length) return;
      installStyle(doc);
      overlay = doc.createElement('div'); overlay.className = `candy-feedback-overlay${motion ? '' : ' candy-fx-static'}`;
      overlay.setAttribute('aria-hidden', 'true'); overlay.dataset.effect = unique(effects.map(effect => effect.type)).join(' ');
      overlay.style.setProperty('--meteor-travel', `${plan.travel}ms`);
      overlay.dataset.stage = plan.special && motion ? 'preview' : 'impact';
      overlay.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${hostRect.width} ${hostRect.height}" preserveAspectRatio="none">${parts.join('')}</svg>`;
      host.appendChild(overlay);
    }

    function play(frame) {
      const motion = !!enabledMotion() && !motionQuery?.matches;
      const plan = timing(frame, motion);
      if (closed || !frame || frame.kind !== 'clear') return plan;
      removeOverlay();
      const token = generation, { effects, sounds } = describeFrame(frame);
      draw(frame, effects, plan, motion);
      const time = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const allowSound = time - lastSoundAt > 55;
      if (allowSound) lastSoundAt = time;
      const signatures = entries => {
        if (!allowSound || !enabledSound()) return;
        for (const entry of entries) try { playSignature(entry.kind, entry.combo, entry.volume); } catch (_) {}
      };
      if (plan.special && motion) {
        later(() => {
          if (overlay) {
            overlay.dataset.stage = 'travel';
            for (const animation of overlay.querySelectorAll('animateMotion')) animation.beginElement?.();
          }
          const sweeps = sounds.filter(entry => !['bomb', 'combo'].includes(entry.kind));
          signatures(sweeps.length ? sweeps : [{ kind: 'meteor-flight', combo: frame.combo || 1, volume: .7 }]);
        }, plan.preview, token);
        later(() => {
          if (overlay) overlay.dataset.stage = 'impact';
          signatures([...sounds.filter(entry => ['bomb', 'combo'].includes(entry.kind)),
            { kind: 'meteor-hit', combo: frame.combo || 1, volume: .65 }]);
        }, plan.preview + plan.travel, token);
      } else signatures(sounds);
      later(removeOverlay, plan.total, token);
      return plan;
    }

    const unlock = () => { if (!closed && enabledSound()) initAudio(); };
    const visibility = () => { if (doc.hidden) clear(); };
    const resized = () => removeOverlay();
    const changedMotion = () => clear();
    if (doc) {
      doc.addEventListener('pointerdown', unlock, { passive: true });
      doc.addEventListener('keydown', unlock, { passive: true });
      doc.addEventListener('visibilitychange', visibility);
      root.addEventListener('resize', resized, { passive: true });
      motionQuery?.addEventListener?.('change', changedMotion);
    }
    function close() {
      clear(); closed = true;
      if (doc) {
        doc.removeEventListener('pointerdown', unlock); doc.removeEventListener('keydown', unlock);
        doc.removeEventListener('visibilitychange', visibility); root.removeEventListener('resize', resized);
        motionQuery?.removeEventListener?.('change', changedMotion);
      }
      if (audio && audio.state !== 'closed') audio.close().catch(() => {});
    }
    return { play, sound, clear, close };
  }

  return { create, describeSound, normalizeEffects, describeFrame, describeVisuals, timing, sequence };
});
