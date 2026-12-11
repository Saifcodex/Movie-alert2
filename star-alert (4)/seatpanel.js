// Shows YOUR fixed seat plan for this hall on the Star Cineplex seat page, with live availability.
// Display only: it highlights seats, it never clicks, selects or books anything.
(function () {
  const m = location.pathname.match(/\/shows\/([0-9a-f-]{36})\/seats/i); if (!m) return;
  const showId = m[1].toLowerCase();
  const host = document.createElement('div'); host.style.cssText = 'all:initial;position:fixed;top:78px;right:12px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
  .box{font:13px/1.4 system-ui,sans-serif;width:318px;max-height:78vh;overflow:auto;background:#17151f;color:#f1eff8;border:1px solid #3b3652;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
  .hd{display:flex;gap:8px;align-items:center;padding:10px 12px;background:#6d28d9;border-radius:14px 14px 0 0;position:sticky;top:0}
  .hd b{flex:1;font-size:13px}.hd button{all:unset;cursor:pointer;padding:0 6px;font-size:16px}
  .bd{padding:10px 12px}.sub{color:#b9b4cf;font-size:12px;margin-bottom:8px}
  .opt{border:1px solid #34304a;border-radius:10px;padding:8px 10px;margin:7px 0;background:#1f1c2b}.opt.free{border-color:#22c55e}.opt.gone{opacity:.55}
  .tt{display:flex;justify-content:space-between;gap:6px;font-weight:700}.seats{font:600 13px ui-monospace,Consolas,monospace;letter-spacing:.3px;margin-top:3px;word-spacing:4px}
  .ok{color:#4ade80}.no{color:#f87171}.wa{color:#fbbf24}.mut{color:#9a95b3;font-size:11.5px}
  label{display:flex;gap:6px;align-items:center;margin-top:8px;color:#b9b4cf;font-size:12px}</style>
  <div class="box"><div class="hd"><b>🎯 Your seats</b><button id="min" title="Minimise">–</button></div><div class="bd" id="bd">Loading your seat plan…</div></div>`;
  document.documentElement.appendChild(host);
  const bd = root.getElementById('bd'); let minimised = false, hl = true, last = null;
  root.getElementById('min').onclick = () => { minimised = !minimised; bd.style.display = minimised ? 'none' : ''; };
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const money = n => '৳' + Math.round(n).toLocaleString('en-US');

  // ---- outline seats on the page (visual only)
  let marked = [];
  function clearMarks() { marked.forEach(e => { e.style.outline = ''; e.style.outlineOffset = ''; }); marked = []; }
  function mark(labels) {
    clearMarks(); if (!hl || !labels || !labels.length) return;
    const want = new Set(labels);
    document.querySelectorAll('button,[role=button],div,span').forEach(el => {
      if (el.children.length) return; const t = (el.textContent || '').trim();
      if (!want.has(t)) return;
      const t2 = el.closest('button,[role=button]') || el; t2.style.outline = '3px solid #22c55e'; t2.style.outlineOffset = '2px'; marked.push(t2);
    });
  }

  function render(r) {
    last = r; const when = r.when ? esc(r.when) + (r.format ? ' · ' + esc(r.format) : '') : '';
    if (r.error && !r.mine && !r.plan) { bd.innerHTML = '<div class="no">' + esc(r.error) + '</div>'; return; }
    if (r.mine === false) { bd.innerHTML = `<div class="sub">${esc(r.branch)} · ${esc(r.hall)}<br>${when}</div><div class="wa">This hall is not in your list, so there is no fixed plan for it.</div>`; clearMarks(); return; }
    let h = `<div class="sub"><b style="color:#fff">${esc(r.branch)} · ${esc(r.hall)}</b><br>${when}${r.free != null ? ' · ' + r.free + (r.total ? ' of ' + r.total : '') + ' seats free' : ''}</div>`;
    if (r.error) { h += '<div class="wa">' + esc(r.error) + ' Use your printed plan.</div>'; bd.innerHTML = h; return; }
    const p = r.plan, hot = []; let firstFree = null;
    h += `<div class="mut">Seats wanted: ${p.n} together · best first</div>`;
    p.rows.forEach(o => {
      const emo = o.last ? '⚪' : o.tier === 0 ? '🟢' : o.tier <= 2 ? '🟡' : '🟠';
      const use = o.idealFree ? o.ideal : o.alt; if (use && !firstFree) firstFree = use;
      const price = o.price != null ? money(o.price) + ' each' : '';
      h += `<div class="opt ${o.idealFree ? 'free' : use ? '' : 'gone'}"><div class="tt"><span>${emo} Row ${esc(o.row)}${o.last ? ' (last resort)' : ''}</span><span class="${o.idealFree ? 'ok' : use ? 'wa' : 'no'}">${o.idealFree ? '✅ free' : use ? '↪ shifted' : '❌ taken'}</span></div>` +
        `<div class="seats">${esc((use || o.ideal).join(' '))}</div><div class="mut">${o.idealFree ? '' : use ? 'ideal block ' + esc(o.ideal.join(' ')) + ' is taken' : 'no free block of ' + p.n + ' in this row'}${price ? (o.idealFree || use ? ' · ' + price : '') : ''}</div></div>`;
    });
    p.splits.forEach(s => { if (!firstFree) firstFree = s.labels; h += `<div class="opt free"><div class="tt"><span>🔀 Backup 3+2</span><span class="ok">✅ free</span></div><div class="seats">${esc(s.desc.split('— ')[1] || s.labels.join(' '))}</div><div class="mut">same columns, adjacent rows${s.perSeat != null ? ' · ' + money(s.perSeat) + ' each' : ''}</div></div>`; });
    if (!p.rows.some(o => o.idealFree || o.alt) && !p.splits.length) h += '<div class="no" style="margin:8px 0">No block of your size is free in your comfort zone.</div>';
    h += `<label><input type="checkbox" id="hl" ${hl ? 'checked' : ''}> Outline the best free option on the map</label><div class="mut" style="margin-top:6px">Updated ${new Date().toLocaleTimeString()} · live</div>`;
    bd.innerHTML = h;
    root.getElementById('hl').onchange = e => { hl = e.target.checked; mark(hl ? firstFree : []); };
    mark(firstFree);
  }

  let busy = false;
  async function refresh() {
    if (busy || document.hidden) return; busy = true;
    try { const r = await chrome.runtime.sendMessage({ type: 'seatPlan', showId }); if (r) render(r.error && !r.mine && r.mine !== false ? { error: r.error } : r); } catch (e) { if (!last) bd.textContent = 'Could not reach the extension. Reload this page.'; }
    busy = false;
  }
  refresh(); setInterval(refresh, 4000);
})();
