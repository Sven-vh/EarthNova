import { GLYPHS, SPACE } from './glyphs.js?v=__BUILD__';

const $ = (id) => document.getElementById(id);
const SITE = 'https://sven-vh.github.io/EarthNova/';
const SAMPLE = 'HELLO EARTH';

// ---------------------------------------------------------------- State

// The picture is laid out on a sheet 1000 units wide (cropped to the text for
// "Around text" with automatic size), so line breaks and proportions are the
// same on every screen and in every export.
const SHEET = 1000;
const PAD = 60;
const CAP = 0.706; // cap height in em
const SHAPES = { fit: null, square: 1000, wide: 562.5, story: 1777.8 };
const FIT_HEIGHT = 500; // "Around text" never gets taller than this with automatic size

const COLORS = [
  ['#a9d5e6', 'Water'], ['#ffffff', 'Snow'], ['#cfdfb4', 'Meadow'], ['#eed9a6', 'Sand'],
  ['#dc8d68', 'Clay'], ['#2f5d50', 'Forest'], ['#10181d', 'Night'], ['none', 'Transparent'],
];

const DEFAULTS = {
  bg: '#a9d5e6', auto: true, size: 160, spacing: 0, leading: 88,
  align: 'center', shape: 'fit', around: false,
};
const state = { ...DEFAULTS };

// One entry per character of the textarea: { ch, place }. ch is A-Z, ' ', '\n' or '' (not in the font).
let cells = [];
let raw = '';
let active = -1; // index of the letter the swap panel is about
let sheet = null; // latest layout

const text = $('text');
const canvas = $('canvas');
const stage = $('stage');
const overlay = $('overlay');

// ---------------------------------------------------------------- Text

function toChar(c) {
  if (c === '\n') return '\n';
  if (/\s/.test(c)) return ' ';
  const base = c.normalize('NFD')[0].toUpperCase();
  return GLYPHS[base] ? base : '';
}

// Use the place that appears least, so a repeated letter keeps changing.
function pickPlace(letter, counts) {
  const seen = (counts[letter] ??= GLYPHS[letter].map(() => 0));
  const place = seen.indexOf(Math.min(...seen));
  seen[place]++;
  return place;
}

function countPlaces(list) {
  const counts = {};
  for (const c of list) {
    if (GLYPHS[c.ch]) (counts[c.ch] ??= GLYPHS[c.ch].map(() => 0))[c.place]++;
  }
  return counts;
}

// Letters that were already there keep their place; only new ones get a pick.
function syncCells(next) {
  let start = 0;
  while (start < raw.length && start < next.length && raw[start] === next[start]) start++;
  let end = 0;
  while (end < raw.length - start && end < next.length - start && raw[raw.length - 1 - end] === next[next.length - 1 - end]) end++;
  const before = cells.slice(0, start);
  const after = end ? cells.slice(-end) : [];
  const counts = countPlaces([...before, ...after]);
  const added = [...Array(next.length - start - end)].map((_, i) => {
    const ch = toChar(next[start + i]);
    return { ch, place: GLYPHS[ch] ? pickPlace(ch, counts) : 0 };
  });
  cells = [...before, ...added, ...after];
  raw = next;
}

function setText(value, places) {
  text.value = value;
  raw = '';
  cells = [];
  syncCells(text.value);
  if (places) {
    let i = 0;
    for (const c of cells) {
      if (!GLYPHS[c.ch]) continue;
      const place = Number(places[i++]);
      if (GLYPHS[c.ch][place]) c.place = place;
    }
  }
  active = lastLetter(cells.length);
}

function lastLetter(before) {
  for (let i = before - 1; i >= 0; i--) if (GLYPHS[cells[i].ch]) return i;
  return cells.findIndex((c) => GLYPHS[c.ch]);
}

// ---------------------------------------------------------------- Layout

const advance = (c) => (c.ch === ' ' ? SPACE : GLYPHS[c.ch] ? GLYPHS[c.ch][c.place].adv : 0) / 1000;
const step = (c) => (c.ch && c.ch !== '\n' ? advance(c) + state.spacing / 100 : 0);

