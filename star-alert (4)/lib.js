(function (root) {
'use strict';
const UUID_FULL = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_ANY = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const RECLINER_RX = /recliner|lounger|vip|royal/i;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad2 = n => (n < 10 ? '0' : '') + n;
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = n => '৳' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const rowCmp = (a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
const list = s => (Array.isArray(s) ? s : String(s || '').split(/[\s,;]+/)).map(x => String(x).trim().toUpperCase()).filter(Boolean);
const rx = s => { try { return new RegExp(s, 'i'); } catch (e) { return /$^/; } };
const txt = v => typeof v === 'string' ? v : (v && typeof v === 'object' && !Array.isArray(v)) ? (txt(v.en) || txt(v.name) || txt(v.title) || '') : '';

// ================================================================ settings
function hall(label, branchRx, hallNo, rows, min, max, extra) {
  return Object.assign({ enabled: true, label, branchRx, hallNo, rows, lastResort: '', seatMin: min, seatMax: max,
    rowRanges: '', rowOffsets: '', reclinerRows: '', timeFrom: '', timeTo: '', maxPrice: '', format: '', numberDir: 'increasing', notes: '' }, extra || {});
}
function defaultHalls() {
  return [
    hall('Centrepoint Uttara', 'centrepoint|uttara', '1', 'K L J M H N', 10, 15, { lastResort: 'S', rowRanges: 'K:8-13,S:13-17', rowOffsets: 'K:-2', reclinerRows: 'K', timeTo: '15:00', format: '3D', numberDir: 'decreasing', notes: 'Row K is numbered 2 lower than J and L' }),
    hall('SKS Tower Mohakhali', 'sks', '2', 'J F H K L G M', 8, 13, { lastResort: 'N', rowRanges: 'F:6-11', rowOffsets: 'F:-2', reclinerRows: 'F', timeTo: '15:30', format: '3D', notes: 'Row F is numbered 2 lower than G' }),
    hall('Shimanto Shambhar Dhanmondi', 'shambhar|dhanmondi', '2', 'J H K L G', 9, 14, { lastResort: 'M', rowRanges: 'M:9-13' }),
    hall('Sony Square Mirpur', 'sony', '1', 'J H K G L', 14, 20, { lastResort: 'P', rowRanges: 'P:18-22', timeTo: '15:15', numberDir: 'decreasing', notes: 'Hall 1 only' }),
    hall('Bashundhara City', 'bashundhara', '6', 'H J G K F', 8, 13, { lastResort: 'L', rowRanges: 'L:9-13', numberDir: 'decreasing' }),
    hall('Narayanganj Shimanto Tower', 'narayanganj', '', 'H G J F K', 7, 12, { lastResort: 'L', rowRanges: 'L:7-11', timeTo: '15:00' })
  ];
}
function defaultSettings() {
  return {
    ver: 6,
    startMarginMin: 0, realertLimit: 3, verifySeats: true,
    movieName: 'Avengers: Doomsday', movieMatch: 'doomsday', movieUrl: 'https://starcineplex.com/movies/avengers-doomsday',
    showSources: ['https://api.kichole.com/inventory/api/shows'],
    seatsSource: 'https://api.kichole.com/inventory/api/shows/{showId}/availability',
    fetchMode: 'auto', intervalSec: 10, heartbeatMin: 60,
    extraShows: 2, fallbackAnyFormat: true,
    seats: 5, minSeats: 4, maxPrice: 750,
    format: '3D', acceptUnknownFormat: true,
    skipPremiumHalls: true, premiumHallRx: 'vip|royal|recliner|lounge|gold', skipReclinerSeats: false,
    comfortOnly: true, avoidRows: 'A B C D',
    split: true, splitSmall: false, splitDirection: 'behind',
    timeFrom: '00:00', timeTo: '23:59', dateFrom: '', dateTo: '',
    statusRx: 'sell|on.?sale|open', unknownMovieAlert: true,
    telegram: { token: '', chats: [] },
    browserNotify: true, sound: true, soundLoop: true, soundMaxMin: 10, openTab: false,
    halls: defaultHalls()
  };
}
function mergeSettings(s) {
  const d = defaultSettings();
  if (!s) return d;
  const o = Object.assign({}, d, s);
  o.telegram = Object.assign({}, d.telegram, s.telegram || {});
  if (!Array.isArray(o.telegram.chats)) o.telegram.chats = [];
  if (!o.telegram.chats.length && o.telegram.chatIds) o.telegram.chats = String(o.telegram.chatIds).split(/[\s,]+/).filter(Boolean).map((id, i) => ({ id, name: 'Chat ' + (i + 1), only: null }));
  if (!Array.isArray(o.halls) || !o.halls.length) o.halls = d.halls;
  const dec = ['Centrepoint Uttara', 'Sony Square Mirpur', 'Bashundhara City'];
  o.halls = o.halls.map(h => Object.assign({ numberDir: dec.includes(h.label) ? 'decreasing' : 'increasing' }, h));
  if (s.ver !== d.ver) { ['showSources', 'seatsSource', 'statusRx'].forEach(k => { o[k] = d[k]; }); o.ver = d.ver; }
  return o;
}
const chatsFor = (S, label) => ((S.telegram || {}).chats || []).filter(c => c && String(c.id || '').trim() && (!Array.isArray(c.only) || !c.only.length || c.only.includes(label)));

// ================================================================ time
function parseTime(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v > 1e11 ? v : (v > 1e9 ? v * 1000 : null);
  const m = String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!m) return null;
  let tz = m[7];
  if (!tz) tz = '+06:00'; else if (/^[+-]\d{4}$/.test(tz)) tz = tz.slice(0, 3) + ':' + tz.slice(3); else if (/z/i.test(tz)) tz = 'Z';
  const t = Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + (m[6] || '00') + tz);
  return isNaN(t) ? null : t;
}
function dhaka(ms) { const d = new Date(ms + 6 * 36e5); return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), dow: d.getUTCDay() }; }
const ampm = t => (t.h % 12 || 12) + ':' + pad2(t.mi) + ' ' + (t.h >= 12 ? 'PM' : 'AM');
function fmtTime(ms) { const t = dhaka(ms); return DAYS[t.dow] + ' ' + t.d + ' ' + MONS[t.mo - 1] + ', ' + ampm(t); }
function fmtClock(ms) { const t = dhaka(ms); return (t.h % 12 || 12) + ':' + pad2(t.mi) + ':' + pad2(t.s) + ' ' + (t.h >= 12 ? 'PM' : 'AM'); }
const dayKey = ms => { const t = dhaka(ms); return t.y + '-' + t.mo + '-' + t.d; };
function showWhen(sh) { return sh.startsAt ? fmtTime(sh.startsAt) : (sh.clock || 'time unknown'); }
function hhmm(s, def) { const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/); return m ? (+m[1]) * 60 + (+m[2]) : def; }
function clockMins(s) { const m = String(s || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i); if (!m) return null; let h = +m[1]; if (m[3]) h = h % 12 + (/pm/i.test(m[3]) ? 12 : 0); return h * 60 + (+m[2]); }
const inWin = (m, a, b) => a <= b ? (m >= a && m <= b) : (m >= a || m <= b);
const sortKey = sh => sh.startsAt != null ? sh.startsAt : (clockMins(sh.clock) != null ? 1e15 + clockMins(sh.clock) : 2e15);

