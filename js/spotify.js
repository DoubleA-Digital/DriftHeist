// Drift Heist - streaming radio station: an artist's audio tracks (YouTube 'Topic' uploads: cover art only) via the YouTube IFrame Player API.
// (Spotify's embed can't have its volume set from the page; YouTube's can, so the MUSIC slider and mute work.)
// The player has to stay visible (YouTube's terms); it's kept to a small cover-art thumbnail.
(function (root) {
'use strict';
const DH = root.DH;
let api = null, apiWait = null, player = null, ready = false, panel = null, want = null, vol = 0.5, muted = false;

function loadApi() {
  if (api) return Promise.resolve(api);
  if (apiWait) return apiWait;
  apiWait = new Promise(res => {
    const prev = root.onYouTubeIframeAPIReady;
    root.onYouTubeIframeAPIReady = () => { if (prev) prev(); api = root.YT; res(api); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; document.head.appendChild(s);
  });
  return apiWait;
}
function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement('div'); panel.id = 'spotifyPanel';
  panel.innerHTML = '<div class="sp-head"><span>♪ RADIO</span><span class="sp-btns"><button type="button" data-a="prev" aria-label="Previous">⏮</button><button type="button" data-a="next" aria-label="Next">⏭</button><button type="button" data-a="mini" aria-label="Shrink player">–</button></span></div><div class="sp-body"><div id="ytRadio"></div></div><div class="sp-note">MUSIC slider (P) sets the volume · Q changes station</div>';
  document.body.appendChild(panel);
  panel.querySelectorAll('button').forEach(b => b.onclick = () => { const a = b.dataset.a; if (a === 'mini') panel.classList.toggle('mini'); else if (player && ready) a === 'next' ? player.nextVideo() : player.previousVideo(); });
  return panel;
}
const applyVol = () => { if (!player || !ready) return; player.setVolume(Math.round(vol * 100)); if (muted || vol <= 0.001) player.mute(); else player.unMute(); };

DH.radioStream = {
  play(ids) {
    want = ids; ensurePanel().classList.add('on');
    loadApi().then(YT => {
      if (player) { if (ready) { player.loadPlaylist(ids, 0); player.setShuffle(true); applyVol(); } return; }
      player = new YT.Player('ytRadio', {
        width: 200, height: 113, playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: 1 },
        events: {
          onReady: () => { ready = true; player.cuePlaylist(want, 0); player.setShuffle(true); player.setLoop(true); applyVol(); player.playVideo(); },
          onError: () => { try { player.nextVideo(); } catch (e) {} }   // owner disabled embedding on one video: skip it
        }
      });
    });
  },
  stop() { if (player && ready) try { player.pauseVideo(); } catch (e) {} if (panel) panel.classList.remove('on'); },
  setVolume(v) { vol = v; applyVol(); },
  setMuted(m) { muted = m; applyVol(); },
  get player() { return ready ? player : null; }   // for debugging / tests
};
DH.spotify = { play: () => {}, stop: () => DH.radioStream.stop() };   // old name kept so nothing else breaks
})(window);