// Greedy word wrap. Lines are [start, end) with their ink width in units.
function wrap(size, room) {
  const lines = [];
  let broke = false;
  let start = 0;
  let x = 0;
  let ink = 0; // width without trailing spaces
  let word = 0; // start of the current word
  let wordX = 0;
  const close = (end, width) => lines.push({ start, end, width });
  const tail = (state.spacing / 100) * size;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c.ch === '\n') {
      close(i, ink);
      start = word = i + 1;
      x = ink = wordX = 0;
      continue;
    }
    const w = step(c) * size;
    if (c.ch === ' ') {
      x += w;
      word = i + 1;
      wordX = x;
      continue;
    }
    if (x + w - tail > room && i > start && c.ch) {
      if (word > start) {
        close(word, inkBefore(start, word, size));
        start = word;
        x -= wordX;
      } else {
        broke = true;
        close(i, ink);
        start = word = i;
        x = 0;
      }
      wordX = 0;
    }
    x += w;
    if (c.ch) ink = x - tail;
  }
  close(cells.length, ink);
  return { lines, broke };
}

function inkBefore(start, end, size) {
  while (end > start && !GLYPHS[cells[end - 1].ch]) end--;
  let x = 0;
  for (let i = start; i < end; i++) x += step(cells[i]) * size;
  return Math.max(0, x - (state.spacing / 100) * size);
}

const textHeight = (size, count) => (CAP + ((count - 1) * state.leading) / 100) * size;

function fitSize(room, height) {
  let low = 12;
  let high = 1400;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    const { lines, broke } = wrap(mid, room);
    const fits = !broke && textHeight(mid, lines.length) <= height && lines.every((l) => l.width <= room + 0.01);
    if (fits) low = mid;
    else high = mid;
  }
  return low;
}

function layout() {
  const room = SHEET - PAD * 2;
  const fixed = SHAPES[state.shape];
  let size = state.size;
  if (state.auto || fixed) {
    const fitted = fitSize(room, (fixed ?? FIT_HEIGHT) - PAD * 2);
    size = state.auto ? fitted : Math.min(size, fitted);
  }
  const { lines } = wrap(size, room);
  const inkHeight = textHeight(size, lines.length);
  const height = fixed ?? Math.max(inkHeight + PAD * 2, 200);
  const widest = Math.max(...lines.map((l) => l.width));
  const width = fixed || !state.auto ? SHEET : Math.max(widest + PAD * 2, 200);
  const top = (height - inkHeight) / 2;
  const spots = [];
  lines.forEach((line, n) => {
    line.base = top + (CAP + (n * state.leading) / 100) * size;
    const free = width - PAD * 2 - line.width;
    let x = PAD + (state.align === 'center' ? free / 2 : state.align === 'right' ? free : 0);
    line.x = x;
    for (let i = line.start; i < line.end; i++) {
      spots[i] = { x, w: advance(cells[i]) * size, line: n };
      x += step(cells[i]) * size;
    }
    line.endX = x;
  });
  return { size, width, height, lines, spots };
}

// ---------------------------------------------------------------- Pictures

const pictures = new Map(); // id -> { photo, cutout, path, ready }

function picture(letter, place) {
  const id = letter + place;
  let p = pictures.get(id);
  if (p) return p;
  const glyph = GLYPHS[letter][place];
  p = { glyph, path: new Path2D(glyph.d), photo: null, cutout: null };
  p.ready = (async () => {
    const img = new Image();
    img.src = `glyphs/${id}.jpg`;
    await img.decode();
    // Clip once at full resolution; drawing the result is cheap.
    const [x, y, w, h] = glyph.box;
    const cut = document.createElement('canvas');
    cut.width = img.naturalWidth;
    cut.height = img.naturalHeight;
    const c = cut.getContext('2d');
    c.scale(cut.width / w, cut.height / h);
    c.translate(-x, -y);
    c.clip(p.path, 'evenodd');
    c.drawImage(img, x, y, w, h);
    p.photo = img;
    p.cutout = cut;
  })();
  p.ready.then(requestDraw, () => {
    pictures.delete(id);
    notice('Some photos did not load. Check your connection and reload the page.');
  });
  pictures.set(id, p);
  return p;
}

