const $ = (s, r) => (r || document).querySelector(s), send = m => chrome.runtime.sendMessage(m), L = StarLib, esc = L.esc;
const el = (t, a, ...c) => { const e = document.createElement(t); Object.entries(a || {}).forEach(([k, v]) => { if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v); }); c.forEach(x => e.append(x)); return e; };
let S, saveT, D = {};
const ago = t => { const s = Math.round((Date.now() - t) / 1000); return s < 90 ? s + 's ago' : s < 5400 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago'; };
function save() { clearTimeout(saveT); $('#saved').textContent = 'Saving…'; saveT = setTimeout(async () => { await chrome.storage.local.set({ settings: S }); $('#saved').textContent = 'Saved ✓'; }, 250); }
function field(parent, label, obj, key, o) {
  o = o || {}; let i;
  if (o.type === 'checkbox') {
    i = el('input', { type: 'checkbox' }); i.checked = !!obj[key]; i.onchange = () => { obj[key] = i.checked; save(); };
    parent.append(el('label', { class: 'f chk' }, i, el('div', {}, el('span', {}, label), ...(o.hint ? [el('small', {}, o.hint)] : [])))); return i;
  }
  if (o.type === 'select') { i = el('select', {}, ...o.options.map(x => el('option', { value: x }, x === '' ? '(use global)' : x))); i.value = obj[key] == null ? '' : obj[key]; i.onchange = () => { obj[key] = i.value; save(); }; }
  else if (o.type === 'textarea') { i = el('textarea', { rows: o.rows || 3 }); i.value = Array.isArray(obj[key]) ? obj[key].join('\n') : (obj[key] || ''); i.oninput = () => { obj[key] = i.value.split('\n').map(s => s.trim()).filter(Boolean); save(); }; }
  else { i = el('input', { type: o.type || 'text' }); i.value = obj[key] == null ? '' : obj[key]; i.oninput = () => { obj[key] = o.type === 'number' ? (i.value === '' ? '' : +i.value) : i.value; save(); }; }
  parent.append(el('label', { class: 'f' }, el('span', {}, label), i, ...(o.hint ? [el('small', {}, o.hint)] : []))); return i;
}
const card = (title, sub) => el('div', { class: 'card' }, el('h2', {}, title), ...(sub ? [el('p', { class: 'sub' }, sub)] : []));
const grid = () => el('div', { class: 'grid' });
const btn = (t, fn, cls) => el('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);

// ---------------------------------------------------------------- tabs
const TABS = [['dash', '📡 Dashboard'], ['halls', '🏛 Halls'], ['rules', '🎯 Rules'], ['alerts', '🔔 Alerts'], ['test', '🧪 Test'], ['history', '🕘 History'], ['adv', '⚙ Advanced']];
function showTab(id) { TABS.forEach(([k]) => { $('#t-' + k).classList.toggle('on', k === id); $('[data-t=' + k + ']').classList.toggle('on', k === id); }); location.hash = id; if (id === 'dash') renderDash(); if (id === 'history') renderHistory(); if (id === 'adv') renderCaptured(); }

// ---------------------------------------------------------------- dashboard
function renderDash() {
  const t = $('#t-dash'), st = D.state || {}, lp = D.lastPlan, now = Date.now(), gap = Math.max(5, +S.intervalSec || 10);
  const alive = st.lastRun && now - st.lastRun < Math.max(90000, gap * 4000);
  const items = [];
  items.push(S.telegram.token && (S.telegram.chats || []).some(c => c.id) ? (D.tgOk ? ['ok', 'Telegram connected', 'Test message delivered ' + ago(D.tgOk)] : ['wa', 'Telegram is set up but not tested', 'Alerts tab → “Send test message”']) : ['er', 'Telegram is not set up', 'Alerts tab → add the bot token and press “Detect chats”']);
  items.push(!lp ? ['wa', 'Waiting for the first check', 'Takes a few seconds once the extension is running'] : lp.catalog && lp.catalog.found ? ['ok', S.movieName + ' is in the site catalogue', lp.movieShows + ' show(s) listed, ' + lp.onSale + ' on sale'] : ['wa', S.movieName + ' is not in the site catalogue yet', 'Normal before the announcement. Keep this running.']);
  const en = S.halls.filter(h => h.enabled).length;
  items.push(en ? ['ok', en + ' hall(s) enabled', 'Ranked in the order shown on the Halls tab'] : ['er', 'No hall enabled', 'Halls tab → switch at least one on']);
  items.push(st.paused ? ['er', 'Watcher is paused', 'Press Resume'] : alive ? ['ok', 'Watching every ' + gap + ' s', 'Last check ' + ago(st.lastRun)] : ['er', 'No recent check', 'Chrome must be open. Try reloading the extension on chrome://extensions']);
  items.push(st.down || (lp && lp.mainOk === false) ? ['er', 'Cannot read the Star Cineplex data', 'Check internet; keep one starcineplex.com tab (the extension opens a pinned one)'] : ['ok', 'Site data readable', '']);
  const ic = { ok: '✅', wa: '⚠️', er: '❌' };
  const rows = lp && lp.halls.length ? lp.halls.map(h => `<tr><td><b>${h.rank}</b></td><td><b>${esc(h.branch || h.label)}</b><br><span class="muted">${esc(h.hall)}</span></td><td>${esc(h.when)}${h.format ? ' · ' + esc(h.format) : ''}${h.alt ? '<br><span class="badge b-wa">other format</span>' : ''}</td><td>${h.free == null ? '' : h.free + ' free'}${h.line ? '<br><span class="muted">' + esc(h.line) + '</span>' : ''}</td><td><a href="${esc(h.link)}" target="_blank">Open seats</a>${h.others.map(o => ' · <a href="' + esc(o.link) + '" target="_blank">' + esc(o.when.split(', ').pop()) + '</a>').join('')}</td></tr>`).join('') : '';
  const ringing = D.ringing && D.ringing.until > now;
  t.innerHTML = (ringing ? '<div class="card" style="border-color:var(--er);background:var(--erb)"><p class="big">🔔 Alarm is ringing</p><div class="row"><button class="btn d" id="stopa">🔕 Stop alarm</button></div></div>' : '') + `<div class="card"><p class="big">${st.paused ? '⏸ Paused' : alive ? '🟢 Watching for ' + esc(S.movieName) : '🔴 Not running'}</p><p class="sub">${st.lastRun ? 'Last check ' + ago(st.lastRun) : 'No check yet'}${st.lastRun && lp ? ' · ' + lp.movieShows + ' show(s) of this movie listed' : ''}</p><div class="row" id="dbtn"></div></div>
  <div class="card"><h2>Readiness</h2>${items.map(i => `<div class="check"><span>${ic[i[0]]}</span><div><b>${esc(i[1])}</b><small>${esc(i[2])}</small></div></div>`).join('')}</div>
  <div class="card"><h2>Launch board — first show of each hall</h2><p class="sub">The moment tickets open, this list is sent to Telegram (same order, same links).</p>${rows ? `<table><tr><th>#</th><th>Hall</th><th>First show</th><th>Seats</th><th>Link</th></tr>${rows}</table>` : `<p class="muted">⏳ No ${esc(S.movieName)} show is on sale yet.</p>`}${lp && lp.waiting.length ? `<p class="muted">Not listed yet: ${esc(lp.waiting.join(', '))}</p>` : ''}${lp && lp.unclear.length ? `<p><span class="badge b-wa">Hall not identified</span> ${lp.unclear.map(u => `<a href="${esc(u.link)}" target="_blank">${esc((u.branch || 'show') + ' ' + u.when)}</a>`).join(' · ')}</p>` : ''}</div>`;
  if (ringing) $('#stopa').onclick = async () => { await send({ type: 'stopAlarm' }); await load(); renderDash(); };
  const b = $('#dbtn');
  b.append(btn(st.paused ? '▶ Resume' : '⏸ Pause', async () => { await send({ type: 'pause', value: !st.paused }); await load(); renderDash(); }, st.paused ? '' : 's'), btn('Check now', async e => { e.target.disabled = true; e.target.textContent = 'Checking…'; await send({ type: 'checkNow' }); await load(); renderDash(); }, 's'));
}

// ---------------------------------------------------------------- halls
function renderHalls() {
  const t = $('#t-halls'); t.innerHTML = '';
  const c = card('Your halls, best first', 'The order here is the ranking used in the Telegram alert. For each hall the alert shows the first show of the movie (earliest time that fits the hall’s rules) and its seat link. Click a hall to edit it.');
  S.halls.forEach((h, i) => {
    const sum = el('summary', {});
    const sw = el('input', { type: 'checkbox' }); sw.checked = h.enabled; sw.onclick = e => e.stopPropagation(); sw.onchange = () => { h.enabled = sw.checked; save(); };
    sum.append(el('span', { class: 'rank' }, String(i + 1)), sw, el('b', {}, h.label), el('span', { class: 'meta' }, 'rows ' + (h.rows || '—') + ' · seats ' + h.seatMin + '–' + h.seatMax + (h.timeTo ? ' · shows start by ' + h.timeTo : ' · any show time') + ' · ' + (h.format || S.format)));
    [['↑', -1], ['↓', 1]].forEach(([tx, d]) => sum.append(el('button', { class: 'btn s', onclick: e => { e.preventDefault(); const j = i + d; if (j < 0 || j >= S.halls.length) return; [S.halls[i], S.halls[j]] = [S.halls[j], S.halls[i]]; save(); renderHalls(); } }, tx)));
    const body = el('div', { class: 'body' }), g = grid();
    field(g, 'Name', h, 'label'); field(g, 'Branch keywords', h, 'branchRx', { hint: 'matched against the branch name, e.g. centrepoint|uttara' });
    field(g, 'Hall number', h, 'hallNo', { hint: 'blank = any hall of the branch' }); field(g, 'Format for this hall', h, 'format', { type: 'select', options: ['', '3D', '2D', 'Any'] });
    field(g, 'Rows, best first', h, 'rows', { hint: 'e.g. K L J M H N' }); field(g, 'Last-resort row', h, 'lastResort', { hint: 'only if nothing above is free, e.g. S' });
    field(g, 'Seat number from', h, 'seatMin', { type: 'number', hint: 'centre block only' }); field(g, 'Seat number to', h, 'seatMax', { type: 'number' });
    field(g, 'Per-row seat range', h, 'rowRanges', { hint: 'when a row differs, e.g. K:8-13, S:13-17' }); field(g, 'Row number offsets', h, 'rowOffsets', { hint: 'K:-2 = row K is numbered 2 lower than neighbours' });
    field(g, 'Recliner rows', h, 'reclinerRows'); field(g, 'Seat numbers run', h, 'numberDir', { type: 'select', options: ['increasing', 'decreasing'], hint: 'left→right; decides which block counts as centre and the order seats are listed' }); field(g, 'Latest show start', h, 'timeTo', { hint: 'HH:MM, blank = any time' });
    field(g, 'Earliest show start', h, 'timeFrom', { hint: 'HH:MM, blank = any time' }); field(g, 'Max price here (৳)', h, 'maxPrice', { type: 'number', hint: 'blank = global cap' });
    field(g, 'Notes', h, 'notes');
    body.append(g, el('div', { class: 'row' }, btn('Remove this hall', () => { if (confirm('Remove ' + h.label + '?')) { S.halls.splice(i, 1); save(); renderHalls(); } }, 'd')));
    const d = el('details', { class: 'hall' }); d.append(sum, body); c.append(d);
  });
  c.append(el('div', { class: 'row' }, btn('+ Add hall', () => { S.halls.push(Object.assign({}, L.defaultHalls()[0], { label: 'New hall', branchRx: '', hallNo: '', rows: '', lastResort: '', rowRanges: '', rowOffsets: '', reclinerRows: '', timeTo: '', format: '', notes: '' })); save(); renderHalls(); }, 's'), btn('Reset halls to my seat-plan defaults', () => { if (confirm('Replace all halls with the defaults from your seat plan?')) { S.halls = L.defaultHalls(); save(); renderHalls(); } }, 's')));
  t.append(c);
}

// ---------------------------------------------------------------- rules
function renderRules() {
  const t = $('#t-rules'); t.innerHTML = '';
  let c = card('Movie', 'Which movie to watch for.'), g = grid();
  field(g, 'Movie name (shown in alerts)', S, 'movieName'); field(g, 'Title keyword', S, 'movieMatch', { hint: 'matched against the movie title on the site, e.g. doomsday' }); field(g, 'Movie page (for your reference)', S, 'movieUrl');
  c.append(g); t.append(c);
  c = card('Seats & budget', 'Used for the seat line under each hall in the alert.'); g = grid();
  field(g, 'Seats wanted together', S, 'seats', { type: 'number' }); field(g, 'Minimum acceptable', S, 'minSeats', { type: 'number', hint: 'e.g. want 5, accept 4' });
  field(g, 'Max price per seat (৳)', S, 'maxPrice', { type: 'number', hint: 'first-day prices may be ৳200–300 higher than usual' });
  field(g, 'Skip semi-recliner seats', S, 'skipReclinerSeats', { type: 'checkbox' });
  field(g, 'Skip VIP / Royal / Recliner halls', S, 'skipPremiumHalls', { type: 'checkbox' }); field(g, 'Hall-name words to skip', S, 'premiumHallRx', { hint: 'regex' });
  c.append(g); t.append(c);
  c = card('Format & show times', 'The alert picks the first show that fits these rules in each hall.'); g = grid();
  field(g, 'Format', S, 'format', { type: 'select', options: ['3D', '2D', 'Any'] }); field(g, 'If no such show, still send the first show of another format', S, 'fallbackAnyFormat', { type: 'checkbox', hint: 'marked with a warning' });
  field(g, 'Accept shows whose format is unreadable', S, 'acceptUnknownFormat', { type: 'checkbox' }); field(g, 'Extra show times to list per hall', S, 'extraShows', { type: 'number', hint: 'links to the next shows, in case the first fills up' });
  field(g, 'Earliest start (all halls)', S, 'timeFrom', { hint: 'HH:MM' }); field(g, 'Latest start (all halls)', S, 'timeTo', { hint: 'HH:MM; each hall can override' });
  field(g, 'Only dates from', S, 'dateFrom', { hint: 'YYYY-MM-DD, blank = any' }); field(g, 'Only dates to', S, 'dateTo');
  c.append(g); t.append(c);
  c = card('Comfort zone & backup rules', 'How seats are chosen inside a hall.'); g = grid();
  field(g, 'Comfort zone only', S, 'comfortOnly', { type: 'checkbox', hint: 'only your row list and centre seat range' }); field(g, 'Never use rows', S, 'avoidRows', { hint: 'e.g. A B C D' });
  field(g, '3 + 2 backup when 5 together is impossible', S, 'split', { type: 'checkbox', hint: 'same columns, adjacent rows' }); field(g, 'Allow 2 + 2 for 4 seats', S, 'splitSmall', { type: 'checkbox' });
  field(g, 'Small group sits', S, 'splitDirection', { type: 'select', options: ['behind', 'either'] });
  c.append(g); t.append(c);
}

// ---------------------------------------------------------------- alerts
function renderAlerts() {
  const t = $('#t-alerts'); t.innerHTML = '';
  let c = card('1 · Telegram bot', 'Alerts reach your phone even when the browser window is minimised. Keep Chrome running.');
  c.append(el('ol', { class: 'steps', html: '<li>In Telegram open <b>@BotFather</b> → send <code>/newbot</code> → copy the <b>token</b> it gives you and paste it below.</li><li>Open <b>your new bot</b> and press <b>Start</b> (friends do the same, or add the bot to a Telegram group and write a message there).</li><li>Press <b>Detect chats</b> below. Everyone who wrote to the bot appears in the list.</li><li>Press <b>Send test message</b>. It must arrive on every phone.</li>' }));
  const g = grid(); field(g, 'Bot token', S.telegram, 'token', { type: 'password', hint: 'treat it like a password' }); c.append(g); t.append(c);

  c = card('2 · Who gets which hall', 'Every hall is sent as its own message. Tick the halls each person should receive — for example send halls 1–3 to person A and 4–6 to person B, or give everyone all halls.');
  const wrap = el('div', { style: 'overflow-x:auto' }), tb = el('table'); wrap.append(tb);
  tb.append(el('tr', { html: '<th>Name</th><th>Chat id</th>' + S.halls.map((h, i) => '<th title="' + esc(h.label) + '">' + (i + 1) + '</th>').join('') + '<th></th>' }));
  (S.telegram.chats = S.telegram.chats || []).forEach((ch, ci) => {
    const tr = el('tr'), nm = el('input', { type: 'text', value: ch.name || '' }), id = el('input', { type: 'text', value: ch.id || '' });
    nm.oninput = () => { ch.name = nm.value; save(); }; id.oninput = () => { ch.id = id.value.trim(); save(); };
    tr.append(el('td', {}, nm), el('td', {}, id));
    S.halls.forEach(h => {
      const cb = el('input', { type: 'checkbox' }); cb.checked = !Array.isArray(ch.only) || !ch.only.length || ch.only.includes(h.label);
      cb.onchange = () => { const on = S.halls.filter((q, qi) => (qi === S.halls.indexOf(h) ? cb.checked : (!Array.isArray(ch.only) || !ch.only.length || ch.only.includes(q.label)))).map(q => q.label); ch.only = on.length === S.halls.length ? null : (on.length ? on : ['__none__']); save(); };
      tr.append(el('td', { style: 'text-align:center' }, cb));
    });
    tr.append(el('td', {}, btn('✕', () => { S.telegram.chats.splice(ci, 1); save(); renderAlerts(); }, 's')));
    tb.append(tr);
  });
  const out = el('pre', { style: 'display:none' });
  c.append(wrap, el('p', { class: 'muted', html: 'Column numbers = hall rank on the Halls tab (' + S.halls.map((h, i) => (i + 1) + ' ' + esc(h.label)).join(' · ') + ').' }),
    el('div', { class: 'row' },
      btn('Detect chats', async () => { await chrome.storage.local.set({ settings: S }); const r = await send({ type: 'detectChat', token: S.telegram.token }); out.style.display = ''; if (r.error) { out.textContent = r.error; return; } if (!r.chats.length) { out.textContent = 'No chat yet. Open your bot, press Start and send “hi”, then try again.'; return; } const have = new Set(S.telegram.chats.map(x => String(x.id))); let added = 0; r.chats.forEach(x => { if (!have.has(String(x.id))) { S.telegram.chats.push({ id: String(x.id), name: x.name || 'Chat', only: null }); added++; } }); save(); renderAlerts(); }, 's'),
      btn('+ Add person manually', () => { S.telegram.chats.push({ id: '', name: 'Friend', only: null }); save(); renderAlerts(); }, 's'),
      btn('Send test message', async () => { await chrome.storage.local.set({ settings: S }); const r = await send({ type: 'testTelegram' }); out.style.display = ''; out.textContent = r.ok ? 'Sent to: ' + r.names.join(', ') + ' ✔ — check the phones' : 'Problem: ' + (r.error || 'unknown') + (r.names && r.names.length ? '\nReceived: ' + r.names.join(', ') : ''); await load(); }, '')), out);
  t.append(c);

  c = card('3 · On this computer', 'A notification pops up and an alarm rings — it keeps ringing until you stop it.'); const g2 = grid();
  field(g2, 'Browser notification', S, 'browserNotify', { type: 'checkbox' }); field(g2, 'Alarm sound', S, 'sound', { type: 'checkbox', hint: 'untick to mute completely' });
  field(g2, 'Keep ringing until I stop it', S, 'soundLoop', { type: 'checkbox', hint: 'off = one short alarm' }); field(g2, 'Stop automatically after (minutes)', S, 'soundMaxMin', { type: 'number', hint: 'safety limit' });
  field(g2, 'Open the #1 hall’s seat page automatically', S, 'openTab', { type: 'checkbox' });
  c.append(g2, el('p', { class: 'muted', html: 'To stop the alarm: press <b>Stop alarm</b> on the notification, click the notification or the extension icon, or use the button on the Dashboard.' }),
    el('div', { class: 'row' }, btn('Test notification + alarm', () => send({ type: 'testLocal' }), 's'), btn('🔕 Stop alarm', () => send({ type: 'stopAlarm' }), 'd'))); t.append(c);

  c = card('4 · Speed & health', 'Each check is one lightweight request for the show list.'); const g3 = grid();
  field(g3, 'Check every (seconds)', S, 'intervalSec', { type: 'number', hint: 'minimum 5. Alerts reach you within about this time.' }); field(g3, '“Still alive” message every (minutes)', S, 'heartbeatMin', { type: 'number', hint: '0 = off' });
  field(g3, 'Check that seats really exist before alerting', S, 'verifySeats', { type: 'checkbox', hint: 'adds about a second, skips shows that cannot seat your group' });
  field(g3, 'Max alerts per hall if its first show keeps changing', S, 'realertLimit', { type: 'number' }); field(g3, 'Ignore shows starting within (minutes)', S, 'startMarginMin', { type: 'number', hint: 'also respects the site’s online-sales cut-off' });
  c.append(g3); t.append(c);
}

// ---------------------------------------------------------------- test
const bubbles = list => (list || []).map(h => '<div class="bubble" style="margin:6px 0">' + h + '</div>').join('');
const deliveredHtml = d => d && d.length ? '<table><tr><th>Hall</th><th>Sent to</th></tr>' + d.map(x => `<tr><td>#${x.rank} ${esc(x.label)}</td><td class="${x.ok ? 'pass' : 'fail'}">${x.ok ? esc(x.chats.join(', ')) : esc(x.error)}</td></tr>`).join('') + '</table>' : '';
function renderTest() {
  const t = $('#t-test'); t.innerHTML = '';
  let c = card('1 · Automatic full test (recommended)', 'Looks at the live site by itself, picks a movie that is on sale today in as many of your halls as possible, and runs the real thing: per-hall Telegram messages (routed by your “who gets which hall” table), browser notification and ringing alarm. Nothing is booked.');
  const ao = el('div'); c.append(el('div', { class: 'row' }, btn('▶ Run automatic test', runAuto, ''), btn('🔕 Stop alarm', () => send({ type: 'stopAlarm' }), 'd')), ao); t.append(c);
  async function runAuto(e) {
    e.target.disabled = true; ao.innerHTML = '<p class="muted">Working… this takes a few seconds and will ring the alarm.</p>';
    const r = await send({ type: 'autoTest' }); e.target.disabled = false;
    if (r.error) { ao.textContent = r.error; return; }
    ao.innerHTML = r.steps.map(s => `<div class="check"><span>${s.ok ? '✅' : '❌'}</span><div><b>${esc(s.title)}</b><small>${esc(s.detail)}</small></div></div>`).join('') +
      (r.needs && r.needs.length ? '<div class="check"><span>🛠</span><div><b>What I need from you</b>' + r.needs.map(n => '<small>' + esc(n) + '</small>').join('') + '</div></div>' : '') +
      (r.ok ? '<p class="pass">All checks passed. Open a seat page below to check the seat overlay, then the watcher is ready for ' + esc(S.movieName) + '.</p>' : '') +
      (r.links ? '<div class="row">' + r.links.map(l => `<a class="btn s" style="text-decoration:none;display:inline-block" href="${esc(l.link)}" target="_blank">Open #${l.rank} ${esc(l.label)}</a>`).join('') + '</div><p class="muted">On a seat page a purple “🎯 Your seats” panel should appear at the top right with your fixed seats.</p>' : '') +
      (r.run && r.run.messages ? '<details><summary>Messages that were sent</summary>' + bubbles(r.run.messages) + '</details>' : '');
  }
  c = card('2 · Simulation', 'Runs your own settings against made-up data: seat rules, ranking, first-show choice, fallback to the next show/day, who-gets-what and the message layout. Every row should say PASS.');
  const so = el('div'); c.append(el('div', { class: 'row' }, btn('Run simulation', () => sim(false), ''), btn('Run + send test alerts', () => sim(true), 's')), so); t.append(c);
  async function sim(sendIt) {
    so.innerHTML = '<p class="muted">Running…</p>'; const r = await send({ type: 'simulate', send: sendIt });
    if (r.error) { so.textContent = r.error; return; }
    so.innerHTML = '<table><tr><th>Check</th><th></th><th>Detail</th></tr>' + r.rows.map(x => `<tr><td>${esc(x.name)}</td><td class="${x.pass ? 'pass' : 'fail'}">${x.pass ? 'PASS' : 'FAIL'}</td><td>${esc(x.detail)}</td></tr>`).join('') + `</table><p><b>${r.rows.filter(x => x.pass).length}/${r.rows.length}</b> passed</p>` + (sendIt ? '<b>Sent</b>' + deliveredHtml(r.delivered) : '') + '<b>What the alerts look like</b>' + bubbles(r.messages);
  }
  c = card('3 · Manual preview with a movie you choose', 'Same as the automatic test but you pick the movie. Nothing is sent unless you press the second button.');
  const g = grid(), url = el('input', { type: 'text', placeholder: 'https://starcineplex.com/movies/…' }), rf = el('input', { type: 'checkbox' }), rt = el('input', { type: 'checkbox' }); rf.checked = rt.checked = true;
  g.append(el('label', { class: 'f' }, el('span', {}, 'Movie page URL of a running movie'), url), el('label', { class: 'f chk' }, rf, el('div', {}, el('span', {}, 'Ignore format (allow 2D)'))), el('label', { class: 'f chk' }, rt, el('div', {}, el('span', {}, 'Ignore show-time limits'))));
  const lo = el('div'); c.append(g, el('div', { class: 'row' }, btn('Preview', () => live(false), ''), btn('Preview + send to phones', () => live(true), 's')), lo); t.append(c);
  async function live(sendIt) {
    lo.innerHTML = '<p class="muted">Fetching live data…</p>'; const r = await send({ type: 'test', send: sendIt, movieUrl: url.value.trim(), relaxFormat: rf.checked, relaxTime: rt.checked });
    if (r.error || r.busy) { lo.textContent = r.error || 'A check is running, try again.'; return; }
    const p = r.plan;
    lo.innerHTML = `<p>${r.sources.map(s => esc(s.url) + ' → HTTP ' + s.status + ' via ' + s.via).join('<br>')}<br>Shows read: <b>${r.shows}</b> · name lookup: <b>${r.dictSize || 0}</b> · movie filter: <b>${esc(r.movieFilter)}</b> · seat map: <b>${r.seatShape ? 'readable' : 'not read'}</b></p><p>${p.movieShows} show(s) of this movie · ${p.onSale} on sale · ${p.halls.length} of your halls have a bookable show</p>` +
      (r.delivered ? '<b>Sent</b>' + deliveredHtml(r.delivered) : '') + (p.halls.length ? '<b>Preview</b>' + bubbles(r.messages) : '<p class="fail">No hall of yours has a bookable show for this movie. Try another running movie, or tick both boxes above.</p>') +
      (p.waiting.length ? `<p class="muted">Not listed: ${esc(p.waiting.join(', '))}</p>` : '') +
      `<details><summary>Technical details (send this if something looks wrong)</summary><pre>${esc(r.sources.map(s => s.url + '\n' + s.shape).join('\n\n') + (r.seatShape ? '\n\nSEAT MAP:\n' + r.seatShape : ''))}</pre></details>`;
  }
}

// ---------------------------------------------------------------- history / advanced
function renderHistory() {
  const t = $('#t-history'), h = D.history || []; t.innerHTML = '';
  const c = card('Alerts sent', 'Newest first.');
  c.append(h.length ? el('div', { html: '<table><tr><th>When</th><th>Alert</th><th>Links</th><th>Telegram</th></tr>' + h.map(e => `<tr><td>${new Date(e.t).toLocaleString()}</td><td style="white-space:pre-line">${esc(e.summary || e.desc || '')}</td><td>${(e.links || []).map(l => `<a href="${esc(l.link)}" target="_blank">${l.rank}</a>`).join(' · ')}</td><td>${esc(e.telegram || '')}</td></tr>`).join('') + '</table>' }) : el('p', { class: 'muted' }, 'No alert yet.'));
  c.append(el('div', { class: 'row' }, btn('Clear history', async () => { await chrome.storage.local.set({ history: [] }); await load(); renderHistory(); }, 'd'))); t.append(c);
}
function renderCaptured() { const b = $('#capbox'); if (!b) return; const cp = D.captured || []; b.innerHTML = cp.length ? '<table><tr><th>URL</th><th>Status</th></tr>' + cp.map(x => `<tr><td style="word-break:break-all">${esc(x.url)}</td><td>${x.status}</td></tr>`).join('') + '</table>' : '<p class="muted">Nothing recorded yet. Browse starcineplex.com with the extension on.</p>'; }
function renderAdv() {
  const t = $('#t-adv'); t.innerHTML = '';
  let c = card('Data sources', 'Already set for Star Cineplex. Change only if the site changes.'), g = grid();
  field(g, 'Show list URL(s), one per line', S, 'showSources', { type: 'textarea' }); field(g, 'Seat availability URL', S, 'seatsSource', { hint: '{showId} is replaced' });
  field(g, 'Fetch mode', S, 'fetchMode', { type: 'select', options: ['auto', 'worker', 'tab'], hint: 'auto = direct, then via a pinned starcineplex.com tab' }); field(g, '“On sale” status words', S, 'statusRx', { hint: 'regex; the site uses “Selling”' });
  field(g, 'Warn about a new unnamed movie going on sale', S, 'unknownMovieAlert', { type: 'checkbox', hint: 'safety net if the title is not in the catalogue yet' });
  c.append(g); t.append(c);
  c = card('Backup & restore', 'Reinstalling the extension wipes settings. Copy this text somewhere safe (it contains your bot token).'); const ta = el('textarea', { rows: 5 });
  c.append(ta, el('div', { class: 'row' }, btn('Export settings', () => { ta.value = JSON.stringify(S); ta.select(); }, 's'), btn('Import settings', async () => { try { S = L.mergeSettings(JSON.parse(ta.value)); await chrome.storage.local.set({ settings: S }); renderAll(); alert('Imported'); } catch (e) { alert('That is not valid settings text'); } }, 's'),
    btn('Forget sent alerts', async () => { await send({ type: 'resetSent' }); alert('Done. If shows are already on sale, the next check will alert again.'); }, 's'), btn('Reset everything', async () => { if (confirm('Reset ALL settings (including Telegram)?')) { S = L.defaultSettings(); await chrome.storage.local.set({ settings: S }); renderAll(); } }, 'd'))); t.append(c);
  c = card('Recorded site requests (optional)', 'Helps diagnose problems. Visit starcineplex.com pages to fill this.'); c.append(el('div', { id: 'capbox' })); t.append(c); renderCaptured();
}
function renderAll() { renderHalls(); renderRules(); renderAlerts(); renderTest(); renderAdv(); renderDash(); renderHistory(); }
async function load() { D = await chrome.storage.local.get(['state', 'lastPlan', 'history', 'captured', 'tgOk', 'ringing']); }
(async () => {
  const nav = $('#nav'); TABS.forEach(([k, l]) => nav.append(el('button', { 'data-t': k, onclick: () => showTab(k) }, l)));
  const r = await chrome.storage.local.get('settings'); S = L.mergeSettings(r.settings); await load(); renderAll();
  showTab(TABS.some(([k]) => '#' + k === location.hash) ? location.hash.slice(1) : 'dash');
  chrome.storage.onChanged.addListener(async ch => { if (ch.state || ch.lastPlan || ch.history || ch.tgOk || ch.captured || ch.ringing) { await load(); const on = (TABS.find(([k]) => $('#t-' + k).classList.contains('on')) || [])[0]; if (on === 'dash') renderDash(); if (on === 'history') renderHistory(); if (on === 'adv') renderCaptured(); } });
  setInterval(() => { if ($('#t-dash').classList.contains('on')) renderDash(); }, 5000);
})();
