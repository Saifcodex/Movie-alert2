window.addEventListener('message', e => {
  if (e.source !== window || !e.data || !e.data.__starSniff) return;
  const { __starSniff, ...d } = e.data;
  try { chrome.runtime.sendMessage({ type: 'captured', d }).catch(() => {}); } catch (x) {}
});