const lettersUsed = () => cells.filter((c) => GLYPHS[c.ch]);

function paint(ctx, plan, scale, bg) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, plan.width, plan.height);
  if (bg !== 'none') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, plan.width, plan.height);
  }
  ctx.imageSmoothingQuality = 'high';
  const k = (plan.size / 1000) * scale;
  cells.forEach((c, i) => {
    if (!GLYPHS[c.ch]) return;
    const p = picture(c.ch, c.place);
    const spot = plan.spots[i];
    ctx.setTransform(k, 0, 0, k, spot.x * scale, plan.lines[spot.line].base * scale);
    const image = state.around ? p.photo : p.cutout;
    if (image) {
      ctx.drawImage(image, ...p.glyph.box);
    } else {
      ctx.fillStyle = 'rgb(128 140 140 / .35)';
      ctx.fill(p.path, 'evenodd');
    }
  });
}

// ---------------------------------------------------------------- Screen

let queued = false;
function requestDraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    draw();
  });
}

let view = 1; // CSS pixels per sheet unit

function draw() {
  sheet = layout();
  const style = getComputedStyle(stage);
  const w = stage.clientWidth - parseFloat(style.paddingLeft) * 2;
  const h = stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  view = Math.min(w / sheet.width, h / sheet.height);
  const ratio = window.devicePixelRatio || 1;
  const cssW = sheet.width * view;
  const cssH = sheet.height * view;
  const pxW = Math.round(cssW * ratio);
  const pxH = Math.round(cssH * ratio);
  if (canvas.width !== pxW) canvas.width = pxW;
  if (canvas.height !== pxH) canvas.height = pxH;
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  // The stage already shows the background colour.
  paint(canvas.getContext('2d'), sheet, view * ratio, 'none');
  if (state.auto) $('size').value = Math.round(sheet.size);
  drawOverlay();
}

function lineAt(index) {
  let n = 0;
  sheet.lines.forEach((l, i) => { if (l.start <= index) n = i; });
  return n;
}

function caretAt(index) {
  const n = lineAt(index);
  const line = sheet.lines[n];
  return { n, x: index < line.end ? sheet.spots[index].x : line.endX, base: line.base };
}

function drawOverlay() {
  stage.classList.toggle('untouched', untouched);
  if (!sheet) return;
  const { size, lines, spots } = sheet;
  const parts = [];
  const box = (cls, x, y, w, h) => {
    const el = document.createElement('div');
    el.className = cls;
    el.style.cssText = `left:${x * view}px;top:${y * view}px;` + (w === null ? '' : `width:${w * view}px;`) + (h === null ? '' : `height:${h * view}px;`);
    parts.push(el);
  };
  const { selectionStart: a, selectionEnd: b } = text;
  const over = size * 0.06;
  const tall = size * CAP + over * 2;
  if (a !== b && !untouched) {
    for (const line of lines) {
      const from = Math.max(a, line.start);
      const to = Math.min(b, line.end);
      if (from >= to) continue;
      const x1 = spots[from].x;
      box('sel', x1, line.base - size * CAP - over, (to < line.end ? spots[to].x : line.endX) - x1, tall);
    }
  } else if (spots[active] && !untouched) {
    const s = spots[active];
    box('active', s.x + s.w * 0.08, lines[s.line].base + size * 0.05, s.w * 0.84, null);
  }
  const caret = caretAt(untouched ? cells.length : text.selectionDirection === 'backward' ? a : b);
  if (a === b || untouched) box('caret', caret.x, caret.base - size * CAP - over, null, tall);
  overlay.replaceChildren(...parts);
  text.style.transform = `translate(${caret.x * view}px, ${(caret.base - size * CAP) * view}px)`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let clipCount = 0;

// A button with the letter cut out; the photo around it fades in on hover.
function placeButton(letter, place, label) {
  const glyph = GLYPHS[letter][place];
  const [x, y, w, h] = glyph.box;
  const side = Math.max(w, h);
  const clip = `clip${clipCount++}`;
  const src = `glyphs/thumbs/${letter}${place}.webp`;
  const at = `x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"`;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'place';
  button.setAttribute('aria-label', label);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `${x + w / 2 - side / 2} ${y + h / 2 - side / 2} ${side} ${side}`);
  svg.innerHTML = `<clipPath id="${clip}"><path clip-rule="evenodd" d="${glyph.d}"/></clipPath>` +
    `<image class="photo" href="${src}" ${at}/><image href="${src}" ${at} clip-path="url(#${clip})"/>`;
  button.append(svg);
  return button;
}

