// Drift Heist - phone / tablet controls: a thumb steering pad on the left (drag sideways, analog), pedals and DRIFT / NITRO
// on the right, pause / camera / map up top. Shown automatically on touch screens; feeds the same G.keys the keyboard does.
(function (root) {
'use strict';
const DH = root.DH;
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in root || /[?&]touch=1/.test(location.search);   // ?touch=1 forces it on for testing
DH.initTouch = function (G) {
  if (!isTouch || DH._touchOn) return; DH._touchOn = true;
  document.body.classList.add('touch');
  const ui = document.createElement('div'); ui.id = 'touchUI';
  ui.innerHTML = `
    <div class="tpad" id="tSteer"><div class="trail"></div><div class="knob"></div><span>STEER</span></div>
    <div class="tbtns">
      <button data-k="hb" class="tb drift">DRIFT</button><button data-k="nitro" class="tb nitro">NITRO</button>
      <button data-k="down" class="tb brake">BRAKE</button><button data-k="up" class="tb gas">GAS</button>
    </div>
    <div class="ttop"><button data-a="pause">❚❚</button><button data-a="cam">🎥</button><button data-a="map">🗺</button><button data-a="replay">🎬</button></div>`;
  document.body.appendChild(ui);
  // pedals and buttons: held while a finger is on them (multi-touch: steer + gas + drift at once)
  ui.querySelectorAll('[data-k]').forEach(b => {
    const k = b.dataset.k, on = e => { e.preventDefault(); G.keys[k] = true; b.classList.add('on'); }, off = e => { e.preventDefault(); G.keys[k] = false; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  });
  const key = code => { dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code, key: code })), 60); };
  ui.querySelectorAll('[data-a]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); const a = b.dataset.a; if (a === 'pause') G.togglePause && G.togglePause(); else key(a === 'cam' ? 'KeyC' : a === 'replay' ? 'KeyV' : 'KeyM'); }));
  // steering pad: where your thumb lands is centre; sliding left/right steers proportionally (full lock at ~70 px)
  const pad = ui.querySelector('#tSteer'), knob = pad.querySelector('.knob'); let id = null, x0 = 0;
  const set = v => { G.touchSteer = v; knob.style.transform = `translateX(${v * -60}px)`; };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; x0 = e.clientX; try { pad.setPointerCapture(id); } catch (err) {} set(0); pad.classList.add('on'); });
  pad.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const d = (e.clientX - x0) / 70; set(-Math.max(-1, Math.min(1, d))); });
  const end = e => { if (e.pointerId !== id) return; id = null; set(0); G.touchSteer = null; pad.classList.remove('on'); };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
};
})(window);
