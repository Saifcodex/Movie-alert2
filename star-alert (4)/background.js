importScripts('lib.js');
const L = self.StarLib, store = chrome.storage.local;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getS() { const { settings } = await store.get('settings'); return L.mergeSettings(settings); }
async function getState() { const { state } = await store.get('state'); return Object.assign({ paused: false, sent: {}, count: {}, unclearSent: [], unknownSeen: null, fails: 0, down: false, lastHeartbeat: 0 }, state || {}); }
const setState = s => store.set({ state: s });
async function addHistory(e) { const { history } = await store.get('history'); await store.set({ history: [e].concat(history || []).slice(0, 200) }); }

// ------------------------------------------------------------ Telegram
async function tg(S, method, body) { const r = await fetch('https://api.telegram.org/bot' + S.telegram.token + '/' + method, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return r.json(); }
const keyboard = b => (b && b.length ? { inline_keyboard: b.map(x => [{ text: x.text, url: x.url }]) } : undefined);
async function tgSend(S, chats, html, buttons) {
  if (!S.telegram.token) return { ok: false, error: 'Telegram token missing', names: [] };
  if (!chats.length) return { ok: false, error: 'no chat receives this', names: [] };
  const errs = [], names = [];
  await Promise.all(chats.map(async c => {
    try {
      const j = await tg(S, 'sendMessage', { chat_id: String(c.id).trim(), text: html, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard(buttons) });
      if (j.ok) names.push(c.name || c.id); else errs.push((c.name || c.id) + ': ' + j.description);
    } catch (e) { errs.push((c.name || c.id) + ': ' + e.message); }
  }));
  return { ok: !errs.length, error: errs.join('; '), names };
}
const allChats = S => ((S.telegram || {}).chats || []).filter(c => c && String(c.id || '').trim());
const tgAll = (S, html) => tgSend(S, allChats(S), html);

// ------------------------------------------------------------ PC alerts: notification + alarm that rings until stopped
function desktopNotify(a) {
  chrome.notifications.create('seat:' + a.link + '|' + Date.now(), { type: 'basic', iconUrl: 'icons/icon128.png', title: a.title, message: a.message, priority: 2, requireInteraction: true, buttons: [{ title: 'Open all halls' }, { title: '🔕 Stop alarm' }] });
}
async function ensureOffscreen() { if (!(await chrome.offscreen.hasDocument())) await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Alarm sound for ticket alerts' }); }
async function startRinging(S) {
  if (!S.sound) return;
  const loop = S.soundLoop !== false, ms = loop ? Math.max(1, +S.soundMaxMin || 10) * 60000 : 4000;
  await store.set({ ringing: { t: Date.now(), until: Date.now() + ms } });
  chrome.action.setBadgeText({ text: '!' }); chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
  try { await ensureOffscreen(); chrome.runtime.sendMessage({ type: 'play', loop, maxMs: ms }).catch(() => {}); } catch (e) { /* ignore */ }
}
async function stopRinging() {
  await store.remove('ringing'); chrome.action.setBadgeText({ text: '' });
  chrome.runtime.sendMessage({ type: 'stop' }).catch(() => {});
}
async function ringCheck() { const { ringing } = await store.get('ringing'); if (ringing && ringing.until < Date.now()) await stopRinging(); }
chrome.notifications.onClicked.addListener(id => { stopRinging(); chrome.notifications.clear(id); if (id.startsWith('seat:')) chrome.tabs.create({ url: id.slice(5).split('|')[0] }); });
chrome.notifications.onButtonClicked.addListener(async (id, i) => {
  chrome.notifications.clear(id); await stopRinging();
  if (i === 0) { const { lastLaunch } = await store.get('lastLaunch'); ((lastLaunch && lastLaunch.links) || []).forEach(l => chrome.tabs.create({ url: l, active: false })); }
});
chrome.notifications.onClosed.addListener((id, byUser) => { if (byUser) stopRinging(); });
chrome.action.onClicked.addListener(() => { stopRinging(); chrome.runtime.openOptionsPage(); });

// ------------------------------------------------------------ fetching (worker first, the site's own tab as fallback)
const hostFail = {};
const challenge = t => t.length < 30000 && /just a moment|cf-chl|attention required|access denied|_incapsula|captcha/i.test(t.slice(0, 4000));
async function fetchText(url, S) {
  let host = ''; try { host = new URL(url).host; } catch (e) { return { ok: false, status: 0, text: '', error: 'bad url' }; }
  const mode = S.fetchMode || 'auto';
  const skipWorker = mode === 'tab' || (mode === 'auto' && hostFail[host] && Date.now() - hostFail[host] < 30 * 6e4);
  if (!skipWorker) {
    try {
      const r = await fetch(url, { credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json,text/html,*/*' } });
      const text = await r.text();
      if (r.ok && !challenge(text)) return { ok: true, status: r.status, text, via: 'worker' };
      if (mode === 'worker' || [400, 404, 410].includes(r.status)) return { ok: false, status: r.status, text, via: 'worker' };
    } catch (e) { if (mode === 'worker') return { ok: false, status: 0, text: '', via: 'worker', error: e.message }; }
    hostFail[host] = Date.now();
  }
  return tabFetch(url);
}
async function siteTab() {
  let [tab] = await chrome.tabs.query({ url: ['https://starcineplex.com/*', 'https://*.starcineplex.com/*'] });
  if (tab && tab.discarded) { await chrome.tabs.reload(tab.id); tab = null; }
  if (!tab) {
    tab = await chrome.tabs.create({ url: 'https://starcineplex.com/', active: false, pinned: true });
    await new Promise(res => { const f = (id, i) => { if (id === tab.id && i.status === 'complete') { chrome.tabs.onUpdated.removeListener(f); res(); } }; chrome.tabs.onUpdated.addListener(f); setTimeout(res, 20000); });
  }
  return tab;
}
async function tabFetch(url, retry) {
  try {
    const tab = await siteTab();
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', args: [url], func: async u => { const x = await fetch(u, { credentials: 'include' }); return { status: x.status, text: await x.text() }; } });
    const v = r.result;
    return { ok: v.status >= 200 && v.status < 300 && !challenge(v.text), status: v.status, text: v.text, via: 'tab' };
  } catch (e) { if (!retry) { await sleep(800); return tabFetch(url, true); } return { ok: false, status: 0, text: '', via: 'tab', error: e.message }; }
}

// ------------------------------------------------------------ id -> name lookup (venues, halls, movies)
async function getDict(S, fetched, report, force) {
  const entries = fetched.flatMap(f => f.blobs.map(blob => ({ url: f.u, blob })));
  const { captured, dictCache } = await store.get(['captured', 'dictCache']);
  (captured || []).forEach(c => L.blobsFromText(c.body).forEach(blob => entries.push({ url: c.url, blob })));
  let cache = dictCache || { t: 0, tried: 0, items: [] };
  const age = Date.now() - cache.t, sinceTry = Date.now() - cache.tried;
  if ((age > 30 * 6e4 || !cache.complete || force) && sinceTry > 120000) {
    const base = fetched.map(f => f.u).find(u => /\/shows(\?|$)/.test(u));
    if (base) {
      const root = base.replace(/\/shows(\?.*)?$/, ''), origin = new URL(base).origin;
      const cands = [root + '/venues', root + '/halls', root + '/movies', origin + '/catalog/api/movies', origin + '/inventory/api/movies', root + '/cinemas', root + '/screens'];
      const got = await Promise.all(cands.map(async u => { const r = await fetchText(u, S); return r.ok && /^\s*[\[{]/.test(r.text) ? { url: u, body: r.text.slice(0, 500000) } : null; }));
      const byUrl = new Map(cache.items.map(i => [i.url, i])); got.filter(Boolean).forEach(i => byUrl.set(i.url, i));
      cache.items = [...byUrl.values()];
    }
    const probe = L.buildDict(cache.items.flatMap(it => L.blobsFromText(it.body).map(blob => ({ url: it.url, blob }))));
    const kinds = k => [...probe.keys()].some(x => x.startsWith(k));
    cache.complete = kinds('branch:') && kinds('hall:') && kinds('movie:');
    cache.tried = Date.now(); if (cache.complete) cache.t = Date.now();
    await store.set({ dictCache: cache });
  }
  cache.items.forEach(it => L.blobsFromText(it.body).forEach(blob => entries.push({ url: it.url, blob })));
  const d = L.buildDict(entries); report.dictSize = d.size; return d;
}

// ------------------------------------------------------------ data collection
let lastShape = '';
async function collectShows(S, opts, report) {
  const urls = (S.showSources || []).filter(Boolean), fetched = [];
  await Promise.all(urls.map(async (u, i) => { const r = await fetchText(u, S); fetched[i] = { u, r, blobs: L.blobsFromText(r.text) }; }));
  report.mainOk = fetched.length > 0 && fetched[0].r.ok && fetched[0].blobs.length > 0;
  report.sources = fetched.map(f => ({ url: f.u, status: f.r.status, via: f.r.via, bytes: f.r.text.length, error: f.r.error || (f.r.ok ? '' : 'not readable'), shape: opts.test && f.blobs.length ? L.shape(f.blobs[0]).slice(0, 3000) : '' }));
  let dict = await getDict(S, fetched, report, false);
  const parse = d => { const m = new Map(); fetched.forEach(f => L.findShows(f.blobs, d).forEach(x => m.set(x.id, x))); return [...m.values()]; };
  let shows = parse(dict);
  if (shows.some(x => (x.movieId && !dict.has('movie:' + x.movieId)) || !x.branch || !x.hall)) { dict = await getDict(S, fetched, report, true); shows = parse(dict); }
  let mm = S.movieMatch;
  if (opts.movieUrl) { const slug = opts.movieUrl.split('?')[0].replace(/\/+$/, '').split('/').pop(); if ([...dict.keys()].some(k => k.startsWith('movie:'))) mm = slug; }
  const names = [...dict.entries()].filter(([k]) => k.startsWith('movie:')).map(([, v]) => v);
  const hit = names.find(n => L.rx(mm || S.movieMatch).test(n));
  report.catalog = { movies: names.length, found: !!hit, name: hit || '' }; report.movieFilter = mm; report.shows = shows.length;
  if (opts.noFilter) return shows;
  if (opts.movieId) { shows.forEach(s => { s.movieOk = s.movieId === opts.movieId; }); report.movieFilter = (shows.find(s => s.movieId === opts.movieId) || {})._title || opts.movieId; return shows; }
  return shows.map(s => { if (mm) { if (s._title) s.movieOk = L.rx(mm).test(s._title); else { s.movieOk = false; s._movieUnknown = true; } } return s; });
}
async function fetchSeats(S, sh) {
  const r = await fetchText(S.seatsSource.replace('{showId}', sh.id).replace('{seatMapId}', sh.seatMapId || ''), S);
  if (!r.ok) return { ok: false, status: r.status };
  const blobs = L.blobsFromText(r.text); if (blobs[0]) lastShape = L.shape(blobs[0]).slice(0, 2500);
  return { ok: true, info: L.fillPrices(L.parseSeats(blobs), sh) };
}
const noFormat = S => Object.assign({}, S, { format: 'Any', halls: S.halls.map(h => Object.assign({}, h, { format: 'Any' })) });
function relax(S, o) {
  if (o.relaxFormat) { S.format = 'Any'; S.halls.forEach(h => { h.format = 'Any'; }); }
  if (o.relaxTime) { S.timeFrom = '00:00'; S.timeTo = '23:59'; S.dateFrom = S.dateTo = ''; S.halls.forEach(h => { h.timeFrom = ''; h.timeTo = ''; }); }
  return S;
}

// ------------------------------------------------------------ seat verification: pick the first show that really has seats for the group
const seatCache = new Map();
async function seatCheck(S2, sh) {
  const c = seatCache.get(sh.id); if (c && Date.now() - c.t < 20000) return c;
  let r; try { r = await Promise.race([fetchSeats(S2, sh), sleep(3500).then(() => ({ ok: false, timeout: true }))]); } catch (e) { r = { ok: false }; }
  const ev = L.evaluate(sh, r.ok ? r.info : null, S2, {}), out = { t: Date.now(), code: ev.code, line: L.seatLine(ev, sh) };
  seatCache.set(sh.id, out); return out;
}
async function verifyPlan(S, plan, st) {
  if (S.verifySeats === false) return;
  const S2 = noFormat(S);
  await Promise.race([Promise.all(plan.halls.map(async x => {
    let chosen = null, fallback = null;
    for (const sh of x.cands.slice(0, 6)) {
      const r = await seatCheck(S2, sh);
      if (r.code === 'match' || r.code === 'unreadable') { chosen = { sh, r }; break; }
      if (!fallback) fallback = { sh, r };
    }
    const p = chosen || fallback; if (!p) return;
    x.first = p.sh; x.line = p.r.line; x.noSeats = !chosen;
    x.others = x.cands.filter(s => L.sortKey(s) > L.sortKey(p.sh)).slice(0, Math.max(0, +S.extraShows || 0));
    x.update = !!st.sent[x.h.label] && st.sent[x.h.label] !== x.first.id; x.isNew = st.sent[x.h.label] !== x.first.id;
  })), sleep(5500)]);
}

// ------------------------------------------------------------ delivering alerts
async function deliver(S, built, test, plan) {
  const t0 = Date.now();
  if (S.browserNotify) desktopNotify({ title: built.title, message: built.text, link: built.link });
  if (S.sound) startRinging(S);
  if (S.openTab && !test) chrome.tabs.create({ url: built.link, active: true });
  await store.set({ lastLaunch: { t: t0, links: built.links } });
  const delivered = [];
  for (const m of built.messages) {
    const chats = L.chatsFor(S, m.label), res = await tgSend(S, chats, m.html, m.buttons);
    delivered.push({ rank: m.rank, label: m.label, chats: res.names, ok: res.ok, error: res.error });
  }
  return delivered;
}
async function launch(S, plan, st, test) {
  const fresh = Object.assign({}, plan, { halls: plan.halls.filter(x => x.isNew) });
  const built = L.buildLaunch(fresh, S, { test, now: Date.now() });
  const delivered = await deliver(S, built, test, fresh);
  if (!test) await addHistory({ t: Date.now(), summary: built.text, links: fresh.halls.map(x => ({ rank: x.rank, link: x.first.link })), telegram: delivered.map(d => '#' + d.rank + ' ' + (d.ok ? '→ ' + d.chats.join(', ') : 'failed: ' + d.error)).join('\n') });
  return { built, delivered };
}

// ------------------------------------------------------------ one check
let busy = false;
async function runCheck(opts) { if (busy) return { busy: true }; busy = true; try { return await doCheck(opts || {}); } finally { busy = false; } }
async function waitIdle() { for (let i = 0; i < 40 && busy; i++) await sleep(500); }
const summary = (plan, report) => ({
  at: report.at, catalog: report.catalog, movieShows: plan.movieShows, onSale: plan.onSale, mainOk: report.mainOk,
  halls: plan.halls.map(x => ({ rank: x.rank, label: x.h.label, branch: x.first.branch, hall: x.first.hall, when: L.showWhen(x.first), format: x.first.format, free: x.first.available, link: x.first.link, alt: x.altFormat, line: x.line, others: x.others.map(s => ({ when: L.showWhen(s), link: s.link })) })),
  waiting: plan.waiting, unclear: plan.unclear.map(s => ({ branch: s.branch, hall: s.hall, when: L.showWhen(s), link: s.link }))
});
async function doCheck(opts) {
  const S = relax(await getS(), opts), st = await getState(), report = { at: Date.now(), test: !!opts.test };
  const shows = await collectShows(S, opts, report);
  const plan = L.planLaunch(shows, S, opts.test ? {} : st.sent, Date.now());
  if (opts.test || plan.anyNew) await verifyPlan(S, plan, opts.test ? { sent: {} } : st);
  if (!opts.test) plan.halls.forEach(x => { if (x.isNew && st.sent[x.h.label] && (st.count[x.h.label] || 0) >= (+S.realertLimit || 3)) { x.isNew = false; st.sent[x.h.label] = x.first.id; } });
  plan.anyNew = plan.halls.some(x => x.isNew);
  report.plan = summary(plan, report);
  if (opts.test) {
    const built = L.buildLaunch(plan, S, { test: true, now: Date.now() });
    report.messages = built.messages.map(m => m.html); report.seatShape = lastShape;
    if (opts.send && plan.halls.length) report.delivered = await deliver(S, built, true, plan);
    return report;
  }
  await store.set({ lastPlan: report.plan });
  if (report.mainOk) {
    if (plan.anyNew && plan.halls.length) {
      plan.halls.forEach(x => { if (x.isNew) { st.sent[x.h.label] = x.first.id; st.count[x.h.label] = (st.count[x.h.label] || 0) + 1; } });
      plan.unclear.forEach(s => st.unclearSent.push(s.id));
      await setState(st); await launch(S, plan, st, false);
    } else {
      const fresh = plan.unclear.filter(s => !st.unclearSent.includes(s.id));
      if (fresh.length) {
        fresh.forEach(s => st.unclearSent.push(s.id));
        const html = '⚠️ <b>' + L.esc(S.movieName) + ' shows went on sale but I could not identify the hall:</b>\n' + fresh.slice(0, 5).map(s => '👉 <a href="' + s.link + '">' + L.esc((s.branch || 'show') + ' · ' + L.showWhen(s)) + '</a>').join('\n');
        if (S.browserNotify) desktopNotify({ title: S.movieName + ': check manually', message: 'Shows on sale, hall not identified', link: fresh[0].link });
        if (S.sound) startRinging(S);
        await tgAll(S, html);
      }
    }
    if (S.unknownMovieAlert) {   // safety net: a brand-new movie we cannot name went on sale (could be the one you want)
      const unk = {}; shows.filter(s => s._movieUnknown && s.movieId && (!S.statusRx || L.rx(S.statusRx).test(s.status || 'sell')) && s.available !== 0).forEach(s => { (unk[s.movieId] = unk[s.movieId] || []).push(s); });
      const ids = Object.keys(unk);
      if (st.unknownSeen == null) st.unknownSeen = ids;
      else {
        const fresh = ids.filter(i => !st.unknownSeen.includes(i));
        if (fresh.length) {
          st.unknownSeen = st.unknownSeen.concat(fresh);
          await tgAll(S, '❓ <b>Shows for a movie I cannot name just went on sale</b> (it may be ' + L.esc(S.movieName) + '):\n' + fresh.slice(0, 3).map(i => { const s = unk[i].sort((a, b) => a.startsAt - b.startsAt)[0]; return '👉 <a href="' + s.link + '">' + L.esc((s.branch || 'show') + ' · ' + L.showWhen(s)) + '</a>'; }).join('\n'));
        }
      }
    }
    if (st.down) await tgAll(S, '✅ Watcher is reading the site again.');
    st.fails = 0; st.down = false;
  } else {
    st.fails++;
    if (st.fails >= 3 && !st.down) { st.down = true; await tgAll(S, '⚠️ <b>Watcher cannot read Star Cineplex</b> (' + L.esc(JSON.stringify((report.sources[0] || {}).status)) + '). Keep Chrome open and check the internet.'); }
  }
  if (S.heartbeatMin > 0 && Date.now() - st.lastHeartbeat > S.heartbeatMin * 6e4) {
    st.lastHeartbeat = Date.now();
    await tgAll(S, '✅ Watcher alive · ' + plan.movieShows + ' ' + L.esc(S.movieName) + ' show(s) listed, ' + plan.onSale + ' on sale' + (report.catalog && report.catalog.found ? '' : ' · movie not in the site catalogue yet'));
  }
  st.lastRun = report.at; await setState(st);
  return report;
}

// ------------------------------------------------------------ automatic test: pick a running movie, run the real pipeline end to end
async function autoTest() {
  const S = await getS(), probe = { test: true }, steps = [], step = (ok, title, detail) => steps.push({ ok, title, detail: detail || '' });
  const shows = await collectShows(S, { test: true, noFilter: true }, probe);
  step(probe.mainOk, 'Site show list readable', probe.sources.map(s => 'HTTP ' + s.status + ' via ' + s.via).join(', ') + ' · ' + shows.length + ' shows');
  if (!probe.mainOk) return { steps, ok: false, needs: ['The show list could not be read. Open https://starcineplex.com once in Chrome, keep that tab, and press the test again. If it still fails, copy the "HTTP …" line above and send it to me.'] };
  step(probe.dictSize > 0, 'Branch / hall / movie names found', probe.dictSize + ' names, ' + (probe.catalog ? probe.catalog.movies : 0) + ' movies');
  const byMovie = new Map(); shows.forEach(s => { if (s.movieId) { if (!byMovie.has(s.movieId)) byMovie.set(s.movieId, []); byMovie.get(s.movieId).push(s); } });
  const now = Date.now(), lv = [{}, { relaxFormat: 1 }, { relaxFormat: 1, relaxTime: 1 }];
  let best = null;
  for (const [mid, list] of byMovie) {
    const sc = lv.map(o => L.planLaunch(list, relax(JSON.parse(JSON.stringify(S)), o), {}, now).halls.length), key = [sc[0], sc[1], sc[2], list.length];
    const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
    if (!best || cmp(key, best.key) > 0) best = { mid, sc, key, title: list[0]._title || mid };
  }
  if (!best || !best.sc[2]) {
    const branches = [...new Set(shows.map(s => s.branch).filter(Boolean))];
    const unmatched = S.halls.filter(h => h.enabled && !branches.some(b => L.rx(h.branchRx).test(b))).map(h => h.label);
    step(false, 'A running movie in your halls', 'none of your enabled halls has an on-sale, bookable show right now');
    return { steps, ok: false, needs: ['Right now no movie has a bookable show in any of your enabled halls, so a real test is not possible. Try again later today when shows are listed.', unmatched.length ? 'These halls never matched a branch name on the site — fix their "Branch keywords" on the Halls tab: ' + unmatched.join(', ') + '. Branch names the site uses: ' + branches.slice(0, 15).join(' | ') : 'Check "Status counted as on sale" and the time limits on the Halls tab.'] };
  }
  const level = best.sc[0] === best.sc[2] ? 0 : best.sc[1] === best.sc[2] ? 1 : 2;
  step(true, 'Test movie chosen automatically', best.title + ' — ' + best.sc[2] + ' of your halls have a show' + (level === 1 ? ' (format rule ignored for the test)' : level === 2 ? ' (format and show-time limits ignored for the test)' : ' (with your real rules)'));
  const run = await runCheck({ test: true, send: true, movieId: best.mid, relaxFormat: level >= 1, relaxTime: level >= 2 });
  if (run.busy) { step(false, 'Another check was running', 'try again in a few seconds'); return { steps, ok: false, needs: [] }; }
  step(run.plan.halls.length > 0, 'Halls picked with first bookable show', run.plan.halls.map(h => h.rank + '. ' + (h.branch || h.label) + ' ' + h.when).join(' | '));
  step(!!run.seatShape, 'Seat maps readable', run.seatShape ? 'yes' : 'seat map could not be read (alerts will say "check on the page")');
  const d = run.delivered || [];
  step(d.length > 0 && d.every(x => x.ok), 'Telegram messages', d.length ? d.map(x => '#' + x.rank + ' → ' + (x.ok ? x.chats.join(', ') : x.error)).join(' · ') : 'nothing sent — add a chat in the Alerts tab');
  step(S.browserNotify || S.sound, 'Browser notification + alarm', (S.browserNotify ? 'notification shown' : 'notification off') + ' · ' + (S.sound ? 'alarm ringing until you stop it' : 'sound off'));
  return { steps, ok: steps.every(s => s.ok), run, movie: best.title, links: run.plan.halls.map(h => ({ rank: h.rank, label: h.label, link: h.link })) };
}

// ------------------------------------------------------------ seat-page helper: your fixed seat plan with live availability
let showCache = { t: 0, map: new Map() };
async function seatPlanFor(showId) {
  const S = await getS();
  let sh = showCache.map.get(showId);
  if (!sh || Date.now() - showCache.t > 60000) { const rep = {}; const shows = await collectShows(S, { noFilter: true }, rep); showCache = { t: Date.now(), map: new Map(shows.map(s => [s.id, s])) }; sh = showCache.map.get(showId); }
  if (!sh) return { error: 'This show was not found in the show list.' };
  const hi = S.halls.findIndex(h => h.enabled && L.hallMatches(h, sh));
  const head = { branch: sh.branch, hall: sh.hall, when: L.showWhen(sh), format: sh.format, free: sh.available, total: sh.total };
  if (hi < 0) return Object.assign({ mine: false }, head);
  const r = await fetchSeats(S, sh);
  if (!r.ok || !r.info.seats.length) return Object.assign({ mine: true, hallLabel: S.halls[hi].label, error: 'Seat map could not be read.' }, head);
  return Object.assign({ mine: true, hallLabel: S.halls[hi].label, wanted: S.seats, plan: L.seatPlan(r.info, S.halls[hi], S) }, head);
}

// ------------------------------------------------------------ scheduling (alarm every 30 s, several polls per alarm)
let bursting = false;
async function burst() {
  if (bursting) return; bursting = true;
  try {
    const S = await getS(), gap = Math.max(5, +S.intervalSec || 10) * 1000, end = Date.now() + 26000;
    for (;;) { await ringCheck(); const st = await getState(); if (st.paused) break; await runCheck({}); if (Date.now() + gap > end) break; await sleep(gap); }
  } finally { bursting = false; }
}
const ensureAlarm = () => chrome.alarms.get('tick', a => { if (!a) chrome.alarms.create('tick', { periodInMinutes: 0.5, delayInMinutes: 0.05 }); });
chrome.runtime.onInstalled.addListener(() => { ensureAlarm(); burst(); });
chrome.runtime.onStartup.addListener(() => { ensureAlarm(); burst(); });
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'tick') burst(); });
ensureAlarm();

async function onCaptured(d) {
  const c = { url: d.url, method: d.method, status: d.status, bytes: d.bytes, ts: Date.now(), body: d.body };
  const { captured } = await store.get('captured');
  await store.set({ captured: [c].concat((captured || []).filter(x => x.url !== c.url)).slice(0, 30) });
}

// ------------------------------------------------------------ messages from the settings page / seat page
chrome.runtime.onMessage.addListener((m, sender, respond) => {
  if (m.type === 'play' || m.type === 'stop') return false;
  (async () => {
    if (m.type === 'captured') { await onCaptured(m.d); return {}; }
    if (m.type === 'seatPlan') return seatPlanFor(m.showId);
    const S = await getS();
    switch (m.type) {
      case 'checkNow': await waitIdle(); return runCheck({});
      case 'test': await waitIdle(); return runCheck({ test: true, send: !!m.send, movieUrl: m.movieUrl || '', relaxFormat: !!m.relaxFormat, relaxTime: !!m.relaxTime });
      case 'autoTest': await waitIdle(); busy = false; return autoTest();
      case 'stopAlarm': await stopRinging(); return {};
      case 'pause': { const st = await getState(); st.paused = !!m.value; await setState(st); if (!st.paused) burst(); return { paused: st.paused }; }
      case 'resetSent': { const st = await getState(); st.sent = {}; st.count = {}; st.unclearSent = []; await setState(st); return {}; }
      case 'testTelegram': { const r = await tgAll(S, '✅ <b>Telegram connected.</b> Ticket alerts will arrive here.'); if (r.ok) await store.set({ tgOk: Date.now() }); return { ok: r.ok, error: r.error, names: r.names }; }
      case 'detectChat': {
        const j = await (await fetch('https://api.telegram.org/bot' + (m.token || S.telegram.token) + '/getUpdates')).json();
        if (!j.ok) return { error: j.description };
        const seen = new Map(); (j.result || []).forEach(u => { const c = (u.message || u.channel_post || u.my_chat_member || {}).chat; if (c) seen.set(c.id, c.title || c.first_name || c.username || ''); });
        return { chats: [...seen.entries()].map(([id, name]) => ({ id, name })) };
      }
      case 'simulate': {
        const sim = L.simulate(S); let messages = [];
        if (sim.sample) {
          const built = sim.sample.built; messages = built.messages.map(x => x.html);
          if (m.send) { const delivered = await deliver(S, built, true, sim.sample.plan); return { rows: sim.rows, messages, delivered }; }
        }
        return { rows: sim.rows, messages };
      }
      case 'testLocal': desktopNotify({ title: 'Test alert', message: 'Browser notification works. The alarm rings until you stop it.', link: 'https://starcineplex.com/' }); await startRinging(Object.assign({}, S, { sound: true })); return {};
    }
    return {};
  })().then(respond).catch(e => respond({ error: String(e && e.message || e) }));
  return true;
});