let shownLetter = null;
function drawPlaces() {
  const cell = cells[active];
  const letter = cell && GLYPHS[cell.ch] ? cell.ch : null;
  const box = $('places');
  if (letter !== shownLetter) {
    shownLetter = letter;
    if (!letter) {
      $('swap-title').textContent = 'Swap a letter';
      box.textContent = 'Type something, then pick another place for any letter.';
      return;
    }
    const total = GLYPHS[letter].length;
    $('swap-title').textContent = total > 1 ? `Swap the ${letter}: ${total} places` : `There is only one ${letter}`;
    box.replaceChildren(...GLYPHS[letter].map((_, place) => {
      const button = placeButton(letter, place, `${letter}, place ${place + 1} of ${total}`);
      button.addEventListener('click', () => {
        cells[active].place = place;
        untouched = false;
        changed();
      });
      return button;
    }));
  }
  if (letter) [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', i === cell.place));
}

function drawControls() {
  for (const key of ['size', 'spacing', 'leading']) $(key).value = state[key];
  $('spacing-out').textContent = `${state.spacing}%`;
  $('leading-out').textContent = `${state.leading}%`;
  $('auto').checked = state.auto;
  $('around').checked = state.around;
  $('shape').value = state.shape;
  document.querySelector(`#align input[value="${state.align}"]`).checked = true;
  const known = COLORS.some(([c]) => c === state.bg);
  const swatch = known ? document.querySelector(`#swatches input[value="${state.bg}"]`) : $('custom-radio');
  swatch.checked = true;
  if (!known) {
    $('custom').value = state.bg;
    $('custom').closest('label').style.setProperty('--custom', state.bg);
  }
  stage.classList.toggle('clear', state.bg === 'none');
  stage.style.setProperty('--stage-bg', state.bg === 'none' ? '#fff' : state.bg);
  stage.style.setProperty('--stage-ink', isDark(state.bg) ? '#ffffff' : '#16232b');
}

function isDark(color) {
  if (color === 'none') return false;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 120;
}

let noticeTimer;
function notice(message) {
  $('notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').textContent = ''; }, 4000);
}

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3000);
}

let statusTimer;
function status(message) {
  $('status').textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $('status').textContent = ''; }, 6000);
}

function changed() {
  drawControls();
  drawPlaces();
  requestDraw();
  saveLink();
}

// ---------------------------------------------------------------- Link

// Everything lives after the #, so the text never reaches a server.
function linkHash() {
  const p = new URLSearchParams();
  p.set('t', cells.map((c) => c.ch).join(''));
  p.set('p', lettersUsed().map((c) => c.place).join(''));
  if (state.bg !== DEFAULTS.bg) p.set('bg', state.bg.replace('#', ''));
  if (!state.auto) p.set('size', state.size);
  for (const key of ['spacing', 'leading', 'align', 'shape']) if (state[key] !== DEFAULTS[key]) p.set(key, state[key]);
  if (state.around) p.set('around', 1);
  return `#${p}`;
}

function shareUrl() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  return (local ? SITE : location.origin + location.pathname) + linkHash();
}

let linkTimer;
function saveLink() {
  clearTimeout(linkTimer);
  linkTimer = setTimeout(() => history.replaceState(null, '', linkHash()), 400);
}