// ================================================================ JSON helpers
function walk(node, fn, anc, key) {
  anc = anc || []; key = key || '';
  if (Array.isArray(node)) { for (const n of node) walk(n, fn, anc, key); return; }
  if (!node || typeof node !== 'object') return;
  fn(node, anc, key);
  const next = anc.concat([{ o: node, k: key }]);
  for (const k in node) { const v = node[k]; if (v && typeof v === 'object') walk(v, fn, next, k); }
}
function blobsFromText(text) {
  const out = [], t = String(text || '');
  if (/^\s*[\[{]/.test(t)) { try { out.push(JSON.parse(t)); return out; } catch (e) { /* fall through */ } }
  const re = /<script[^>]*type=["']application\/(?:ld\+)?json["'][^>]*>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(t))) { try { out.push(JSON.parse(m[1])); } catch (e) { /* ignore */ } }
  return out;
}
function shape(v, d) {
  d = d || 0;
  if (Array.isArray(v)) return '[' + (v.length ? shape(v[0], d + 1) : '') + '](' + v.length + ')';
  if (v && typeof v === 'object') return d > 5 ? '{…}' : '{' + Object.keys(v).slice(0, 40).map(k => k + ':' + shape(v[k], d + 1)).join(', ') + '}';
  return typeof v === 'string' ? JSON.stringify(v.slice(0, 24)) : String(v);
}
const seatLink = id => 'https://starcineplex.com/shows/' + id + '/seats';

// ================================================================ shows
function pickKey(objs, keyRx, deep) {
  for (const o of objs) for (const k in o) {
    if (!keyRx.test(k)) continue;
    const v = o[k];
    if (typeof v === 'string' && v) return v;
    if (typeof v === 'number') return String(v);
    if (v && typeof v === 'object' && !Array.isArray(v)) { const n = txt(v); if (n) return n; }
  }
  if (deep !== false) for (const o of objs) for (const k in o) { const v = o[k]; if (v && typeof v === 'object' && !Array.isArray(v)) { const r = pickKey([v], keyRx, false); if (r) return r; } }
  return '';
}
const BRANCH_K = /^(branch|cinema|theat(re|er)|venue|location|complex)(_?name)?$/i;
const HALL_K = /^(hall|screen|auditorium|audi)(_?(name|no|number))?$/i;
const kindOf = k => /cinema|branch|theat|venue|location|complex/i.test(k) ? 'branch' : /hall|screen|audi/i.test(k) ? 'hall' : /movie|film/i.test(k) ? 'movie' : '';
function buildDict(entries) {
  const m = new Map();
  for (const e of entries) {
    const hint = String(e.url || '').split('?')[0].split('/').reverse().map(kindOf).find(Boolean) || '';
    walk(e.blob, (o, anc, key) => {
      const id = o.id != null ? o.id : o._id; const nm = [o.name, o.title, o.displayName].map(txt).find(Boolean);
      if (id == null || !nm) return;
      const kind = kindOf(key) || hint;
      if (kind) m.set(kind + ':' + id, kind === 'movie' && typeof o.slug === 'string' ? nm + ' ' + o.slug : nm);
    });
  }
  return m;
}
function findShows(blobs, dict) {
  const shows = new Map();
  for (const b of blobs) walk(b, (o, anc) => {
    let id = null;
    for (const k of ['showId', 'show_id', 'id', 'uuid', '_id']) if (typeof o[k] === 'string' && UUID_FULL.test(o[k])) { id = o[k].toLowerCase(); break; }
    if (!id || 'synopsis' in o || 'posterUrl' in o || ('slug' in o && 'genres' in o)) return;
    let ms = null, clock = null;
    for (const k in o) if (!/approved|created|updated|modified|release|submitted|deleted|expire|publish|reviewed/i.test(k) && (typeof o[k] === 'string' || typeof o[k] === 'number')) { const t = parseTime(o[k]); if (t) { ms = t; break; } }
    if (!ms && Object.keys(o).some(k => /hall|screen|branch|cinema|venue/i.test(k))) for (const k in o) if (/time/i.test(k) && typeof o[k] === 'string' && clockMins(o[k]) != null) { clock = o[k]; break; }
    if (!ms && clock) { for (const k in o) if (typeof o[k] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o[k]) && /date|day/i.test(k)) { const cm = clockMins(clock); ms = parseTime(o[k] + ' ' + pad2(Math.floor(cm / 60)) + ':' + pad2(cm % 60)); break; } }
    if (!ms && !clock) return;
    const chain = [o].concat(anc.slice().reverse().map(a => a.o));
    let branch = pickKey([o], BRANCH_K), hallName = pickKey([o], HALL_K);
    for (let i = anc.length - 1; i >= 0 && !(branch && hallName); i--) {
      const a = anc[i];
      if (!branch) branch = /branch|cinema|theat|venue|location|complex/i.test(a.k) ? (txt(a.o.name) || txt(a.o.title)) : pickKey([a.o], BRANCH_K, false);
      if (!hallName) hallName = /hall|screen|audi/i.test(a.k) ? (txt(a.o.name) || txt(a.o.title)) : pickKey([a.o], HALL_K, false);
    }
    const viaDict = (keyRx, kind) => { if (!dict) return ''; for (const k in o) if (keyRx.test(k) && (typeof o[k] === 'string' || typeof o[k] === 'number')) { const v = dict.get(kind + ':' + o[k]); if (v) return v; } return ''; };
    if (!branch) branch = viaDict(/(branch|cinema|theat(re|er)|venue|location|complex)_?id$/i, 'branch');
    if (!hallName) hallName = viaDict(/(hall|screen|audi)\w*_?id$/i, 'hall');
    const dictMovie = viaDict(/(movie|film)_?id$/i, 'movie');
    let title = null;
    for (const c of chain) { const t = pickKey([c], /^(movie|film)(_?(name|title))?$|^title$/i, false); if (t) { title = t; break; } }
    let format = '';
    for (const c of chain.slice(0, 4)) { for (const k in c) { const v = c[k]; if (typeof v === 'string') { const m = v.match(/\b(IMAX\s*3D|3D|2D|IMAX|4DX)\b/i); if (m) { format = m[1].toUpperCase(); break; } } } if (format) break; }
    const hn = String(hallName).match(/(\d+)/);
    const pricing = Array.isArray(o.pricing) ? o.pricing.filter(p => p && typeof p === 'object').map(p => ({ c: String(p.category || p.name || ''), p: (+p.price || 0) / 100 })) : [];
    const show = {
      id, status: typeof o.status === 'string' ? o.status : '', total: typeof o.totalSeats === 'number' ? o.totalSeats : null, cutoff: typeof o.effectiveOnlineSalesCutoffMinutes === 'number' ? o.effectiveOnlineSalesCutoffMinutes : (typeof o.onlineSalesCutoffMinutes === 'number' ? o.onlineSalesCutoffMinutes : 0), available: typeof o.availableSeats === 'number' ? o.availableSeats : null,
      minPrice: o.priceRange && typeof o.priceRange.minPaisa === 'number' ? o.priceRange.minPaisa / 100 : null,
      maxPrice: o.priceRange && typeof o.priceRange.maxPaisa === 'number' ? o.priceRange.maxPaisa / 100 : null,
      pricing, movieId: typeof o.movieId === 'string' ? o.movieId : '', seatMapId: typeof o.seatMapId === 'string' ? o.seatMapId : '',
      startsAt: ms, clock, branch: String(branch || ''), hall: String(hallName || ''), hallNo: hn ? +hn[1] : null, format,
      link: seatLink(id), _title: title || dictMovie || null
    };
    shows.set(id, Object.assign(shows.get(id) || {}, show));
  });
  return [...shows.values()];
}

// ================================================================ seats
const ROWK = ['row', 'rowName', 'rowLabel', 'row_name', 'rowId', 'rowCode'];
const NUMK = ['number', 'seatNumber', 'seatNo', 'seat_no', 'num', 'column', 'col', 'seat_number', 'seatNum'];
const PRICEK = ['price', 'amount', 'fare', 'ticketPrice', 'rate', 'cost', 'netPrice', 'basePrice', 'totalPrice', 'seatPrice'];
const TIERK = ['category', 'categoryName', 'seatType', 'seatCategory', 'type', 'tier', 'section', 'sectionName', 'zone', 'className', 'class', 'seatClass', 'priceCategory', 'ticketType'];
function pStr(o, keys) { for (const k of keys) { const v = o[k]; if (typeof v === 'string' && v) return v; if (v && typeof v === 'object' && !Array.isArray(v) && txt(v)) return txt(v); } return null; }
function pNum(o, keys) {
  for (const k of keys) {
    let v = o[k];
    if (typeof v === 'string' && /^\s*[\d.,]+\s*$/.test(v)) v = parseFloat(v.replace(/,/g, ''));
    if (typeof v === 'number' && isFinite(v)) return v;
    if (v && typeof v === 'object' && !Array.isArray(v)) { const n = pNum(v, PRICEK.concat(['value'])); if (n != null) return n; }
  }
  return null;
}
function seatFree(o) {
  let free = null;
  for (const k of ['isAvailable', 'available', 'is_available', 'isFree', 'free']) if (typeof o[k] === 'boolean') return o[k];
  for (const k of ['isSold', 'sold', 'is_sold', 'isBooked', 'booked', 'isReserved', 'reserved', 'isBlocked', 'blocked', 'isLocked', 'locked', 'unavailable', 'isUnavailable', 'held', 'isHeld', 'disabled']) {
    if (o[k] === true) return false; if (o[k] === false) free = true;
  }
  for (const k of ['status', 'state', 'seatStatus', 'seat_status', 'availability', 'availabilityStatus']) {
    const v = o[k]; if (typeof v === 'string' && v) return /^(available|free|open|vacant|empty|unsold|a)$/i.test(v.trim());
  }
  return free;
}
function asSeat(o, anc) {
  let row = null, num = null;
  for (const k in o) {
    const v = o[k];
    if (typeof v === 'string' && /seat|label|name|code|number|no$|display|^id$/i.test(k)) { const m = v.trim().match(/^([A-Z]{1,2})[\s-]?(\d{1,2})$/); if (m) { row = m[1]; num = +m[2]; break; } }
  }
  if (row == null) {
    const n = pNum(o, NUMK); let r = pStr(o, ROWK);
    for (let i = anc.length - 1; !r && i >= Math.max(0, anc.length - 2); i--) r = pStr(anc[i].o, ROWK);
    if (r && /^[A-Z]{1,2}$/i.test(r) && n != null) { row = r.toUpperCase(); num = n; }
  }
  if (row == null) return null;
  let price = pNum(o, PRICEK), tier = pStr(o, TIERK);
  for (let i = anc.length - 1; i >= Math.max(0, anc.length - 2) && (price == null || !tier); i--) {
    if (price == null) price = pNum(anc[i].o, PRICEK);
    if (!tier) tier = pStr(anc[i].o, TIERK) || txt(anc[i].o.name) || null;
  }
  if (price == null && tier) { const m = tier.match(/(\d{3,4})/); if (m) price = +m[1]; }
  if (price != null && price > 5000) price = price / 100;
  return { row, num, free: seatFree(o), price, tier: tier || '' };
}
function parseSeats(blobs) {
  const map = new Map();
  for (const b of blobs) walk(b, (o, anc) => { const s = asSeat(o, anc); if (s) map.set(s.row + '|' + s.num, s); });
  const seats = [...map.values()];
  if (seats.length < 12) return { seats: [], free: 0, sold: 0, unknown: 0 };
  return { seats, free: seats.filter(s => s.free === true).length, sold: seats.filter(s => s.free === false).length, unknown: seats.filter(s => s.free == null).length };
}
// seat maps often carry only a category name; the price lives on the show (paisa -> taka)
function fillPrices(info, show) {
  const pr = (show && show.pricing) || [], norm = t => String(t || '').toLowerCase().replace(/[^a-z]/g, '');
  info.seats.forEach(s => {
    if (s.price != null) return;
    const t = norm(s.tier); let m = t && pr.find(p => norm(p.c) && (norm(p.c) === t || t.includes(norm(p.c)) || norm(p.c).includes(t)));
    if (!m && pr.length === 1) m = pr[0];
    if (m) s.price = m.p;
  });
  return info;
}

// ================================================================ seat matcher
function rowRanges(str) { const o = {}; String(str || '').split(/[,;]+/).forEach(p => { const m = p.trim().match(/^([A-Za-z]+)\s*:\s*(\d+)\s*-\s*(\d+)$/); if (m) o[m[1].toUpperCase()] = [Math.min(+m[2], +m[3]), Math.max(+m[2], +m[3])]; }); return o; }
function rowOffs(str) { const o = {}; String(str || '').split(/[,;]+/).forEach(p => { const m = p.trim().match(/^([A-Za-z]+)\s*:\s*(-?\d+)$/); if (m) o[m[1].toUpperCase()] = +m[2]; }); return o; }
function makeEngine(info, h, S) {
  const grid = new Map();
  for (const s of info.seats) { if (!grid.has(s.row)) grid.set(s.row, new Map()); grid.get(s.row).set(s.num, s); }
  const order = [...grid.keys()].sort(rowCmp), avoid = new Set(list(S.avoidRows));
  const inGrid = r => grid.has(r) && !avoid.has(r);
  const rows = list(h.rows).filter(inGrid);
  const lastRows = list(h.lastResort).map(r => r === 'LAST' ? order[order.length - 1] : r).filter(r => r && grid.has(r) && !rows.includes(r));
  const extras = S.comfortOnly ? [] : order.filter(r => inGrid(r) && !rows.includes(r) && !lastRows.includes(r));
  const cap = +h.maxPrice || +S.maxPrice || Infinity, dec = h.numberDir === 'decreasing';
  const offs = rowOffs(h.rowOffsets), rr = rowRanges(h.rowRanges), recl = list(h.reclinerRows);
  const okSeat = s => !!s && s.free === true && (s.price == null || s.price <= cap) && !(S.skipReclinerSeats && (RECLINER_RX.test(s.tier || '') || recl.includes(s.row)));
  const rng = r => rr[r] || [+h.seatMin || 1, +h.seatMax || 99];
  const allOk = (row, a, n) => { const m = grid.get(row); for (let k = 0; k < n; k++) if (!okSeat(m.get(a + k))) return false; return true; };
  const exists = (row, a, n) => { const m = grid.get(row); for (let k = 0; k < n; k++) if (!m.has(a + k)) return false; return true; };
  const better = (d, best) => !best || d < best.d || (dec && d === best.d);
  const scan = (row, n, test) => { const [lo, hi] = rng(row), c = (lo + hi) / 2; let best = null; for (let a = lo; a + n - 1 <= hi; a++) if (test(row, a, n)) { const d = Math.abs(a + (n - 1) / 2 - c); if (better(d, best)) best = { a, d }; } return best; };
  const pick = (row, n) => scan(row, n, allOk), ideal = (row, n) => scan(row, n, exists);
  const lab = s => s.row + pad2(s.num);
  const labelsOf = (row, a, n) => { const g = []; for (let k = 0; k < n; k++) g.push(grid.get(row).get(a + k)); if (dec) g.reverse(); return g; };
  const build = (kind, tier, parts, n) => {
    const groups = parts.map(([r, a, len]) => labelsOf(r, a, len));
    const seats = [].concat(...groups), prices = seats.map(s => s.price).filter(p => p != null), txtS = groups.map(g => g.map(lab).join(' ')).join(' + ');
    const partial = n < (+S.seats || n) ? 'only ' + n + ' of ' + S.seats + ' · ' : '';
    return { kind, tier, n, seats, labels: seats.map(lab),
      desc: kind === 'split' ? n + ' seats as ' + groups.map(g => g.length).join('+') + ' (same columns, adjacent rows) — ' + txtS : partial + n + ' together — ' + txtS,
      total: prices.length === seats.length ? prices.reduce((x, y) => x + y, 0) : null, perSeat: prices.length ? Math.max.apply(null, prices) : null };
  };
  const together = (n, rs, base) => { for (let i = 0; i < rs.length; i++) { const p = pick(rs[i], n); if (p) return build('together', base + i, [[rs[i], p.a, n]], n); } return null; };
  const splitAll = n => {
    const A = Math.ceil(n / 2), B = n - A, cand = rows.concat(extras), found = [];
    cand.forEach((r1, i) => {
      const pos = order.indexOf(r1), nb = [[order[pos + 1], 0]];
      if (S.splitDirection === 'either') nb.push([order[pos - 1], 0.5]);
      const [lo, hi] = rng(r1), c = (lo + hi) / 2, o1 = offs[r1] || 0; let bestHere = null;
      nb.forEach(([r2, pen]) => {
        const j = cand.indexOf(r2); if (!r2 || j < 0) return;
        const [lo2, hi2] = rng(r2), o2 = offs[r2] || 0;
        for (let a = lo; a + A - 1 <= hi; a++) {
          if (!allOk(r1, a, A)) continue;
          for (let b = a - o1 + o2, bEnd = b + A - B; b <= bEnd; b++) {
            if (b < lo2 || b + B - 1 > hi2 || !allOk(r2, b, B)) continue;
            const score = i + j + pen + Math.abs(a + (A - 1) / 2 - c) / 100;
            if (!bestHere || score < bestHere.score) bestHere = { score, r1, a, r2, b, A, B };
          }
        }
      });
      if (bestHere) found.push(bestHere);
    });
    return found.sort((x, y) => x.score - y.score).map(f => build('split', 50, [[f.r1, f.a, f.A], [f.r2, f.b, f.B]], n));
  };
  const find = () => {
    const n0 = +S.seats || 4;
    let res = together(n0, rows, 0);
    if (!res && S.split && n0 >= 4 && (n0 >= 5 || S.splitSmall)) res = splitAll(n0)[0] || null;
    if (!res) res = together(n0, lastRows, 100);
    if (!res) res = together(n0, extras, 150);
    const minN = Math.max(2, Math.min(n0, +S.minSeats || n0));
    for (let n = n0 - 1; !res && n >= minN; n--) res = together(n, rows, 200) || together(n, lastRows, 300);
    return res;
  };
  return { rows, lastRows, pick, ideal, allOk, labelsOf, lab, build, splitAll, find };
}
const findSeats = (info, h, S) => makeEngine(info, h, S).find();
// The fixed seat plan of a hall with live availability: ideal block per row (your plan), whether it is still free, and the nearest free block.
function seatPlan(info, h, S) {
  const e = makeEngine(info, h, S), n = +S.seats || 4, rows = [];
  const price = labs => { const ps = labs.map(l => { const s = info.seats.find(x => x.row + pad2(x.num) === l); return s ? s.price : null; }); return ps.every(p => p != null) && ps.length ? Math.max.apply(null, ps) : null; };
  e.rows.concat(e.lastRows).forEach((r, i) => {
    const ia = e.ideal(r, n); if (!ia) return;
    const idealL = e.labelsOf(r, ia.a, n).map(e.lab), free = e.allOk(r, ia.a, n), alt = free ? null : e.pick(r, n);
    rows.push({ row: r, tier: i, last: i >= e.rows.length, ideal: idealL, idealFree: free, alt: alt ? e.labelsOf(r, alt.a, n).map(e.lab) : null, price: price(free ? idealL : (alt ? e.labelsOf(r, alt.a, n).map(e.lab) : idealL)) });
  });
  const splits = S.split && n >= 5 ? e.splitAll(n).slice(0, 2).map(x => ({ labels: x.labels, desc: x.desc, perSeat: x.perSeat, total: x.total })) : [];
  const best = e.find();
  return { n, rows, splits, best: best ? { desc: best.desc, labels: best.labels, tier: best.tier, perSeat: best.perSeat } : null };
}

// ================================================================ show filtering
function hallMatches(h, show) {
  if (!show.branch || !rx(h.branchRx || '$^').test(show.branch)) return false;
  if (String(h.hallNo || '') !== '') return show.hallNo != null && String(show.hallNo) === String(h.hallNo);
  return true;
}
// Applies every non-seat rule. opts.pre -> stop before the seat check.
function evaluate(show, info, S, opts) {
  opts = opts || {};
  const no = (code, msg) => ({ ok: false, code, msg });
  const warn = [];
  if (show.movieOk === false) return no('movie', show._movieUnknown ? 'movie not identified' : 'different movie');
  if (S.statusRx && show.status && !rx(S.statusRx).test(show.status)) return no('status', 'status is ' + show.status + ' (not on sale)');
  if (show.available === 0) return no('soldout', 'sold out');
  if (S.skipPremiumHalls && S.premiumHallRx && rx(S.premiumHallRx).test(show.hall || '')) return no('premium-hall', 'VIP/Royal/Recliner hall skipped (' + show.hall + ')');
  let hallIdx = -1, h = null;
  if (show.branch || show.hall) {
    hallIdx = S.halls.findIndex(x => x.enabled && hallMatches(x, show));
    if (hallIdx < 0) return no('hall', 'not in your hall list');
    h = S.halls[hallIdx];
  }
  if (!h) return { ok: false, code: 'unknown-meta', msg: 'branch/hall could not be read', hallIdx: -1, warn };
  const cap = +h.maxPrice || +S.maxPrice || Infinity;
  if (show.minPrice != null && show.minPrice > cap) return no('price', 'cheapest seat ' + money(show.minPrice) + ' is above your cap ' + money(cap));
  const fmt = h.format || S.format;
  if (fmt && fmt !== 'Any') {
    if (show.format) { if (!rx('\\b' + fmt + '\\b').test(show.format)) return no('format', 'format is ' + show.format + ', wanted ' + fmt); }
    else if (!S.acceptUnknownFormat) return no('format', 'format unknown');
    else warn.push('format not confirmed as ' + fmt);
  }
  let mins = null;
  if (show.startsAt) {
    const t = dhaka(show.startsAt), ds = t.y + '-' + pad2(t.mo) + '-' + pad2(t.d); mins = t.h * 60 + t.mi;
    if (S.dateFrom && ds < S.dateFrom) return no('date', 'date ' + ds + ' before ' + S.dateFrom);
    if (S.dateTo && ds > S.dateTo) return no('date', 'date ' + ds + ' after ' + S.dateTo);
  } else mins = clockMins(show.clock);
  const from = hhmm(h.timeFrom || S.timeFrom, 0), to = hhmm(h.timeTo || S.timeTo, 1439);
  if (mins != null && !inWin(mins, from, to)) return no('time', 'show time outside window ' + (h.timeFrom || S.timeFrom) + '–' + (h.timeTo || S.timeTo));
  if (opts.pre) return { ok: true, code: 'needs-seats', hallIdx, hall: h, warn };
  if (!info || !info.seats || !info.seats.length || info.free + info.sold === 0) return { ok: false, code: 'unreadable', msg: 'seat map could not be read', hallIdx, hall: h, warn };
  const res = findSeats(info, h, S);
  if (!res) return no('no-seats', 'no ' + S.seats + ' seats match your rules (' + info.free + ' free overall)');
  return { ok: true, code: 'match', hallIdx, hall: h, result: res, tier: res.tier, warn };
}

// ================================================================ launch planning (per-hall messages, first bookable show of each hall)
const bookable = (sh, S, now) => {
  if (sh.startsAt != null && sh.startsAt - (sh.cutoff || 0) * 6e4 - (+S.startMarginMin || 0) * 6e4 <= now) return false;
  const need = +S.minSeats || +S.seats || 1;
  return !(sh.available != null && sh.available < need);
};
function planLaunch(shows, S, sent, now) {
  sent = sent || {}; now = now || Date.now();
  const S2 = Object.assign({}, S, { format: 'Any', halls: S.halls.map(h => Object.assign({}, h, { format: 'Any' })) });
  const per = S.halls.map((h, i) => ({ idx: i, h, cands: [] })), unclear = [];
  let movieShows = 0, onSale = 0;
  for (const sh of shows) {
    if (sh.movieOk === false) continue;
    movieShows++;
    const sOk = !S.statusRx || !sh.status || rx(S.statusRx).test(sh.status);
    if (sOk && sh.available !== 0) onSale++;
    const ev = evaluate(sh, null, S2, { pre: true });
    if (ev.code === 'needs-seats') { if (bookable(sh, S, now)) per[ev.hallIdx].cands.push(sh); continue; }
    if (sOk && sh.available !== 0 && (ev.code === 'unknown-meta' || (ev.code === 'hall' && !sh.hall && sh.branch && S.halls.some(h => h.enabled && rx(h.branchRx).test(sh.branch))))) unclear.push(sh);
  }
  const halls = [], waiting = [], total = S.halls.filter(h => h.enabled).length;
  per.forEach(p => {
    if (!p.h.enabled) return;
    const c = p.cands.sort((a, b) => sortKey(a) - sortKey(b)), want = p.h.format || S.format;
    const fOk = sh => !want || want === 'Any' || !sh.format || rx('\\b' + want + '\\b').test(sh.format);
    const good = c.filter(fOk), alt = c.filter(x => !fOk(x));
    let lst = good, altFormat = false;
    if (!lst.length && S.fallbackAnyFormat && alt.length) { lst = alt; altFormat = true; }
    if (!lst.length) { waiting.push(p.h.label + (alt.length ? ' (only ' + [...new Set(alt.map(x => x.format))].join('/') + ' listed)' : '')); return; }
    halls.push({ idx: p.idx, rank: p.idx + 1, total, h: p.h, first: lst[0], cands: lst, others: lst.slice(1, 1 + Math.max(0, +S.extraShows || 0)), altFormat, line: '', update: !!sent[p.h.label] && sent[p.h.label] !== lst[0].id, isNew: sent[p.h.label] !== lst[0].id });
  });
  return { halls, waiting, unclear, anyNew: halls.some(x => x.isNew), movieShows, onSale };
}
function seatLine(ev, show) {
  if (!ev) return '';
  if (ev.code === 'match') {
    const r = ev.result, emo = r.tier === 0 ? '🟢' : r.tier <= 2 ? '🟡' : r.tier < 100 ? '🟠' : '⚪';
    const p = r.perSeat != null ? ' · ' + money(r.perSeat) + ' each' + (r.total != null ? ' (' + money(r.total) + ' total)' : '') : (show.minPrice != null ? ' · ' + money(show.minPrice) + (show.maxPrice > show.minPrice ? '–' + money(show.maxPrice) : '') + ' per seat' : '');
    return emo + ' ' + r.desc + p;
  }
  if (ev.code === 'unreadable') return '⚠️ seat map not readable — check on the page';
  if (ev.code === 'no-seats') return '❌ ' + ev.msg;
  return '';
}
function hallMessage(x, S, o) {
  const sh = x.first, h = x.h, Ls = [];
  Ls.push((o.test ? '🧪 <b>TEST</b> · ' : '') + '🚨 <b>' + esc(S.movieName || 'Movie') + '</b> — tickets are live!  <i>(#' + x.rank + ' of ' + x.total + ')</i>');
  Ls.push('🏛 <b>' + esc(sh.branch || h.label) + (sh.hall ? ' · ' + esc(sh.hall) : '') + '</b>');
  if (sh.startsAt) { const t = dhaka(sh.startsAt); Ls.push('📅 ' + DAYS[t.dow] + ', ' + t.d + ' ' + MONS[t.mo - 1] + ' ' + t.y + '    🕘 ' + ampm(t)); } else Ls.push('🕘 ' + esc(sh.clock || 'time not readable'));
  Ls.push('🎬 ' + (sh.format ? esc(sh.format) : 'format not readable') + '    💺 ' + (sh.available != null ? sh.available + (sh.total ? ' of ' + sh.total : '') + ' seats free' : 'seat count not readable'));
  if (x.update) Ls.push('🔄 <b>Update</b> — this replaces the earlier show for this hall');
  if (x.altFormat) Ls.push('⚠️ no ' + esc(h.format || S.format) + ' show listed yet — this is the first ' + esc(sh.format || 'other-format') + ' show');
  if (x.line) Ls.push(esc(x.line));
  Ls.push('👉 <a href="' + sh.link + '">Open seat page</a>');
  if (x.others && x.others.length) Ls.push('➕ ' + x.others.map(s => '<a href="' + s.link + '">' + esc(s.startsAt && sh.startsAt && dayKey(s.startsAt) === dayKey(sh.startsAt) ? ampm(dhaka(s.startsAt)) : showWhen(s)) + '</a>').join(' · '));
  Ls.push('⏱ detected ' + fmtClock(o.now || Date.now()));
  if (o.extra) Ls.push('', o.extra);
  return { idx: x.idx, rank: x.rank, label: h.label, html: Ls.join('\n'), buttons: [{ text: ('🎟 Open seat page · ' + (sh.startsAt ? ampm(dhaka(sh.startsAt)) : (sh.clock || ''))).slice(0, 56), url: sh.link }] };
}
function buildLaunch(plan, S, o) {
  o = o || {};
  const msgs = plan.halls.map((x, i) => {
    let extra = '';
    if (i === plan.halls.length - 1) {
      if (plan.waiting.length) extra += '⏳ Not listed yet: ' + esc(plan.waiting.join(', '));
      if (plan.unclear.length) extra += (extra ? '\n' : '') + '⚠️ Could not identify the hall for: ' + plan.unclear.slice(0, 4).map(s => '<a href="' + s.link + '">' + esc((s.branch || 'show') + ' ' + showWhen(s)) + '</a>').join(' · ');
    }
    return hallMessage(x, S, { test: o.test, now: o.now, extra });
  });
  const first = plan.halls[0];
  return { messages: msgs, title: (o.test ? '[TEST] ' : '') + (S.movieName || 'Movie') + ' — tickets are live!',
    text: plan.halls.map(x => x.rank + '. ' + (x.first.branch || x.h.label) + ' ' + (x.first.startsAt ? ampm(dhaka(x.first.startsAt)) : '')).join('\n'),
    link: first ? first.first.link : 'https://starcineplex.com/', links: plan.halls.map(x => x.first.link) };
}

// ================================================================ simulation
function simulate(S0) {
  const out = [], add = (name, pass, detail) => out.push({ name, pass: !!pass, detail: detail || '' });
  const S = Object.assign({}, S0, { skipPremiumHalls: true, fallbackAnyFormat: true, comfortOnly: true, split: true, splitDirection: 'behind', seats: 5, minSeats: 5, startMarginMin: 0 });
  const letters = 'ABCDEFGHJKLMNPQRS'.split('');
  const enabled = S.halls.map((h, i) => ({ h, i })).filter(x => x.h.enabled);
  if (!enabled.length) { add('At least one hall must be enabled', false, 'enable a hall on the Halls tab'); return { rows: out, sample: null }; }
  const NOW = parseTime('2026-12-10 00:00'), DAY = 864e5;
  const mkInfo = (h, fn) => { const recl = list(h.reclinerRows), seats = []; letters.forEach(r => { for (let n = 1; n <= 24; n++) seats.push({ row: r, num: n, free: fn(r, n), price: recl.includes(r) ? 750 : 650, tier: recl.includes(r) ? 'Semi Recliner' : 'Premium' }); }); return { seats, free: seats.filter(s => s.free).length, sold: seats.filter(s => !s.free).length, unknown: 0 }; };
  const win = h => { let a = hhmm(h.timeFrom || S.timeFrom, 0), b = hhmm(h.timeTo || S.timeTo, 1439); if (a > b) a = 0; return [a, b]; };
  const at = m => parseTime('2026-12-18 ' + pad2(Math.floor(m / 60)) + ':' + pad2(m % 60));
  let n = 0;
  const wantOf = h => { const f = h.format || S.format; return f && f !== 'Any' ? f : '3D'; };
  const mk = (h, mins, o) => { n++; return Object.assign({ id: 'sim-' + n, status: 'Selling', movieOk: true, startsAt: at(mins), clock: null, branch: h.label + ' ' + String(h.branchRx).split('|')[0], hall: 'Hall ' + (h.hallNo || 1), hallNo: +h.hallNo || 1, format: wantOf(h), available: 200, total: 248, minPrice: 400, maxPrice: 500, cutoff: 0, pricing: [], link: seatLink('sim-' + n), movieId: 'm' }, o || {}); };
  const times = h => { const [a, b] = win(h), t = [a + 30, a + 120, a + 240].filter(x => x <= b); return t.length ? t : [a]; };

  // ---- seat rules (first enabled hall)
  const h = Object.assign({}, enabled[0].h), SS = Object.assign({}, S, { halls: [h] });
  const lo = +h.seatMin || 1, hi = +h.seatMax || 20, mid = Math.floor((lo + hi) / 2), rowsIn = list(h.rows).filter(r => letters.includes(r));
  const offs = rowOffs(h.rowOffsets), rrg = rowRanges(h.rowRanges), off = r => offs[r] || 0, lastRow = list(h.lastResort)[0] || 'S', lr = rrg[lastRow] || [lo, hi];
  const seatTest = (name, expectMatch, info, SX, showO) => { const ev = evaluate(mk(h, times(h)[0], showO), info, SX || SS); add('Seats · ' + name, ev.ok === expectMatch, (expectMatch ? 'expected match' : 'expected no match') + ' → ' + (ev.ok ? (ev.result ? ev.result.desc : ev.msg) : ev.msg)); return ev; };
  seatTest('all seats free → best row', true, mkInfo(h, () => true));
  if (rowsIn.length > 1) seatTest('best row sold out → next row', true, mkInfo(h, r => r !== rowsIn[0]));
  const pairs = rowsIn.map(r => [r, letters[letters.indexOf(r) + 1]]).filter(p => p[1] && rowsIn.includes(p[1]));
  const splitInfo = p => { const a = mid - 1, b = a - off(p[0]) + off(p[1]); return mkInfo(h, (r, k) => (r === p[0] && k >= a && k <= a + 2) || (r === p[1] && k >= b && k <= b + 1)); };
  const p1 = pairs.find(p => off(p[0]) === off(p[1])), p2 = pairs.find(p => off(p[0]) !== off(p[1]));
  if (p1) seatTest('no 5 together, but 3 + 2 behind (' + p1.join('→') + ')', true, splitInfo(p1));
  if (p2) seatTest('3 + 2 across a numbering offset (' + p2.join('→') + ')', true, splitInfo(p2));
  if (lo > 1) seatTest('only side-block seats free', false, mkInfo(h, (r, k) => k < lo || k > hi));
  seatTest('only last-resort row free (' + lastRow + ')', true, mkInfo(h, (r, k) => r === lastRow && k >= lr[0] && k <= lr[1]));
  seatTest('only rows A–D free', false, mkInfo(h, r => 'ABCD'.includes(r)));
  seatTest('price above your cap', false, mkInfo(h, () => true), Object.assign({}, SS, { maxPrice: 100 }));
  seatTest('seat map unreadable → flagged, not silently dropped', false, { seats: [], free: 0, sold: 0, unknown: 0 });
  // ---- seat-page plan (the list shown on the seat page)
  const spAll = seatPlan(mkInfo(h, () => true), h, SS), top = spAll.rows[0];
  add('Seat page · your plan lists every row with its ideal block', spAll.rows.length >= Math.min(rowsIn.length, 1) && top && top.idealFree && top.ideal.length === 5, top ? top.row + ': ' + top.ideal.join(' ') : 'no rows');
  const spTaken = seatPlan(mkInfo(h, (r, k) => !(top && r === top.row && top.ideal.includes(r + pad2(k)))), h, SS);
  add('Seat page · a taken ideal block is flagged (and a free alternative is offered if one exists)', spTaken.rows[0] && !spTaken.rows[0].idealFree, spTaken.rows[0] ? spTaken.rows[0].row + ' taken' + (spTaken.rows[0].alt ? ' → ' + spTaken.rows[0].alt.join(' ') : ' → no free block in this row') : '');

  // ---- launch planning (all enabled halls)
  const all = []; enabled.forEach(x => times(x.h).forEach(t => all.push(mk(x.h, t))));
  const plan1 = planLaunch(all, S, {}, NOW);
  const okOrder = plan1.halls.length === enabled.length && plan1.halls.every((x, i) => x.idx === enabled[i].i);
  const okFirst = plan1.halls.every(x => x.first.startsAt === Math.min.apply(null, all.filter(s => s.branch === x.first.branch && s.hall === x.first.hall).map(s => s.startsAt)));
  add('Launch · every hall gets its own entry, ranked, earliest show first', okOrder && okFirst, plan1.halls.map(x => x.rank + ':' + ampm(dhaka(x.first.startsAt))).join('  '));
  const sent = {}; plan1.halls.forEach(x => { sent[x.h.label] = x.first.id; });
  add('Launch · same data again → nothing new to alert', !planLaunch(all, S, sent, NOW).anyNew);
  const early = mk(enabled[0].h, win(enabled[0].h)[0] + 5), p3 = planLaunch(all.concat([early]), S, sent, NOW);
  add('Launch · an earlier show appears → alert again', p3.anyNew && p3.halls[0].first.id === early.id);
  const w0 = enabled[0].h, t0 = times(w0);
  add('Launch · show not on sale (Draft) is ignored', planLaunch([mk(w0, t0[0], { status: 'Draft' })], S, {}, NOW).halls.length === 0);
  add('Launch · other movie is ignored', planLaunch([mk(w0, t0[0], { movieOk: false })], S, {}, NOW).halls.length === 0);
  add('Launch · VIP/Royal hall is ignored', planLaunch([mk(w0, t0[0], { hall: 'Royal Hall ' + (w0.hallNo || 1) })], S, {}, NOW).halls.length === 0);
  const w = win(w0);
  if (w[1] < 1439) add('Launch · show after your latest start time is ignored', planLaunch([mk(w0, Math.min(1439, w[1] + 60))], S, {}, NOW).halls.length === 0);
  const fx = enabled.find(x => (x.h.format || S.format) !== 'Any');
  if (fx) { const o = fx.h.format || S.format, other = o === '3D' ? '2D' : '3D', pl = planLaunch([mk(fx.h, times(fx.h)[0], { format: other })], S, {}, NOW); add('Launch · no ' + o + ' show → first ' + other + ' show with a warning', pl.halls.length === 1 && pl.halls[0].altFormat); }
  const hn = enabled.find(x => String(x.h.hallNo || '') !== '');
  if (hn) {
    add('Launch · wrong hall number (Hall 9) is ignored', planLaunch([mk(hn.h, times(hn.h)[0], { hall: 'Hall 9', hallNo: 9 })], S, {}, NOW).halls.length === 0);
    const pu = planLaunch([mk(hn.h, times(hn.h)[0], { hall: '', hallNo: null })], S, {}, NOW);
    add('Launch · unreadable hall name → "could not identify", never guessed', pu.halls.length === 0 && pu.unclear.length === 1);
  }
  // ---- next show / next day fallback
  const a = times(w0)[0], t2 = times(w0)[1] || a + 60;
  const s1 = mk(w0, a), s2 = mk(w0, t2), d2 = mk(w0, a, { startsAt: at(a) + DAY });
  add('Fallback · first show already started → next show of the same day', planLaunch([s1, s2, d2], S, {}, s1.startsAt + 6e4).halls[0].first.id === s2.id);
  add('Fallback · first show has too few seats → next show', planLaunch([Object.assign({}, s1, { available: 2 }), s2, d2], S, {}, NOW).halls[0].first.id === s2.id);
  add('Fallback · online sales already closed for that show → skipped', planLaunch([Object.assign({}, s1, { cutoff: 60 }), s2], S, {}, s1.startsAt - 30 * 6e4).halls[0].first.id === s2.id);
  add('Fallback · everything on day 1 unavailable → same hall, next day', planLaunch([Object.assign({}, s1, { available: 0 }), Object.assign({}, s2, { status: 'Closed' }), d2], S, {}, NOW).halls[0].first.id === d2.id);
  // ---- messages & who receives what
  const lines = {}; plan1.halls.forEach(x => { lines[x.idx] = seatLine(evaluate(x.first, mkInfo(x.h, () => true), Object.assign({}, S, { format: 'Any', halls: S.halls.map(q => Object.assign({}, q, { format: 'Any' })) })), x.first); x.line = lines[x.idx]; });
  const built = buildLaunch(plan1, S, { test: true });
  const must = (m, x) => ['tickets are live', x.first.link, 'Hall', ' seats free', ' · '].every(k => m.html.includes(k)) && /\b\d{4}\b/.test(m.html) && (!x.first.format || m.html.includes(x.first.format));
  add('Message · one message per hall with movie, branch/hall, date, time, format, seats free and link', built.messages.length === plan1.halls.length && built.messages.every((m, i) => must(m, plan1.halls[i])) && built.messages.every(m => m.html.length < 4000), built.messages.length + ' messages, longest ' + Math.max.apply(null, built.messages.map(m => m.html.length)) + ' characters');
  if (enabled.length >= 2) {
    const A = enabled[0].h.label, B = enabled[1].h.label, Sx = Object.assign({}, S, { telegram: { token: 't', chats: [{ id: '1', name: 'A', only: [A] }, { id: '2', name: 'B', only: [B] }, { id: '3', name: 'C', only: null }] } });
    add('Recipients · each chat only gets the halls assigned to it', chatsFor(Sx, A).map(c => c.name).join() === 'A,C' && chatsFor(Sx, B).map(c => c.name).join() === 'B,C', 'hall 1 → ' + chatsFor(Sx, A).map(c => c.name).join('+') + ' · hall 2 → ' + chatsFor(Sx, B).map(c => c.name).join('+'));
  }
  return { rows: out, sample: { plan: plan1, S, built } };
}

const api = { rx, esc, shape, buildDict, defaultSettings, defaultHalls, mergeSettings, chatsFor, parseTime, fmtTime, fmtClock, showWhen, dhaka, blobsFromText, findShows, parseSeats, fillPrices, findSeats, seatPlan, evaluate, hallMatches, sortKey, planLaunch, bookable, seatLine, hallMessage, buildLaunch, simulate, seatLink, UUID_ANY };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StarLib = api;
})(typeof self !== 'undefined' ? self : this);
