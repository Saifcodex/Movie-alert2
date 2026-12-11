let timer = null, stopAt = 0, ctx = null;
function burst() {
  ctx = ctx || new AudioContext(); if (ctx.state === 'suspended') ctx.resume();
  let t = ctx.currentTime;
  for (let i = 0; i < 10; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = i % 2 ? 660 : 990; g.gain.value = 0.3; o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.22); t += 0.3; }
}
function stop() { clearInterval(timer); timer = null; }
chrome.runtime.onMessage.addListener(m => {
  if (m.type === 'stop') { stop(); return; }
  if (m.type !== 'play') return;
  stop(); burst();
  if (m.loop) { stopAt = Date.now() + (m.maxMs || 600000); timer = setInterval(() => { if (Date.now() > stopAt) stop(); else burst(); }, 4000); }
});