function readLink() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.has('t')) return false;
  Object.assign(state, DEFAULTS);
  const number = (key, input) => {
    const n = Number(p.get(key));
    if (p.has(key) && Number.isFinite(n)) state[key] = Math.min(input.max, Math.max(input.min, Math.round(n)));
  };
  number('size', $('size'));
  number('spacing', $('spacing'));
  number('leading', $('leading'));
  state.auto = !p.has('size');
  const bg = p.get('bg');
  if (bg === 'none') state.bg = 'none';
  else if (/^[0-9a-f]{6}$/i.test(bg ?? '')) state.bg = `#${bg.toLowerCase()}`;
  if (['left', 'center', 'right'].includes(p.get('align'))) state.align = p.get('align');
  if (Object.hasOwn(SHAPES, p.get('shape') ?? '')) state.shape = p.get('shape');
  state.around = p.get('around') === '1';
  setText(clean(p.get('t')).slice(0, 280), p.get('p') ?? '');
  return true;
}

// ---------------------------------------------------------------- Typing

// Until you touch the sample text, the first key you press replaces it.
let untouched = false;

const clean = (value) => [...value.replace(/\r\n?/g, '\n')].map(toChar).join('');

function missing(value) {
  const bad = [...new Set([...value].filter((c) => !toChar(c) && !/\p{M}|\u200d|\ufe0f/u.test(c)))];
  if (bad.length) notice(`No “${bad.slice(0, 4).join(' ')}” found on Earth yet. The font only has A to Z.`);
}

text.addEventListener('beforeinput', (e) => {
  if (e.inputType !== 'insertText' || e.isComposing || !e.data || clean(e.data)) return;
  e.preventDefault();
  missing(e.data);
});

text.addEventListener('input', (e) => {
  // While a phone keyboard is composing, leave the field alone; unknown characters take no room.
  if (!e.isComposing) stripUnknown();
  untouched = false;
  syncCells(text.value);
  active = lastLetter(text.selectionEnd);
  changed();
});
text.addEventListener('compositionend', () => {
  stripUnknown();
  syncCells(text.value);
  active = lastLetter(text.selectionEnd);
  changed();
});

function stripUnknown() {
  const value = text.value;
  if ([...value].every((c) => toChar(c))) return;
  missing(value);
  const at = clean(value.slice(0, text.selectionEnd)).length;
  text.value = clean(value);
  text.setSelectionRange(at, at);
}

document.addEventListener('selectionchange', () => {
  if (document.activeElement !== text) return;
  if (!untouched && text.selectionStart === text.selectionEnd && !clicked) {
    active = lastLetter(text.selectionEnd);
    drawPlaces();
  }
  clicked = false;
  drawOverlay();
});
text.addEventListener('focus', drawOverlay);

// Lines on the sheet are not the field's own lines, so moving by line is handled here.
text.addEventListener('keydown', (e) => {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) || e.altKey || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  untouched = false;
  const back = text.selectionDirection === 'backward';
  const head = back ? text.selectionStart : text.selectionEnd;
  const anchor = back ? text.selectionEnd : text.selectionStart;
  const { n, x } = caretAt(head);
  let to;
  if (e.key === 'Home') to = sheet.lines[n].start;
  else if (e.key === 'End') to = lineEnd(n);
  else {
    const next = n + (e.key === 'ArrowUp' ? -1 : 1);
    to = next < 0 ? 0 : next >= sheet.lines.length ? cells.length : indexInLine(next, x);
  }
  select(e.shiftKey ? anchor : to, to);
});

function select(anchor, head) {
  text.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), head < anchor ? 'backward' : 'forward');
  drawOverlay();
}

// The last caret position that still shows on this line.
function lineEnd(n) {
  const { start, end } = sheet.lines[n];
  const wrapped = n < sheet.lines.length - 1 && cells[end]?.ch !== '\n';
  return wrapped ? Math.max(start, end - 1) : end;
}

