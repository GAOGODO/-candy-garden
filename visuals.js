(function () {
  'use strict';
  const paths = {
    arrow: '<path d="m9 5 7 7-7 7"/>', back: '<path d="m15 5-7 7 7 7"/>',
    undo: '<path d="m9 4-5 5 5 5M4 9h10a6 6 0 0 1 0 12h-2"/>',
    edit: '<path d="m15 4 5 5M4 20l5-1L21 7a2.1 2.1 0 0 0-4-4L5 15l-1 5Z"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>', play: '<path d="m9 5 10 7-10 7Z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
    exit: '<path d="M10 4H4v16h6m3-12 5 4-5 4m-5-4h13"/>',
    settings: '<path d="m9 3-1 3-3 1-2 4 2 2v4l4 2 2 3h3l2-3 4-2v-4l2-2-2-4-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01"/>',
    gift: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M3 6h18v4H3zm9 0v15M12 6C5 7 5 0 9 2l3 4Zm0 0c7 1 7-6 3-4l-3 4Z"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="m12 7 4 5-4 5-4-5Z"/>',
    star: '<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
    hammer: '<path d="m13 11-9 9-2-2 9-9m-1-5 4-3 8 8-3 4-3-3-2 2-6-6 2-2Z"/>',
    shuffle: '<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 5-5m3-3c1-2 3-4 4-4h3m-4-4 4 4-4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12 4 4L19 6"/>',
    home: '<path d="m3 11 9-8 9 8v10h-6v-7H9v7H3Z"/>',
    sound: '<path d="m11 4-5 5H3v6h3l5 5Zm5 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    leaf: '<path d="M5 18C0 4 15 2 21 3c1 14-6 19-14 15m-3 3L17 8"/>',
    flag: '<path d="M5 22V3c6-5 8 5 15 0v11c-7 5-9-5-15 0"/>',
    hint: '<path d="M9 18h6m-5 3h4m-6-7a7 7 0 1 1 8 0l-1 3H9Z"/>',
    trophy: '<path d="M7 3h10v6a5 5 0 0 1-10 0ZM7 5H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4m-4 2v6m-5 1h10"/>',
    ice: '<rect x="4" y="4" width="16" height="16" rx="4" fill="#c9edf9"/><path d="M7 12V8a1 1 0 0 1 1-1h4m4 6v3h-3" stroke="#fff" stroke-width="2.3"/><path d="m6 18 12-12" opacity=".25"/>' ,
    bag: '<path d="M5 7h14l2 14H3ZM8 7V5a4 4 0 0 1 8 0v2"/>'
  };
  const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.star}</svg>`;
  // Tools share the candies' pastel body, offset underside and short upper-left glint.
  // They remain tools, never a candy tile or a badge on top of a candy.
  const toolShapes = {
    hammer: `<g transform="rotate(38 32 32)"><rect x="27" y="26" width="10" height="32" rx="5" fill="#d6b14a"/><rect x="27" y="23" width="10" height="32" rx="5" fill="#efce68"/><path d="M30 33v13" stroke="#fff0b1" stroke-width="3" stroke-linecap="round"/><rect x="11" y="12" width="42" height="21" rx="8" fill="#d9758b"/><rect x="11" y="8" width="42" height="21" rx="8" fill="#ee8b9e"/><path d="M18 18v-1a3 3 0 0 1 3-3h8" fill="none" stroke="#ffdce5" stroke-width="4" stroke-linecap="round"/></g>`,
    shuffle: `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(0 3)" stroke="#79ab5f" stroke-width="9"><path d="M10 47h6c15 0 17-30 31-30h6m-8-8 8 8-8 8"/></g><path d="M10 47h6c15 0 17-30 31-30h6m-8-8 8 8-8 8" stroke="#9ac77c" stroke-width="9"/><g transform="translate(0 3)" stroke="#5d9fbd" stroke-width="9"><path d="M10 17h6c15 0 17 30 31 30h6m-8-8 8 8-8 8"/></g><path d="M10 17h6c15 0 17 30 31 30h6m-8-8 8 8-8 8" stroke="#80bdda" stroke-width="9"/><path d="M10 14h6q5 0 8 4" stroke="#c6ebf7" stroke-width="3"/><path d="M10 44h6m27-30h7" stroke="#dbefbc" stroke-width="3"/></g>`,
    moves: `<path d="M29 7h6a5 5 0 0 1 5 5v12h12a5 5 0 0 1 5 5v6a5 5 0 0 1-5 5H40v12a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5V40H12a5 5 0 0 1-5-5v-6a5 5 0 0 1 5-5h12V12a5 5 0 0 1 5-5Z" transform="translate(0 4)" fill="#9778ba"/><path d="M29 7h6a5 5 0 0 1 5 5v12h12a5 5 0 0 1 5 5v6a5 5 0 0 1-5 5H40v12a5 5 0 0 1-5 5h-6a5 5 0 0 1-5-5V40H12a5 5 0 0 1-5-5v-6a5 5 0 0 1 5-5h12V12a5 5 0 0 1 5-5Z" fill="#b79ad5"/><path d="M29 20v-5a3 3 0 0 1 3-3h2M13 29h7" fill="none" stroke="#e7d5f8" stroke-width="4" stroke-linecap="round"/>`
  };
  const tool = name => toolShapes[name] ? `<svg class="candy-tool candy-tool-${name}" viewBox="0 0 64 64" aria-hidden="true">${toolShapes[name]}</svg>` : '';
  const shapes = [
    '<path d="m13 18-9-4 1 16 10-3m36-9 9-4-1 16-10-3" fill="var(--dark)"/><rect x="14" y="12" width="36" height="40" rx="14" transform="rotate(-17 32 32)" fill="var(--sweet)"/><path d="m23 20 8-3" stroke="var(--light)" stroke-width="5" stroke-linecap="round"/>',
    '<path d="m32 7 24 23a4 4 0 0 1 0 6L35 57a4 4 0 0 1-6 0L8 36a4 4 0 0 1 0-6L29 7a2 2 0 0 1 3 0" fill="var(--dark)"/><path d="m32 6 23 23a3 3 0 0 1 0 4L34 54a3 3 0 0 1-4 0L9 33a3 3 0 0 1 0-4L30 6Z" fill="var(--sweet)"/><path d="m18 29 12-12" stroke="var(--light)" stroke-width="5" stroke-linecap="round"/>',
    '<rect x="9" y="10" width="46" height="47" rx="17" fill="var(--dark)"/><rect x="9" y="7" width="46" height="46" rx="17" fill="var(--sweet)"/><path d="M19 25v-3a6 6 0 0 1 6-6h4" fill="none" stroke="var(--light)" stroke-width="5" stroke-linecap="round"/>',
    '<path d="M11 20C24-1 59 10 56 32S29 65 13 50 3 32 11 20" fill="var(--dark)"/><path d="M11 16C24-5 59 6 56 28S29 61 13 46 3 28 11 16" fill="var(--sweet)"/><path d="M16 23c3-6 8-8 12-8" fill="none" stroke="var(--light)" stroke-width="5" stroke-linecap="round"/>',
    '<path d="M32 8c7-10 20-3 18 7 13-1 17 14 8 20 7 11-2 21-13 17-3 12-20 12-23 0-13 3-22-8-15-18-9-9-1-22 9-20C16 3 28-1 32 8" transform="translate(0 4) scale(.96)" fill="var(--dark)"/><path d="M32 8c7-10 20-3 18 7 13-1 17 14 8 20 7 11-2 21-13 17-3 12-20 12-23 0-13 3-22-8-15-18-9-9-1-22 9-20C16 3 28-1 32 8" transform="scale(.96)" fill="var(--sweet)"/><path d="M22 19q-4 1-5 6" fill="none" stroke="var(--light)" stroke-width="5" stroke-linecap="round"/>',
    '<ellipse cx="32" cy="35" rx="25" ry="23" fill="var(--dark)"/><ellipse cx="32" cy="30" rx="25" ry="23" fill="var(--sweet)"/><path d="M17 24c2-5 5-7 10-8" fill="none" stroke="var(--light)" stroke-width="5" stroke-linecap="round"/>'
  ];
  function sweet(tile, cls = '') {
    if (!tile) return '';
    const special = tile.special;
    if (special === 'star') return `<span class="sweet collectible character-candy character-head ${cls}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="15" cy="15" r="10" fill="#e6a450" stroke="#b97137" stroke-width="2"/><circle cx="49" cy="15" r="10" fill="#e6a450" stroke="#b97137" stroke-width="2"/><circle cx="15" cy="15" r="5" fill="#ffd5a9"/><circle cx="49" cy="15" r="5" fill="#ffd5a9"/><rect x="7" y="13" width="50" height="45" rx="21" fill="#ffcc77" stroke="#b97137" stroke-width="2"/><path d="M17 25q3-5 9-5" fill="none" stroke="#fff3cf" stroke-width="4" stroke-linecap="round"/><circle cx="23" cy="32" r="2.6" fill="#563b4d"/><circle cx="41" cy="32" r="2.6" fill="#563b4d"/><ellipse cx="32" cy="43" rx="10" ry="8" fill="#ffe6b7"/><path d="m28 39 4 3 4-3Z" fill="#795047"/><path d="M32 42v3m-5 0q5 5 10 0" fill="none" stroke="#795047" stroke-width="2" stroke-linecap="round"/><ellipse cx="16" cy="39" rx="4" ry="2.5" fill="#ef9c92"/><ellipse cx="48" cy="39" rx="4" ry="2.5" fill="#ef9c92"/></svg></span>`;
    if (special === 'rainbow') return `<span class="sweet rainbow ${cls}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="34" r="25" fill="#513d6a"/><circle cx="32" cy="30" r="25" fill="#735689"/>${[[20,18,'#ef8caa'],[38,15,'#f8d56e'],[47,30,'#a5d38c'],[36,44,'#91c5e3'],[18,40,'#b59bdb'],[29,29,'#faf0d7']].map(([x,y,c])=>`<circle cx="${x}" cy="${y}" r="5" fill="${c}"/>`).join('')}</svg></span>`;
    return `<span class="sweet shape-${tile.color} c${tile.color} ${cls}"><svg viewBox="0 0 64 64" aria-hidden="true">${shapes[tile.color] || shapes[0]}${special === 'row' ? '<path d="M17 29h30M17 38h30" stroke="#fff" stroke-width="5"/>' : special === 'col' ? '<path d="M27 16v33M37 16v33" stroke="#fff" stroke-width="5"/>' : special === 'bomb' ? '<circle cx="32" cy="33" r="11" fill="#fff"/><path d="m32 25 2 5 5 3-5 2-2 5-2-5-5-2 5-3Z" fill="var(--dark)"/>' : ''}</svg></span>`;
  }
  window.CandyVisuals = { icon, sweet, tool };
})();
