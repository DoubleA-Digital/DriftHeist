// Drift Heist - music radio station: real tracks shipped with the game (CC0, assets/audio/music, credits in assets/audio/README.md).
// Plays offline through a plain <audio> element, shuffled, one after another; the MUSIC slider and mute set its volume.
// (Earlier versions streamed YouTube / Spotify embeds; the DH.radioStream API is unchanged so audio.js didn't need to.)
(function (root) {
'use strict';
const DH = root.DH;
let el = null, panel = null, list = [], order = [], pos = 0, vol = 0.5, muted = false, playing = false;

function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement('div'); panel.id = 'spotifyPanel';
  panel.innerHTML = '<div class="sp-head"><span>♪ RADIO</span><span class="sp-btns"><button type="button" data-a="prev" aria-label="Previous">⏮</button><button type="button" data-a="next" aria-label="Next">⏭</button><button type="button" data-a="mini" aria-label="Shrink player">–</button></span></div><div class="sp-body"><div class="sp-track"><b></b><small></small></div></div><div class="sp-note">MUSIC slider (P) sets the volume · Q changes station</div>';
  document.body.appendChild(panel);
  panel.querySelectorAll('button').forEach(b => b.onclick = () => { const a = b.dataset.a; if (a === 'mini') panel.classList.toggle('mini'); else step(a === 'next' ? 1 : -1); });
  return panel;
}
const applyVol = () => { if (el) { el.volume = Math.min(1, vol * 0.7); el.muted = muted || vol <= 0.001; } };
function shuffle(n) { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function load() {
  const t = list[order[pos]]; if (!t) return;
  el.src = t.file; applyVol();
  const p = ensurePanel(); p.querySelector('.sp-track b').textContent = t.title; p.querySelector('.sp-track small').textContent = t.by;
  if (playing) el.play().catch(retryOnInput);
}
// browsers block audio until the player has clicked or pressed a key: if play() is refused, try again on the next input
function retryOnInput() { const go = () => { removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); if (playing && el.paused) el.play().catch(() => {}); }; addEventListener('pointerdown', go, true); addEventListener('keydown', go, true); }
function step(d) { if (!list.length) return; pos = (pos + d + order.length) % order.length; load(); }

DH.radioStream = {
  play(tracks) {
    if (!el) { el = new Audio(); el.preload = 'auto'; el.addEventListener('ended', () => step(1)); el.addEventListener('error', () => setTimeout(() => step(1), 500)); }
    ensurePanel().classList.add('on'); playing = true;
    if (list !== tracks) { list = tracks; order = shuffle(tracks.length); pos = 0; load(); } else el.play().catch(retryOnInput);
  },
  stop() { playing = false; if (el) el.pause(); if (panel) panel.classList.remove('on'); },
  setVolume(v) { vol = v; applyVol(); },
  setMuted(m) { muted = m; applyVol(); },
  get player() { return el; }   // for debugging / tests
};
DH.spotify = { play: () => {}, stop: () => DH.radioStream.stop() };   // old name kept so nothing else breaks
})(window);