function indexInLine(n, x) {
  const line = sheet.lines[n];
  for (let i = line.start; i < line.end; i++) {
    if (x < sheet.spots[i].x + sheet.spots[i].w / 2) return i;
  }
  return lineEnd(n);
}

function pointAt(e) {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / view;
  const y = (e.clientY - r.top) / view;
  const mid = (l) => l.base - (sheet.size * CAP) / 2;
  let n = 0;
  sheet.lines.forEach((l, i) => { if (Math.abs(y - mid(l)) < Math.abs(y - mid(sheet.lines[n]))) n = i; });
  const line = sheet.lines[n];
  let hit = -1;
  for (let i = line.start; i < line.end; i++) {
    const s = sheet.spots[i];
    if (GLYPHS[cells[i].ch] && x >= s.x && x < s.x + s.w && Math.abs(y - mid(line)) < sheet.size * 0.45) hit = i;
  }
  return { index: indexInLine(n, x), hit };
}

let clicked = false;
let dragFrom = null;

function press(e, extend) {
  const { index, hit } = pointAt(e);
  const anchor = extend ? (text.selectionDirection === 'backward' ? text.selectionEnd : text.selectionStart) : index;
  untouched = false;
  text.focus({ preventScroll: true });
  if (text.selectionStart !== Math.min(anchor, index) || text.selectionEnd !== Math.max(anchor, index)) clicked = true;
  select(anchor, index);
  active = hit >= 0 ? hit : lastLetter(index);
  drawPlaces();
  drawOverlay();
  return anchor;
}

stage.addEventListener('mousedown', (e) => {
  if (e.button) return;
  e.preventDefault();
  dragFrom = press(e, e.shiftKey);
});
window.addEventListener('mousemove', (e) => {
  if (dragFrom === null) return;
  const { index } = pointAt(e);
  if (index !== dragFrom || text.selectionStart !== text.selectionEnd) select(dragFrom, index);
});
window.addEventListener('mouseup', () => { dragFrom = null; });
// Some phones only open the keyboard for a click.
stage.addEventListener('click', () => text.focus({ preventScroll: true }));
stage.addEventListener('dblclick', (e) => {
  const { hit } = pointAt(e);
  if (hit < 0) return;
  let a = hit;
  let b = hit + 1;
  while (a > 0 && GLYPHS[cells[a - 1].ch]) a--;
  while (b < cells.length && GLYPHS[cells[b].ch]) b++;
  select(a, b);
});

// ---------------------------------------------------------------- Settings

COLORS.forEach(([color, name]) => {
  const label = document.createElement('label');
  if (color === 'none') label.className = 'clear';
  label.title = name;
  label.innerHTML = `<input type="radio" name="bg" value="${color}" aria-label="${name}"><span></span>`;
  if (color !== 'none') label.lastChild.style.background = color;
  $('swatches').append(label);
});
{
  const label = document.createElement('label');
  label.className = 'custom';
  label.title = 'Pick a colour';
  label.innerHTML = '<input type="radio" name="bg" id="custom-radio" value="custom" tabindex="-1" aria-hidden="true"><span></span>' +
    '<input type="color" id="custom" value="#7fb069" aria-label="Pick a colour">';
  $('swatches').append(label);
}
$('swatches').addEventListener('input', (e) => {
  state.bg = e.target.id === 'custom' ? e.target.value : e.target.value === 'custom' ? $('custom').value : e.target.value;
  changed();
});

$('size').addEventListener('input', (e) => { state.size = Number(e.target.value); state.auto = false; changed(); });
$('auto').addEventListener('input', (e) => {
  state.auto = e.target.checked;
  if (!state.auto) state.size = Math.min($('size').max, Math.round(sheet.size));
  changed();
});
$('spacing').addEventListener('input', (e) => { state.spacing = Number(e.target.value); changed(); });
$('leading').addEventListener('input', (e) => { state.leading = Number(e.target.value); changed(); });
$('align').addEventListener('input', (e) => { state.align = e.target.value; changed(); });
$('shape').addEventListener('input', (e) => { state.shape = e.target.value; changed(); });
$('around').addEventListener('input', (e) => { state.around = e.target.checked; changed(); });

