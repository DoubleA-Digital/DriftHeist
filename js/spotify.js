// Drift Heist - Spotify radio station: streams an artist through Spotify's official embed player (iFrame API).
// Logged into Spotify in this browser = full tracks; otherwise Spotify only serves 30-second previews.
(function (root) {
'use strict';
const DH = root.DH;
let api = null, apiWait = null, ctrl = null, ctrlUri = null, panel = null;

function loadApi() {
  if (api) return Promise.resolve(api);
  if (apiWait) return apiWait;
  apiWait = new Promise(res => {
    root.onSpotifyIframeApiReady = IFrameAPI => { api = IFrameAPI; res(api); };
    const s = document.createElement('script'); s.src = 'https://open.spotify.com/embed/iframe-api/v1'; s.async = true; document.head.appendChild(s);
  });
  return apiWait;
}
function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement('div'); panel.id = 'spotifyPanel';
  panel.innerHTML = '<div class="sp-head"><span>♪ RADIO · SPOTIFY</span><button type="button" aria-label="Hide player">–</button></div><div class="sp-body"><div id="spotifyEmbed"></div></div><div class="sp-note">Log in to Spotify in this browser for full songs · Q changes station</div>';
  document.body.appendChild(panel);
  panel.querySelector('button').onclick = () => panel.classList.toggle('mini');
  return panel;
}

DH.spotify = {
  play(uri) {
    const p = ensurePanel(); p.classList.add('on');
    loadApi().then(IFrameAPI => {
      if (ctrl) { if (ctrlUri !== uri) { ctrl.loadUri(uri); ctrlUri = uri; } ctrl.play(); return; }
      IFrameAPI.createController(document.getElementById('spotifyEmbed'), { uri, width: '100%', height: 80 }, c => {
        ctrl = c; ctrlUri = uri;
        c.addListener('ready', () => c.play());   // allowed because the player is started from a key press / click
      });
    });
  },
  stop() { if (ctrl) try { ctrl.pause(); } catch (e) {} if (panel) panel.classList.remove('on'); }
};
})(window);
