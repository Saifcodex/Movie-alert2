// Records the site's own JSON responses (read-only) so the options page can learn which endpoints hold shows/seats.
(function () {
  const post = d => window.postMessage(Object.assign({ __starSniff: 1 }, d), '*');
  const keep = (url, method, status, t) => { if (/^\s*[\[{]/.test(t) && t.length > 150) post({ url: new URL(url, location.href).href, method, status, bytes: t.length, body: t.slice(0, 500000) }); };
  const of = window.fetch;
  window.fetch = async function (...a) {
    const r = await of.apply(this, a);
    try { const url = typeof a[0] === 'string' ? a[0] : (a[0] && a[0].url) || String(a[0]); const method = (a[1] && a[1].method) || (a[0] && a[0].method) || 'GET'; r.clone().text().then(t => keep(url, method, r.status, t)).catch(() => {}); } catch (e) {}
    return r;
  };
  const xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__s = { m, u }; return xo.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener('load', () => { try { if (this.responseType === '' || this.responseType === 'text') keep(this.__s.u, this.__s.m, this.status, this.responseText); } catch (e) {} });
    return xs.apply(this, arguments);
  };
})();