$('shuffle').addEventListener('click', () => {
  const decks = {};
  for (const c of lettersUsed()) {
    const total = GLYPHS[c.ch].length;
    const deck = (decks[c.ch] ??= []);
    if (!deck.length) {
      deck.push(...Array(total).keys());
      deck.sort(() => Math.random() - 0.5);
    }
    // Prefer a place this letter does not have now.
    const at = Math.max(0, deck.findIndex((place) => place !== c.place));
    [c.place] = deck.splice(at, 1);
  }
  untouched = false;
  changed();
});

// ---------------------------------------------------------------- Export

const fileName = (ext) => {
  const words = cells.map((c) => c.ch || '').join('').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40).replace(/-$/, '');
  return `earthnova${words ? `-${words}` : ''}.${ext}`;
};

const loadAll = () => Promise.all(lettersUsed().map((c) => picture(c.ch, c.place).ready));

async function toBitmap(type) {
  await loadAll();
  const plan = layout();
  const scale = Number($('pixels').value) / Math.max(plan.width, plan.height);
  const out = document.createElement('canvas');
  out.width = Math.round(plan.width * scale);
  out.height = Math.round(plan.height * scale);
  const bg = state.bg === 'none' && type === 'image/jpeg' ? '#ffffff' : state.bg;
  paint(out.getContext('2d'), plan, scale, bg);
  const blob = await new Promise((done) => out.toBlob(done, type, 0.92));
  if (!blob) throw new Error('This browser could not make an image that big. Try a smaller size.');
  return { blob, size: `${out.width} × ${out.height}` };
}

const round = (n) => Math.round(n * 1000) / 1000;

async function toSvg() {
  const plan = layout();
  const ids = [...new Set(lettersUsed().map((c) => c.ch + c.place))];
  const defs = await Promise.all(ids.map(async (id) => {
    const glyph = GLYPHS[id[0]][id.slice(1)];
    const [x, y, w, h] = glyph.box;
    const response = await fetch(`glyphs/${id}.jpg`);
    if (!response.ok) throw new Error('A photo did not load. Try again.');
    const file = await response.blob();
    const data = await new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result);
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(file);
    });
    const clip = state.around ? '' : `<clipPath id="c${id}"><path clip-rule="evenodd" d="${glyph.d}"/></clipPath>`;
    return `${clip}<g id="${id}"><image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"` +
      `${clip && ` clip-path="url(#c${id})"`} xlink:href="${data}"/></g>`;
  }));
  const uses = cells.map((c, i) => {
    if (!GLYPHS[c.ch]) return '';
    const spot = plan.spots[i];
    return `<use xlink:href="#${c.ch}${c.place}" transform="translate(${round(spot.x)} ${round(plan.lines[spot.line].base)}) scale(${round(plan.size / 1000)})"/>`;
  }).join('');
  const width = round(plan.width);
  const height = round(plan.height);
  const back = state.bg === 'none' ? '' : `<rect width="${width}" height="${height}" fill="${state.bg}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<desc>EarthNova by Mathnova. Photo credits: ${SITE}#about</desc><defs>${defs.join('')}</defs>${back}${uses}</svg>`;
  return { blob: new Blob([svg], { type: 'image/svg+xml' }), size: 'scales to any size' };
}

function hasText() {
  if (lettersUsed().length) return true;
  status('Type something first.');
  return false;
}

async function busy(button, work) {
  if (!hasText()) return;
  button.disabled = true;
  try {
    await work();
  } catch (error) {
    if (error.name !== 'AbortError') status(error.message || 'That did not work. Try again.');
  } finally {
    button.disabled = false;
  }
}

$('download').addEventListener('click', (e) => busy(e.currentTarget, async () => {
  const format = document.querySelector('#format input:checked').value;
  const { blob, size } = format === 'svg' ? await toSvg() : await toBitmap(format === 'jpg' ? 'image/jpeg' : 'image/png');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName(format);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  status(`Saved ${link.download} (${size})`);
}));

