(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./level-rules.js') : root.CandyLevels, typeof module === 'object' && module.exports ? require('./collections-data.js') : root.CandyCollections);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Candy = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (levelRules, collectionData) {
  'use strict';
  const SIZE = 8, CELLS = 64;
  const names = ['草莓糖', '柠檬糖', '蓝莓糖', '青苹果糖', '葡萄糖', '橘子糖'];
  const chapters = ['糖果花园', '柠檬溪谷', '薄荷森林', '莓果山丘', '星糖城堡'];
  const chapterRules = [
    { colors: 5, moves: { color: 25, ice: 25, collect: 25 }, targets: { color: 30, ice: 8, collect: 3 }, spawnEvery: 4,
      difficulty: '简单', description: '五色入门，先热身再挑战；第 6 关放松，第 10 关规划落点。', representatives: [1, 9, 5] },
    { colors: 6, moves: { color: 24, ice: 24, collect: 22 }, targets: { color: 36, ice: 10, collect: 6 }, spawnEvery: 2,
      difficulty: '普通', description: '增加第六色，穿过横向冰带，沿小熊糖通道练习竖糖。', representatives: [11, 12, 15] },
    { colors: 6, moves: { color: 22, ice: 22, collect: 21 }, targets: { color: 42, ice: 12, collect: 7 }, spawnEvery: 1,
      difficulty: '进阶', description: '冰块分布更丰富，留意清除顺序；章末集中挑战解冻。', representatives: [22, 24, 25] },
    { colors: 6, moves: { color: 20, ice: 20, collect: 20 }, targets: { color: 48, ice: 16, collect: 8 }, spawnEvery: 1,
      difficulty: '困难', description: '收集目标增加，舒缓关后逐步加压，章末考验多通道落点。', representatives: [31, 33, 35] },
    { colors: 6, moves: { color: 18, ice: 18, collect: 19 }, targets: { color: 54, ice: 20, collect: 9 }, spawnEvery: 1,
      difficulty: '挑战', description: '目标更高，横竖冰带与多通道交替，善用特殊糖完成收官。', representatives: [41, 42, 45] }
  ];
  function chapterInfo(index) {
    if (!Number.isInteger(index) || index < 0 || index >= chapters.length) throw new Error('章节不存在');
    const rule = chapterRules[index];
    return { index, name: chapters[index], ...rule, moves: { ...rule.moves }, targets: { ...rule.targets },
      representatives: [...rule.representatives], representativeTypes: ['color', 'ice', 'collect'] };
  }
  const prices = { hammer: 100, shuffle: 80, moves: 150 };
  const cloneBoard = b => b.map(t => t ? { ...t } : null);
  const adjacent = (a, b) => Math.abs(Math.floor(a / 8) - Math.floor(b / 8)) + Math.abs(a % 8 - b % 8) === 1;
  const neighbors = i => [i - 8, i + 8, i % 8 ? i - 1 : -1, i % 8 < 7 ? i + 1 : -1].filter(n => n >= 0 && n < 64);
  const starThresholds = { color: [15000, 24000], ice: [5000, 9000], collect: [20000, 33000] };
  function scoreStars(score, config) {
    const cfg = typeof config === 'number' ? levelConfig(config) : config;
    if (!Number.isFinite(score) || score <= 0) return 0;
    return 1 + cfg.starScores.filter(threshold => score >= threshold).length;
  }
  function legacyLevelConfig(id) {
    if (!Number.isInteger(id) || id < 1 || id > 50) throw new Error('关卡不存在');
    const type = id === 30 ? 'ice' : id % 5 === 0 ? 'collect' : id >= 8 && id % 3 === 0 ? 'ice' : 'color';
    const chapterIndex = Math.floor((id - 1) / 10), rule = chapterRules[chapterIndex];
    const colors = rule.colors;
    const moves = id === 30 ? 20 : rule.moves[type];
    const target = rule.targets[type] + (type === 'color' ? Math.floor(((id - 1) % 10) / 4) * 2 : 0);
    const ice = type === 'ice' ? Array.from({ length: target }, (_, n) => 24 + n) : [];
    return { id, type, colors, moves, target, starScores: [...starThresholds[type]], color: (id - 1) % colors, ice, chapterIndex, spawnEvery: rule.spawnEvery,
      reward: id === 30 ? 120 : id <= 10 ? 50 : id <= 30 ? 80 : 120,
      item: id === 30 ? 'shuffle' : id % 15 === 0 ? 'hammer' : id % 10 === 0 ? 'shuffle' : null,
      difficulty: rule.difficulty, chapter: chapters[chapterIndex] };
  }
  function levelConfig(id) { return levelRules.adjust(legacyLevelConfig(id)); }
  function findMatches(board) {
    const groups = [];
    for (let direction = 0; direction < 2; direction++) {
      for (let line = 0; line < 8; line++) {
        let run = [];
        for (let n = 0; n <= 8; n++) {
          const pos = direction ? n * 8 + line : line * 8 + n;
          const tile = n < 8 ? board[pos] : null;
          if (tile && !tile.drop && tile.color >= 0 && (!run.length || board[run[0]].color === tile.color)) run.push(pos);
          else {
            if (run.length >= 3) groups.push({ cells: run, direction: direction ? 'col' : 'row' });
            run = tile && !tile.drop && tile.color >= 0 ? [pos] : [];
          }
        }
      }
    }
    return groups;
  }
  class Game {
    constructor(id, random = Math.random, { randomDrops = true, collection = 'flowers' } = {}) {
      this.config = levelConfig(id); this.random = random; this.randomDrops = randomDrops; this.sequence = 0;
      this.dropCount = 0; this.collection = collectionTypes.includes(collection) ? collection : 'flowers';
      this.board = []; this.ice = new Set(this.config.ice); this.moves = this.config.moves;
      this.progress = 0; this.score = 0; this.combo = 0; this.maxCombo = 0;
      this.comboCoins = 0; this.turns = 0; this.spawned = 0; this.state = 'playing';
      this.bonusComplete = false; this.bonusUsed = 0;
      this.specialBonusIds = null; this.specialBonusComplete = false;
      this.collectedItems = { hammer: 0, shuffle: 0, moves: 0 };
      this.awardedItems = { hammer: 0, shuffle: 0, moves: 0 };
      this.pickupRun = `run-${globalThis.crypto?.randomUUID?.() || Date.now()+'-'+Math.random().toString(36).slice(2)}`;
      this.used = { hammer: 0, shuffle: 0, moves: 0 }; this.startedAt = Date.now();
      this.generate();
    }
    tile(color = Math.floor(this.random() * this.config.colors), special = null) { return { id: ++this.sequence, color, special }; }
    // Inventory tools occupy a cell and never participate in color matches.
    addRandomDrop(at) {
      // Keep extra moves rarer: hammer 45%, shuffle 45%, extra moves 10%.
      const roll = this.random(), item = roll < .45 ? 'hammer' : roll < .9 ? 'shuffle' : 'moves';
      this.board[at] = {...this.board[at], color: -3, special: null, drop: item};
      this.dropCount++;
      return { type: 'pickup', item, at, random: true };
    }
    generate() {
      const opening = levelRules.openingColors(this.config, this.random);
      if (opening) {
        this.board = opening.map(color => this.tile(color));
        if (this.config.type === 'collect') { this.board[this.config.collectStart ?? 3] = this.tile(-1, 'star'); this.spawned = 1; }
        if (!findMatches(this.board).length && this.hint()) return;
      }
      for (let attempt = 0; attempt < 200; attempt++) {
        this.board = [];
        for (let i = 0; i < 64; i++) {
          const options = Array.from({ length: this.config.colors }, (_, c) => c).filter(c =>
            !(i % 8 > 1 && this.board[i - 1]?.color === c && this.board[i - 2]?.color === c) &&
            !(i > 15 && this.board[i - 8]?.color === c && this.board[i - 16]?.color === c));
          this.board.push(this.tile(options[Math.floor(this.random() * options.length)]));
        }
        if (this.config.type === 'collect') { this.board[this.config.collectStart ?? 3] = this.tile(-1, 'star'); this.spawned = 1; }
        if (this.hint()) {
          return;
        }
      }
      throw new Error('棋盘生成失败，请重试');
    }
    canSwap(a, b) {
      return this.state === 'playing' && adjacent(a, b) && this.board[a] && this.board[b] && !this.ice.has(a) && !this.ice.has(b);
    }
    isCombo(a, b) {
      const x = this.board[a], y = this.board[b];
      if (x.drop || y.drop || x.special === 'star' || y.special === 'star') return false;
      return x.special === 'rainbow' || y.special === 'rainbow' ||
        (x.special && y.special && x.special !== 'star' && y.special !== 'star');
    }
    hint() {
      for (let a = 0; a < 64; a++) for (const b of [a + 1, a + 8]) {
        if (b >= 64 || !this.canSwap(a, b)) continue;
        if (this.isCombo(a, b)) return [a, b];
        [this.board[a], this.board[b]] = [this.board[b], this.board[a]];
        const matches = findMatches(this.board);
        [this.board[a], this.board[b]] = [this.board[b], this.board[a]];
        if (matches.length) return [a, b];
      }
      return null;
    }
    snapshot(kind, extra = {}) { return { kind, board: cloneBoard(this.board), ice: [...this.ice], score: this.score, moves: this.moves, progress: this.progress, effects: [], created: [], pickupTotals: {...this.collectedItems}, ...extra }; }
    serialize() {
      if(this.state!=='playing')return null;
      const fields=['sequence','moves','progress','score','combo','maxCombo','comboCoins','turns','spawned','lastSpawnTurn','bonusUsed','startedAt','pickupRun','randomDrops'];
      return {version:1,rulesVersion:this.config.rulesVersion ?? 1,id:this.config.id,state:'playing',collection:this.collection,dropCount:this.dropCount,board:cloneBoard(this.board),ice:[...this.ice],
        ...Object.fromEntries(fields.map(key=>[key,this[key] ?? (key==='lastSpawnTurn'?-1:0)])),
        collectedItems:{...this.collectedItems},awardedItems:{...this.awardedItems},used:{...this.used}};
    }
    static restore(saved, random=Math.random) {
      if(!saved || saved.version!==1 || saved.state!=='playing' || !Number.isInteger(saved.id) || saved.id<1 || saved.id>50)return null;
      if(!/^run-[A-Za-z0-9-]{1,90}$/.test(saved.pickupRun) || !Array.isArray(saved.board) || saved.board.length!==64 || !Array.isArray(saved.ice))return null;
      if(saved.rulesVersion!==undefined && ![1,2].includes(saved.rulesVersion))return null;
      const config=saved.rulesVersion===2?levelConfig(saved.id):legacyLevelConfig(saved.id),validCount=(n,max=1e9)=>Number.isInteger(n)&&n>=0&&n<=max;
      const ids=new Set(),specials=['row','col','bomb','rainbow','star'];
      for(const tile of saved.board) {
        if(!tile || !validCount(tile.id) || !tile.id || ids.has(tile.id))return null;
        ids.add(tile.id);
        if(tile.drop) {if(!Object.hasOwn(prices,tile.drop)||tile.color!==-3||tile.special!==null)return null;}
        else if(tile.special==='star') {if(config.type!=='collect'||tile.color!==-1)return null;}
        else if(tile.special==='rainbow') {if(tile.color!==-2)return null;}
        else if(!validCount(tile.color,config.colors-1) || tile.special!==null&&!specials.includes(tile.special))return null;
      }
      if(saved.ice.some(i=>!validCount(i,63)) || new Set(saved.ice).size!==saved.ice.length || findMatches(saved.board).length)return null;
      const fields=['sequence','moves','progress','score','combo','maxCombo','comboCoins','turns','spawned','bonusUsed','startedAt'];
      if(fields.some(key=>!validCount(saved[key],key==='startedAt'?Number.MAX_SAFE_INTEGER:1e9)) || saved.sequence<Math.max(...ids) || !saved.moves || saved.progress>=config.target)return null;
      if(!Number.isInteger(saved.lastSpawnTurn)||saved.lastSpawnTurn < -1||saved.lastSpawnTurn>saved.turns)return null;
      for(const group of ['collectedItems','awardedItems','used'])if(!saved[group]||Object.keys(prices).some(item=>!validCount(saved[group][item],100000)))return null;
      if(Object.keys(prices).some(item=>saved.awardedItems[item]>saved.collectedItems[item]))return null;
      const game=Object.create(Game.prototype);
      Object.assign(game,Object.fromEntries(fields.map(key=>[key,saved[key]])),{config,random,state:'playing',
        collection:collectionTypes.includes(saved.collection)?saved.collection:'flowers',
        dropCount:Math.max(validCount(saved.dropCount)?saved.dropCount:0,saved.board.filter(tile=>tile.drop).length+Object.values(saved.collectedItems).reduce((a,b)=>a+b,0)),
        board:saved.board.map(tile=>({id:tile.id,color:tile.color,special:tile.special,...(tile.drop?{drop:tile.drop}:{})})),
        ice:new Set(saved.ice),lastSpawnTurn:saved.lastSpawnTurn,pickupRun:saved.pickupRun,randomDrops:saved.randomDrops!==false,
        bonusComplete:false,bonusUsed:saved.bonusUsed,specialBonusIds:null,specialBonusComplete:false,
        collectedItems:{...saved.collectedItems},awardedItems:{...saved.awardedItems},used:{...saved.used}});
      return game.hint()?game:null;
    }
    swap(a, b) {
      if (!this.canSwap(a, b)) return { valid: false, reason: 'locked', frames: [] };
      const combo = this.isCombo(a, b);
      [this.board[a], this.board[b]] = [this.board[b], this.board[a]];
      if (!combo && !findMatches(this.board).length) {
        const frame = this.snapshot('invalid', { pair: [a, b] });
        [this.board[a], this.board[b]] = [this.board[b], this.board[a]];
        return { valid: false, reason: 'no-match', frames: [frame] };
      }
      this.moves--; this.turns++; this.combo = 0;
      const frames = [this.snapshot('swap')]; let created = false;
      if (combo) {
        this.combo = 1;
        // Capture sources before comboArea consumes their individual powers.
        const sources = [a, b].map(at => ({ type: this.board[at].special || 'normal', at, tile: {...this.board[at]} }));
        const sourceTypes = sources.map(source => source.type), area = this.comboArea(a, b);
        const pattern = sourceTypes.includes('rainbow') ? sourceTypes.every(type => type === 'rainbow') ? 'rainbow-all' : sourceTypes.includes('normal') ? 'rainbow-color' : 'rainbow-special'
          : sourceTypes.every(type => type === 'bomb') ? 'blast' : sourceTypes.includes('bomb') ? sourceTypes.includes('row') ? 'triple-row' : 'triple-col'
          : sourceTypes.every(type => type === 'row') ? 'row' : sourceTypes.every(type => type === 'col') ? 'col' : 'cross';
        this.clear(area, new Map(), frames, [{ type: 'combo', at: b, cells: [...area], sources, sourceTypes, pattern }]); this.fill(frames);
      }
      created = this.resolve(frames, [b, a]);
      this.finish(frames);
      return { valid: true, frames, created, combo: this.combo };
    }
    comboArea(a, b) {
      const x = this.board[a], y = this.board[b], area = new Set([a, b]);
      const addRect = (center, radius) => {
        const r = Math.floor(center / 8), c = center % 8;
        for (let row = Math.max(0, r - radius); row <= Math.min(7, r + radius); row++)
          for (let col = Math.max(0, c - radius); col <= Math.min(7, c + radius); col++) area.add(row * 8 + col);
      };
      if (x.special === 'rainbow' || y.special === 'rainbow') {
        const partner = x.special === 'rainbow' ? y : x;
        const both = partner.special === 'rainbow';
        this.board.forEach((t, i) => { if (t && t.special !== 'star' && (both || t.color === partner.color)) {
          if (!both && partner.special && partner.special !== 'star') t.special = partner.special;
          area.add(i);
        } });
      } else if (x.special === 'bomb' && y.special === 'bomb') addRect(b, 2);
      else if (x.special === 'bomb' || y.special === 'bomb') {
        const horizontal = x.special === 'row' || y.special === 'row';
        const line = horizontal ? Math.floor(b / 8) : b % 8;
        for (let i = 0; i < 64; i++) if (Math.abs((horizontal ? Math.floor(i / 8) : i % 8) - line) <= 1) area.add(i);
      } else if (x.special === y.special && ['row', 'col'].includes(x.special)) {
        // Each stripe keeps its own line; coincident lines are cleared once.
        const horizontal = x.special === 'row', lineOf = i => horizontal ? Math.floor(i / 8) : i % 8;
        const lines = new Set([lineOf(a), lineOf(b)]);
        for (let i = 0; i < 64; i++) if (lines.has(lineOf(i))) area.add(i);
      } else {
        for (let i = 0; i < 64; i++) if (Math.floor(i / 8) === Math.floor(b / 8) || i % 8 === b % 8) area.add(i);
      }
      // Combination sources have already contributed their combined effect.
      x.special = null; y.special = null;
      return area;
    }
    resolve(frames, preferred = []) {
      let created = false;
      for (let safety = 0; safety < 100; safety++) {
        const groups = findMatches(this.board);
        if (!groups.length) break;
        this.combo++; const area = new Set(groups.flatMap(g => g.cells)); const spawns = new Map();
        // Merge crossing runs before deciding the resulting power-up.
        const components = [];
        for (const group of groups) {
          const touches = components.filter(c => group.cells.some(i => c.cells.has(i)));
          const merged = { cells: new Set(group.cells), groups: [group] };
          for (const part of touches) { part.cells.forEach(i => merged.cells.add(i)); merged.groups.push(...part.groups); components.splice(components.indexOf(part), 1); }
          components.push(merged);
        }
        for (const component of components) {
          const straight5 = component.groups.find(g => g.cells.length >= 5);
          const four = component.groups.find(g => g.cells.length >= 4);
          const crossing = component.groups.length > 1;
          if (this.suppressSpecialSpawns || !straight5 && !crossing && !four) continue;
          const cells = [...component.cells];
          const at = preferred.find(i => component.cells.has(i)) ?? cells[Math.floor(cells.length / 2)];
          const special = straight5 ? 'rainbow' : crossing ? 'bomb' : four.direction;
          spawns.set(at, this.tile(special === 'rainbow' ? -2 : this.board[at].color, special)); created = true;
        }
        this.clear(area, spawns, frames, groups.map(group => ({ type: 'match', at: group.cells[0], cells: [...group.cells], direction: group.direction }))); this.fill(frames); preferred = [];
      }
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboCoins = Math.min(50, this.comboCoins + Math.floor(this.combo / 3) * 10);
      return created;
    }
    clear(area, spawns, frames, initialEffects = []) {
      const effects = initialEffects.length ? initialEffects : [{ type: 'match', at: [...area][0], cells: [...area] }];
      const iceBefore = [...this.ice], causes = new Map();
      effects.forEach((effect,id) => { effect.id=id; effect.causedBy=null; for(const cell of effect.cells) if(!causes.has(cell)) causes.set(cell,id); });
      const queue = [...area], triggered = new Set();
      for (let cursor = 0; cursor < queue.length; cursor++) {
        const i = queue[cursor], tile = this.board[i];
        if (!tile || triggered.has(i)) continue;
        triggered.add(i);
        const add = n => { if (n >= 0 && n < 64 && !area.has(n)) { area.add(n); queue.push(n); causes.set(n,effect.id); } };
        const effect = ['row', 'col', 'bomb', 'rainbow'].includes(tile.special) ? { type: tile.special, at: i, cells: [i], id:effects.length, causedBy:causes.get(i) ?? null } : null;
        if (effect) effects.push(effect);
        const affect = n => { if (n >= 0 && n < 64) { if (!effect.cells.includes(n)) effect.cells.push(n); add(n); } };
        if (tile.special === 'row') for (let c = 0; c < 8; c++) affect(Math.floor(i / 8) * 8 + c);
        if (tile.special === 'col') for (let r = 0; r < 8; r++) affect(r * 8 + i % 8);
        if (tile.special === 'bomb') {
          for (let r = Math.max(0, Math.floor(i / 8) - 1); r <= Math.min(7, Math.floor(i / 8) + 1); r++)
            for (let c = Math.max(0, i % 8 - 1); c <= Math.min(7, i % 8 + 1); c++) affect(r * 8 + c);
        }
        if (tile.special === 'rainbow') {
          const color = Math.floor(this.random() * this.config.colors);
          effect.color = color;
          this.board.forEach((t, p) => { if (t?.color === color) affect(p); });
        }
      }
      // A collectible can only be collected by falling through the bottom.
      area.forEach(i => { if (this.board[i]?.special === 'star') area.delete(i); });
      // Only a cleared candy can collect neighboring tools; tools do not collect each other.
      for(const at of [...area]) if(this.board[at] && !this.board[at].drop) {
        for(const near of neighbors(at)) if(Object.hasOwn(prices,this.board[near]?.drop)) {
          area.add(near);
          const cause=effects.find(e=>e.id===causes.get(at)) || effects[0];
          if(!cause.cells.includes(near))cause.cells.push(near);
        }
      }
      const pickups = [];
      for(const at of area) {const tile=this.board[at];if(tile && Object.hasOwn(prices,tile.drop)) {this.collectedItems[tile.drop]++;pickups.push({item:tile.drop,at,id:tile.id});}}
      const broken = new Set();
      for (const i of area) for (const near of this.board[i]?.drop ? [i] : [i, ...neighbors(i)]) if (this.ice.has(near)) broken.add(near);
      broken.forEach(i => this.ice.delete(i));
      if (this.config.type === 'ice') this.progress += broken.size;
      for (const i of area) {
        if (spawns.has(i) || this.board[i]?.drop) continue;
        if (this.board[i]?.color === this.config.color && this.config.type === 'color') this.progress++;
        this.score += 60 * Math.max(1, this.combo);
      }
      effects.forEach(effect => { effect.cells = effect.cells.filter(i => area.has(i)); });
      if (broken.size) effects.push({ type: 'ice', at: [...broken][0], cells: [...broken] });
      const created = [...spawns].map(([at, tile]) => ({ type: tile.special, at }));
      frames.push(this.snapshot('clear', { removed: [...area], combo: this.combo, broken: [...broken], iceBefore, effects: effects.filter(effect => effect.cells.length), created, pickups }));
      area.forEach(i => { this.board[i] = spawns.get(i) || null; });
      this.captureWinSpecials();
    }
    fill(frames) {
      const before = cloneBoard(this.board);
      const previousIds = new Set(this.board.filter(Boolean).map(tile => tile.id));
      const fall = () => {
        for (let c = 0; c < 8; c++) {
          const keep = [];
          for (let r = 7; r >= 0; r--) {
            const at = r * 8 + c;
            if (this.board[at]) keep.push(this.board[at]);
          }
          for (let r = 7; r >= 0; r--) {
            const at = r * 8 + c;
            this.board[at] = keep[7 - r] || this.tile();
          }
        }
      };
      const effects = [], created = [];
      fall();
      for (let times = 0; times < 8; times++) {
        const bottom = Array.from({ length: 8 }, (_, c) => 56 + c).filter(i => this.board[i]?.special === 'star');
        if (!bottom.length) break;
        bottom.forEach(i => { this.board[i] = null; this.progress++; this.score += 500; effects.push({ type: 'collect', at: i, cells: [i] }); });
        this.captureWinSpecials(); fall();
      }
      if (this.config.type === 'collect' && this.turns >= this.config.spawnEvery && this.lastSpawnTurn !== this.turns && this.spawned < Math.min(this.config.target, 1 + Math.floor(this.turns / this.config.spawnEvery))) {
        const options = Array.from({ length: 8 }, (_, c) => c).filter(c => (!this.config.collectColumns || this.config.collectColumns.includes(c)) && this.board[c] && !this.board[c].special && !this.board[c].drop);
        if (options.length) { const at = options[Math.floor(this.random() * options.length)]; this.board[at] = this.tile(-1, 'star'); this.spawned++; this.lastSpawnTurn = this.turns; created.push({ type: 'star', at }); }
      }
      // Half-percent chance per newly refilled candy, with a lifetime cap of two per round.
      // Won boards resolve their remaining powers and meteor rewards without new random gifts.
      if (this.randomDrops && this.state === 'playing') {
        for (let at = 0; at < 64 && this.dropCount < 2; at++) {
          const tile = this.board[at];
          if (!previousIds.has(tile.id) && !tile.special && !tile.drop && !this.ice.has(at) && this.random() < .005) {
            created.push(this.addRandomDrop(at));
          }
        }
      }
      const origins = new Map(before.flatMap((tile, at) => tile ? [[tile.id, at]] : [])), movements = [];
      for (let column = 0; column < 8; column++) {
        const arrivals = this.board.flatMap((tile, at) => at % 8 === column && !origins.has(tile.id) ? [at] : []);
        for (let row = 0; row < 8; row++) {
          const at = row * 8 + column, tile = this.board[at], origin = origins.get(tile.id);
          const fromRow = origin === undefined ? arrivals.indexOf(at) - arrivals.length : Math.floor(origin / 8);
          if (fromRow !== row) movements.push({ id: tile.id, at, column, fromRow, toRow: row, fresh: origin === undefined });
        }
      }
      frames.push(this.snapshot('fall', { before, movements, effects, created }));
    }
    shuffle(frames = []) {
      const originals = cloneBoard(this.board);
      for (let attempt = 0; attempt < 400; attempt++) {
        this.board = cloneBoard(originals);
        for (let i = 63; i > 0; i--) {
          const j = Math.floor(this.random() * (i + 1));
          [this.board[i], this.board[j]] = [this.board[j], this.board[i]];
        }
        if (!findMatches(this.board).length && this.hint()) { frames.push(this.snapshot('shuffle', {before: originals})); return frames; }
      }
      // Fresh base colors are a bounded fallback; retain every special and collectible.
      this.generate(false);
      const specials = originals.filter(t => t?.special || t?.drop);
      this.board = this.board.map(t => t?.special === 'star' ? this.tile() : t);
      specials.forEach((t, i) => { this.board[i * 7 % 64] = t; });
      this.spawned = this.config.type === 'collect' ? this.progress + specials.filter(t => t.special === 'star').length : 0;
      this.resolve(frames); frames.push(this.snapshot('shuffle', {before: originals})); return frames;
    }
    finish(frames) {
      if (this.progress >= this.config.target) {
        this.state = 'won'; this.captureWinSpecials();
        this.specialBonusComplete = !this.hasPendingSpecialBonus();
        this.bonusComplete = this.moves <= 0 && this.specialBonusComplete;
      }
      else if (this.moves <= 0) this.state = 'lost';
      else if (!this.hint()) this.shuffle(frames);
    }
    use(item, position) {
      if (this.state !== 'playing' || !Object.hasOwn(prices, item)) return null;
      if (item === 'hammer' && (!Number.isInteger(position) || !this.board[position] || this.board[position].special === 'star')) return null;
      const frames = []; this.used[item]++; this.combo = 0;
      if (item === 'moves') this.moves += 5;
      if (item === 'shuffle') this.shuffle(frames);
      if (item === 'hammer') { this.combo = 1; this.clear(new Set([position]), new Map(), frames); this.fill(frames); this.resolve(frames); }
      this.finish(frames); return frames;
    }
    captureWinSpecials() {
      if (this.specialBonusIds !== null || this.progress < this.config.target && this.state !== 'won') return;
      // Freeze identities at the first completed objective, before refill cascades
      // can create additional powers. Positions may change until activation.
      this.specialBonusIds = this.board.filter(tile => ['row', 'col', 'bomb', 'rainbow'].includes(tile?.special)).map(tile => tile.id);
    }
    hasPendingSpecialBonus() {
      if (this.specialBonusComplete) return false;
      const ids = this.specialBonusIds === null ? null : new Set(this.specialBonusIds);
      return this.board.some(tile => ['row', 'col', 'bomb', 'rainbow'].includes(tile?.special) && (!ids || ids.has(tile.id)));
    }
    nextSpecialBonus() {
      if (this.state !== 'won' || this.specialBonusComplete || this.settled) return [];
      this.captureWinSpecials();
      const frames = [];
      const ids = new Set(this.specialBonusIds);
      const pending = this.board.flatMap((tile, at) => tile && ids.has(tile.id) && ['row', 'col', 'bomb', 'rainbow'].includes(tile.special) ? [at] : []);
      if (pending.length) {
        // Every remaining original power shares one activation wave. Identities
        // still exclude newly generated powers from this first sweep.
        this.combo = 1;
        this.clear(new Set(pending), new Map(), frames);
        this.fill(frames); this.resolve(frames);
      }
      this.specialBonusComplete = true;
      if (this.moves <= 0) this.bonusComplete = true;
      return frames.map(frame => ({ ...frame, bonus: true, bonusPhase: 'specials' }));
    }
    nextBonus() {
      if (this.state !== 'won' || this.settled) return [];
      const specialFrames = this.nextSpecialBonus();
      if (this.bonusComplete) return specialFrames;
      const eligible = this.board.flatMap((tile, at) => tile && tile.special !== 'star' ? [at] : []);
      if (this.moves <= 0 || !eligible.length) { this.moves = 0; this.bonusComplete = true; return specialFrames; }
      const count = this.moves, targets = []; let pool = [...eligible];
      for (let i=0;i<count;i++) {
        if (!pool.length) pool = [...eligible];
        const at = Math.min(pool.length - 1, Math.floor(this.random() * pool.length));
        targets.push(pool.splice(at, 1)[0]);
      }
      this.moves = 0; this.bonusUsed += count; this.combo = 1;
      const frames = [this.snapshot('bonus-shot', { target: targets[0], targets, count, simultaneous: true, bonus: true })];
      this.clear(new Set(targets), new Map(), frames);
      frames[1].simultaneous = true;
      this.fill(frames); this.resolve(frames);
      this.bonusComplete = true;
      return [...specialFrames, ...frames.map(frame => ({ ...frame, bonus: true, bonusPhase: 'moves' }))];
    }
    hasRemainingSpecials() { return this.board.some(tile => ['row', 'col', 'bomb', 'rainbow'].includes(tile?.special)); }
    nextCleanup() {
      if (this.state !== 'won' || !this.bonusComplete || this.settled || this.cleanupComplete) return [];
      const pending = this.board.flatMap((tile, at) => ['row', 'col', 'bomb', 'rainbow'].includes(tile?.special) ? [at] : []);
      const frames = [];
      this.suppressSpecialSpawns = true;
      try {
        if (pending.length) {
          this.combo = 1;
          this.clear(new Set(pending), new Map(), frames); this.fill(frames); this.resolve(frames);
        }
        this.cleanupComplete = true;
      } finally { this.suppressSpecialSpawns = false; }
      return frames.map(frame => ({ ...frame, bonus: true, bonusPhase: 'cleanup' }));
    }
    get stars() { return Math.max(this.state === 'won' ? 1 : 0, scoreStars(this.score, this.config)); }
  }
  const DAY = 86400000, ENERGY_INTERVAL = 30 * 60 * 1000;
  const TEST_UNLIMITED_ENERGY = false;
  // Temporary access only: saved progression remains intact when this is disabled.
  const TEST_ALL_LEVELS_UNLOCKED = false;
  function dateKey(now) { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  function yesterdayKey(now) { const d = new Date(now); d.setDate(d.getDate() - 1); return dateKey(d); }
  const collectionTypes = ['flowers', 'animals', 'trees'];
  const COLLECTION_ORDER_VERSION = 2;
  const legacyTreeLevels = new Map(collectionData.trees.map((entry,index)=>[entry.legacyId,index+1]));
  function normalizeCollections(p) {
    if (!p.collections) p.collections = { flowers:Object.keys(p.stars || {}).filter(id=>p.stars[id]>0).map(Number), animals:[], trees:[] };
    for (const type of collectionTypes) p.collections[type] = [...new Set((Array.isArray(p.collections[type])?p.collections[type]:[]).filter(id=>Number.isInteger(id)&&id>=1&&id<=50))].sort((a,b)=>a-b);
    if(p.collectionOrderVersion!==COLLECTION_ORDER_VERSION){p.collections.trees=p.collections.trees.map(id=>legacyTreeLevels.get(id)||id).sort((a,b)=>a-b);p.collectionOrderVersion=COLLECTION_ORDER_VERSION;}
    if (!collectionTypes.includes(p.selectedCollection)) p.selectedCollection='flowers';
  }
  function newProfile(now = Date.now()) {
    return { version: 1, coins: 0, energy: 5, energyAt: now, unlocked: 1, lastLevel: 1, stars: {}, inventory: { hammer: 2, shuffle: 2, moves: 2 }, pickupReceipts: {}, settledRuns: [], guide: false, seenSpecials: [],
      collectionOrderVersion:COLLECTION_ORDER_VERSION, selectedCollection:'flowers', collections:{flowers:[],animals:[],trees:[]},
      dailyDate: '', dailyStreak: 0, streak: 0, settings: { sound: true, motion: true }, events: [], active: null, temporary: null };
  }
  function normalizeProfile(value, now = Date.now()) {
    const p = newProfile(now), n = (v, min, max, fallback) => Number.isFinite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : fallback;
    if (!value || value.version !== 1) return p;
    p.coins = n(value.coins, 0, 10000000, 0); p.energy = n(value.energy, 0, 5, 5);
    p.energyAt = n(value.energyAt, 0, now, now); p.unlocked = n(value.unlocked, 1, 50, 1);
    p.lastLevel = n(value.lastLevel, 1, 50, p.unlocked);
    for (let i = 1; i <= 50; i++) if (value.stars?.[i]) p.stars[i] = n(value.stars[i], 1, 3, 1);
    p.collectionOrderVersion=value.collectionOrderVersion;p.collections=value.collections ? {...value.collections} : null; p.selectedCollection=value.selectedCollection; normalizeCollections(p);
    for (const key of Object.keys(prices)) p.inventory[key] = n(value.inventory?.[key], 0, 10000, p.inventory[key]);
    if(value.pickupReceipts && typeof value.pickupReceipts==='object' && !Array.isArray(value.pickupReceipts)) {
      for(const [run,totals] of Object.entries(value.pickupReceipts).slice(-100)) if(/^run-[A-Za-z0-9-]{1,90}$/.test(run) && totals && typeof totals==='object')
        p.pickupReceipts[run]=Object.fromEntries(Object.keys(prices).map(item=>[item,n(totals[item],0,100000,0)]));
    }
    p.settledRuns=Array.isArray(value.settledRuns)?[...new Set(value.settledRuns.filter(run=>typeof run==='string' && /^run-[A-Za-z0-9-]{1,90}$/.test(run)))].slice(-100):[];
    p.guide = value.guide === true; p.dailyDate = /^\d{4}-\d{2}-\d{2}$/.test(value.dailyDate) ? value.dailyDate : '';
    p.seenSpecials = Array.isArray(value.seenSpecials) ? [...new Set(value.seenSpecials.filter(type => ['row', 'col', 'bomb', 'rainbow', 'star', 'ice'].includes(type)))] : [];
    p.dailyStreak = n(value.dailyStreak, 0, 7, 0); p.streak = n(value.streak, 0, 9999, 0);
    p.settings = { sound: value.settings?.sound !== false, motion: value.settings?.motion !== false };
    p.events = Array.isArray(value.events) ? value.events.slice(-300) : [];
    const saved=Game.restore(value.temporary);
    p.temporary=saved?saved.serialize():null;
    // Legacy interrupted rounds without a resumable snapshot still break the streak.
    if (value.active && !p.temporary) p.streak = 0;
    refreshEnergy(p, now); return p;
  }
  function refreshEnergy(p, now = Date.now()) {
    if (TEST_UNLIMITED_ENERGY) return;
    if (p.energy >= 5) { p.energyAt = now; return; }
    const count = Math.floor(Math.max(0, now - p.energyAt) / ENERGY_INTERVAL);
    if (count) { p.energy = Math.min(5, p.energy + count); p.energyAt = p.energy === 5 ? now : p.energyAt + count * ENERGY_INTERVAL; }
  }
  function canEnterLevel(p, id) {
    return Number.isInteger(id) && id >= 1 && id <= 50 && id <= p.unlocked;
  }
  function resumeLevel(p) {
    return canEnterLevel(p, p.lastLevel) ? p.lastLevel : p.unlocked;
  }
  function enterLevel(p, id, now = Date.now()) {
    refreshEnergy(p, now); if (!canEnterLevel(p, id) || (!TEST_UNLIMITED_ENERGY && p.energy < 1)) return false;
    if (!TEST_UNLIMITED_ENERGY) {
      if (p.energy === 5) p.energyAt = now;
      p.energy--;
    }
    p.lastLevel = id; p.active = { id, startedAt: now }; return true;
  }
  function claimDaily(p, now = Date.now()) {
    if (p.dailyDate === dateKey(now)) return 0;
    p.dailyStreak = p.dailyDate === yesterdayKey(now) ? p.dailyStreak % 7 + 1 : 1;
    const reward = [20, 30, 40, 50, 60, 80, 100][p.dailyStreak - 1];
    p.dailyDate = dateKey(now); p.coins += reward; return reward;
  }
  function settle(p, game, now = Date.now()) {
    if (game.settled || !['won', 'lost'].includes(game.state) || game.state === 'won' && (!game.bonusComplete || game.hasPendingSpecialBonus() || game.hasRemainingSpecials())) return null;
    const run=typeof game.pickupRun==='string' && /^run-[A-Za-z0-9-]{1,90}$/.test(game.pickupRun)?game.pickupRun:null;
    p.settledRuns ||= [];
    if(run && p.settledRuns.includes(run))return null;
    if(run)p.settledRuns=[...p.settledRuns,run].slice(-100);
    game.settled = true; p.active = null; p.temporary = null;
    if (game.state === 'lost') { p.streak = 0; return { coins: 0, stars: 0, item: null }; }
    // Successful rounds return their admission cost in the same deduplicated
    // transaction as rewards. Keep recovery progress unless the cap is reached.
    if (!TEST_UNLIMITED_ENERGY) {
      refreshEnergy(p, now);
      p.energy = Math.min(5, p.energy + 1);
      if (p.energy === 5) p.energyAt = now;
    }
    const first = !p.stars[game.config.id];
    normalizeCollections(p);
    const collection=collectionTypes.includes(game.collection)?game.collection:'flowers', collectionNew=!p.collections[collection].includes(game.config.id);
    if(collectionNew)p.collections[collection].push(game.config.id);
    p.stars[game.config.id] = Math.max(p.stars[game.config.id] || 0, game.stars);
    while (p.unlocked < 50 && p.stars[p.unlocked]) p.unlocked++;
    p.lastLevel = Math.min(50, game.config.id + 1); p.streak++;
    const streakBonus = p.streak % 3 === 0 ? Math.min(90, p.streak / 3 * 30) : 0;
    const base = first ? game.config.reward : Math.floor(game.config.reward * .3);
    const item = first ? game.config.item : null;
    const coins = base + game.comboCoins + streakBonus; p.coins += coins;
    if (item) p.inventory[item]++;
    return { coins, base, combo: game.comboCoins, streakBonus, stars: game.stars, item, first, collection, collectionNew };
  }
  // Called within the profile store's atomic transaction; cumulative receipts make retries safe.
  function awardPickups(p, run, totals) {
    const added={hammer:0,shuffle:0,moves:0};
    if(typeof run!=='string' || !/^run-[A-Za-z0-9-]{1,90}$/.test(run) || !totals) return added;
    const receipts=p.pickupReceipts ||= {}, previous=Object.hasOwn(receipts,run)?receipts[run]:{};
    const next={};
    for(const item of Object.keys(prices)) {
      const count=Number.isInteger(totals[item]) && totals[item]>=0 && totals[item]<=100000 ? totals[item] : 0;
      const claimed=Number.isInteger(previous[item])?previous[item]:0;
      next[item]=Math.max(claimed,count);added[item]=next[item]-claimed;p.inventory[item]+=added[item];
    }
    delete receipts[run];receipts[run]=next;
    for(const key of Object.keys(receipts).slice(0,-100))delete receipts[key];
    return added;
  }
  function saveTemporary(p, game) {
    const snapshot=game.serialize();
    if(!Game.restore(snapshot) || p.settledRuns?.includes(game.pickupRun))return false;
    awardPickups(p,game.pickupRun,game.collectedItems);
    snapshot.awardedItems={...game.collectedItems};
    p.temporary=snapshot;p.active=null;
    return true;
  }
  function buy(p, item) { if (!Object.hasOwn(prices, item) || p.coins < prices[item]) return false; p.coins -= prices[item]; p.inventory[item]++; return true; }
  return { Game, SIZE, scoreStars, names, chapters, chapterInfo, prices, findMatches, levelConfig, adjacent, cloneBoard, newProfile, normalizeProfile, normalizeCollections, collectionTypes, refreshEnergy, canEnterLevel, resumeLevel, enterLevel, claimDaily, settle, buy, awardPickups, saveTemporary, dateKey, yesterdayKey, ENERGY_INTERVAL, DAY, TEST_UNLIMITED_ENERGY, TEST_ALL_LEVELS_UNLOCKED };
});