$('format').addEventListener('input', (e) => { $('pixels').disabled = e.target.value === 'svg'; });

$('copy-image').addEventListener('click', (e) => busy(e.currentTarget, async () => {
  if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error('This browser can’t copy images. Download it instead.');
  // Safari only allows this when the item is made right away, with a promise inside.
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBitmap('image/png').then((r) => r.blob) })]);
  } catch (error) {
    throw error.name === 'NotAllowedError' ? new Error('This browser blocked copying. Download the image instead.') : error;
  }
  status('Image copied. Paste it anywhere.');
}));

$('copy-link').addEventListener('click', (e) => busy(e.currentTarget, async () => {
  const url = shareUrl();
  history.replaceState(null, '', linkHash());
  const copied = await Promise.resolve().then(() => navigator.clipboard.writeText(url)).then(() => true, () => copyOldWay(url));
  status(copied ? 'Link copied. It opens this exact picture.' : 'This browser blocked copying. Copy the link from the address bar instead.');
}));

// For in-app browsers that block the clipboard API.
function copyOldWay(value) {
  const field = document.createElement('textarea');
  field.value = value;
  field.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(field);
  field.select();
  const done = document.execCommand('copy');
  field.remove();
  return done;
}

if (navigator.share) $('share').hidden = false;
$('share').addEventListener('click', (e) => busy(e.currentTarget, async () => {
  const url = shareUrl();
  const { blob } = await toBitmap('image/png');
  const files = [new File([blob], fileName('png'), { type: 'image/png' })];
  await navigator.share(navigator.canShare?.({ files }) ? { files, text: url } : { title: 'EarthNova', url });
}));

// ---------------------------------------------------------------- All letters

function buildAlphabet() {
  $('alphabet').replaceChildren(...Object.entries(GLYPHS).map(([letter, places]) => {
    const group = document.createElement('div');
    group.className = 'letter';
    const title = document.createElement('h3');
    title.textContent = letter;
    const row = document.createElement('div');
    row.append(...places.map((_, place) => {
      const button = placeButton(letter, place, `Add ${letter}, place ${place + 1} of ${places.length}`);
      button.addEventListener('click', () => addLetter(letter, place));
      return button;
    }));
    group.append(title, row);
    return group;
  }));
}

function addLetter(letter, place) {
  if (text.value.length >= text.maxLength) return toast('Your text is full: 280 letters is the most.');
  const [from, to] = untouched ? [0, text.value.length] : [text.selectionStart, text.selectionEnd];
  text.setRangeText(letter, from, to, 'end');
  untouched = false;
  syncCells(text.value);
  active = from;
  cells[from].place = place;
  changed();
  toast(`Added ${letter}. Your text: ${cells.map((c) => (c.ch === '\n' ? ' ' : c.ch)).join('').slice(-32)}`);
}

$('reveal').addEventListener('input', (e) => $('alphabet').classList.toggle('reveal', e.target.checked));

new IntersectionObserver((entries, observer) => {
  if (!entries.some((e) => e.isIntersecting)) return;
  observer.disconnect();
  buildAlphabet();
}, { rootMargin: '600px' }).observe($('letters'));

// ---------------------------------------------------------------- Start

function start() {
  if (!readLink()) {
    if (window.innerWidth < 680) state.shape = 'square';
    setText(SAMPLE);
    untouched = true;
  }
  drawControls();
  drawPlaces();
  draw();
}

start();
window.addEventListener('hashchange', () => {
  if (new URLSearchParams(location.hash.slice(1)).has('t')) {
    untouched = false;
    start();
  }
});
new ResizeObserver(requestDraw).observe(stage);

if (matchMedia('(hover: hover) and (pointer: fine)').matches && (!location.hash || location.hash.includes('t='))) {
  text.focus({ preventScroll: true });
  if (untouched) text.select();
  else text.setSelectionRange(cells.length, cells.length);
}
