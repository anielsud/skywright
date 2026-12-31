// The Settings and How to play windows.
import { CHANGELOG } from '../changelog.js';
import { ANDROID_APP, androidBrowser } from './appOffer.js';
import { kindOf, isLand } from './words.js';
import { ui } from './ui.js';
import { padHtml, padPage } from './padPage.js';


// autoTier(): as it is now. changed(key): the game's told that one of its settings is another; game: what it has of them ({ lacks: those that do nothing here, threads: how many Auto takes }: ../gameHere.js, ../linkApp.js)
export function settingsPage({ hangar, LS, settings, analytics, audio, changed, game, controls, applyQuality, renderInspector, buildInfo, updateNow, whatsNewModal, restartForSettings, autoTier }) {
  function settingsModal(onClose = null) {
    const none = (k) => (game.lacks.includes(k) ? ' style="display:none"' : ''), m = ui.modal(`
    <h2>Settings</h2>
    <label class="lbl">Graphics</label><div class="chips">${['auto', 'low', 'medium', 'high', 'ultra'].map((q) => `<button data-q="${q}" class="${settings.quality === q ? 'on' : ''}">${q === 'auto' ? 'Auto (recommended)' : q[0].toUpperCase() + q.slice(1)}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Auto picks ${autoTier()[0].toUpperCase() + autoTier().slice(1)} on this device, by how your last flights ran. Ultra adds far-reaching shadows, sun shafts and sharper edges: for desktop graphics cards. A new tier applies fully from the next flight.</p>
    <label class="check"><input type="checkbox" id="fps" ${settings.showFps ? 'checked' : ''}> Show frame rate</label>
    <label class="check"${none('smoothEdges')}><input type="checkbox" id="aa" ${settings.smoothEdges !== false ? 'checked' : ''}> Smooth edges (turning it off can make a tablet faster${game.restarts === false ? '' : '; the game restarts to change it'})</label>
    <label class="check"${none('farCity')}><input type="checkbox" id="farcity" ${settings.farCity !== false ? 'checked' : ''}> Whole city and forests to the horizon (simple far buildings and treetops; turning it off can make a tablet faster)</label>
    <label class="lbl">Resolution</label><div class="chips">${[['auto', 'Auto'], ['0.5', '50%'], ['0.75', '75%'], ['1', '100%'], ['full', 'Full']].map(([v, n]) => `<button data-res="${v}" class="${String(settings.resolution) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Auto makes the picture sharper or softer to keep the game smooth. The others stay put (Full: every pixel of this screen, ${Math.round(screen.width * (window.devicePixelRatio || 1))}×${Math.round(screen.height * (window.devicePixelRatio || 1))}).</p>
    <div${none('rockRelief')}><label class="lbl">Rock relief</label><div class="chips">${[['auto', 'Auto'], ['0', 'Off'], ['1', 'Simple'], ['2', 'Full']].map(([v, n]) => `<button data-rr="${v}" class="${String(settings.rockRelief) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Ledges and cracks on the cliffs that catch the sun (the Grand Canyon, Lauterbrunnen). Simple is cheaper; Off is fastest. Auto: Simple at Low, Full above.</p></div>
    <div${none('cliffDetail')}><label class="lbl">Cliff detail</label><div class="chips">${[['auto', 'Auto'], ['0', 'Off'], ['1', 'Low'], ['2', 'Full']].map(([v, n]) => `<button data-cd="${v}" class="${String(settings.cliffDetail) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Real sheer walls and ledges from survey data, near the plane (the Grand Canyon). Low reaches less far and uses fewer triangles; Off is fastest. Auto: Low at Low, Full above. Changes on the next flight.</p></div>
    <label class="lbl">Frame pacing</label><div class="chips">${[['auto', 'Auto'], ['off', 'Off'], ['steady', 'Steady 30']].map(([v, n]) => `<button data-pace="${v}" class="${(settings.pacing === 'smooth' ? 'off' : settings.pacing) === v ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">When the graphics chip is the limit. Off: a new frame as often as possible, with at most 2 waiting for the chip. Steady 30: at most 30 frames a second, evenly spaced. Auto: Steady 30 on phones and tablets, Off elsewhere.</p>
    <div${none('threads')}><label class="lbl">Background threads</label><div class="chips">${['auto', '1', '2', '4'].map((t) => `<button data-th="${t}" class="${String(settings.threads) === t ? 'on' : ''}">${t === 'auto' ? `Auto (${game.threads})` : t}</button>`).join('')}</div>
    <p class="version" style="margin:6px 0 4px;text-align:left">Helpers that build the world around you while you fly. Fewer can make a tablet smoother; places fill in a little slower. The game restarts to change it.</p></div>
    <label class="lbl">Units</label><div class="chips"><button data-u="imperial" class="${settings.units === 'imperial' ? 'on' : ''}">Knots &amp; feet</button><button data-u="metric" class="${settings.units === 'metric' ? 'on' : ''}">km/h &amp; metres</button></div>
    <label class="lbl">Touch steering</label><div class="chips"><button data-cm="stick" class="${settings.controlMode === 'stick' ? 'on' : ''}">On-screen stick</button><button data-cm="tilt" class="${settings.controlMode === 'tilt' ? 'on' : ''}">Tilt the tablet</button></div>
    <label class="lbl">On-screen controls</label><div class="chips">${['auto', 'on', 'off'].map((t) => `<button data-t="${t}" class="${settings.touch === t ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="inv" ${settings.invert ? 'checked' : ''}> Invert pitch (push stick forward / up-arrow to climb)</label>
    ${padHtml()}
    <label class="lbl">Sound</label>
    <label class="check"><input type="checkbox" id="callouts" ${settings.callouts ? 'checked' : ''}> Voice callouts (altitude on landing, stall, pull up)</label>
    <div class="mixer">${[['master', 'Volume'], ['engines', 'Engines'], ['world', 'Wind & world'], ['fx', 'Effects'], ['music', 'Music']].map(([k, n]) =>
      `<label>${n}</label><input type="range" min="0" max="1" step="0.02" value="${settings.mix[k]}" data-mix="${k}"><b data-mixv="${k}">${Math.round(settings.mix[k] * 100)}</b>`).join('')}</div>
    <label class="lbl">Privacy</label>
    <label class="check"><input type="checkbox" id="stats" ${settings.analytics !== false ? 'checked' : ''}> Share anonymous usage stats (which vehicles and places get used, frame rate, errors). No names or locations.</label>
    <p class="version">${buildInfo()} · device ${analytics.id}</p>
    <div class="update-row"><button id="upd">Check for updates</button><button id="wn">What’s new</button><span id="upd-status"></span></div>
    ${androidBrowser() ? `<p class="version" style="text-align:left"><a href="${ANDROID_APP}">Get the Skywright app for Android</a> (Android 13 or newer; full screen, works offline, updates itself)</p>` : ''}
    <div class="modal-foot"><button data-close class="primary">Done</button></div>`, '', onClose);
    const el = m.el; padPage(el, { settings, controls, save: () => LS.set('settings', settings) });
    const pick = (attr, key, after) => el.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener('click', () => { settings[key] = b.dataset[attr]; el.querySelectorAll(`[data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b)); LS.set('settings', settings); analytics.capture('setting_changed', { setting: key, value: settings[key] }); after?.(); }));
    pick('q', 'quality', () => { changed('quality'); applyQuality(); });
    el.querySelector('#upd').addEventListener('click', () => updateNow(el.querySelector('#upd-status')));
    el.querySelector('#wn').addEventListener('click', () => whatsNewModal(CHANGELOG, 'What’s new'));
    el.querySelector('#fps').addEventListener('change', (e) => { settings.showFps = e.target.checked; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'showFps', value: settings.showFps }); });
    el.querySelector('#farcity').addEventListener('change', (e) => { settings.farCity = e.target.checked; changed('farCity'); LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'farCity', value: settings.farCity }); });
    el.querySelector('#aa').addEventListener('change', (e) => { settings.smoothEdges = e.target.checked; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'smoothEdges', value: settings.smoothEdges });
      applyQuality(); restartForSettings('smooth edges'); });
    pick('th', 'threads', () => restartForSettings('background threads'));
    pick('res', 'resolution', () => { changed('resolution'); applyQuality(); });
    pick('pace', 'pacing', () => changed('pacing'));
    pick('rr', 'rockRelief', () => changed('rockRelief'));
    pick('cd', 'cliffDetail', () => changed('cliffDetail'));
    el.querySelector('#stats').addEventListener('change', (e) => { settings.analytics = e.target.checked; LS.set('settings', settings); analytics.setEnabled(settings.analytics); });
    pick('u', 'units', renderInspector); pick('cm', 'controlMode', () => controls.setMode(settings.controlMode)); pick('t', 'touch');
    el.querySelector('#inv').addEventListener('change', (e) => { settings.invert = e.target.checked; controls.invert = settings.invert; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'invert', value: settings.invert }); });
    el.querySelector('#callouts').addEventListener('change', (e) => { settings.callouts = audio.callouts = e.target.checked; LS.set('settings', settings); analytics.capture('setting_changed', { setting: 'callouts', value: settings.callouts }); });
    el.querySelectorAll('[data-mix]').forEach((r) => r.addEventListener('input', () => {
      const k = r.dataset.mix; settings.mix[k] = +r.value; el.querySelector(`[data-mixv="${k}"]`).textContent = Math.round(r.value * 100);
      audio.setMix(settings.mix); LS.set('settings', settings);
    }));
  }
  function helpModal(onClose = null) {
    ui.modal(`<h2>How to play</h2>
  <div class="help">
  <h4>Build</h4><p>Pick a part on the left, then tap your vehicle where it should attach. With <b>Mirror</b> on, side parts are added in pairs. Tap a part to move, rotate, paint or remove it. The yellow dot is the centre of mass, the blue dot is the centre of lift: for a stable plane keep the yellow dot slightly <b>in front of</b> the blue one. The <b>Dots</b> button at the bottom hides or shows them; <b>Reset view</b> puts the camera back.</p>
${isLand(kindOf(hangar.stats)) ? `<h4>Drive — keyboard</h4>
    <table><tr><td>W / ↑</td><td>Gas</td></tr><tr><td>S / ↓</td><td>Brake (keep holding to reverse)</td></tr><tr><td>A D / ← →</td><td>Steer (a bike leans into the turn)</td></tr><tr><td>Space</td><td>Handbrake (in Racer: steer + handbrake to drift!)</td></tr><tr><td>C</td><td>Change camera</td></tr><tr><td>Esc / P</td><td>Pause</td></tr></table>
    <h4>Drive — tablet</h4><p>The GAS and BRAKE pedals, and the stick steers. Or switch on <b>Tilt the tablet</b> in Settings and steer by tilting.</p>
    <h4>Driving modes</h4><p><b>Easy</b>: sharp steering and sticky tyres, it can’t roll over. <b>Racer</b>: race tyres, traction control and ABS, and the handbrake drifts. <b>Pro</b>: no help at all, real tyre grip, and you can roll it! On a bike, Easy and Racer do the balancing and the wheelies for you.</p>` : ''}
  <h4>Fly — keyboard</h4>
  <table><tr><td>↑ ↓ / W S</td><td>Pitch (↓ pulls the nose up)</td></tr><tr><td>← → / A D</td><td>Roll</td></tr><tr><td>Q E</td><td>Rudder / steer on the ground</td></tr>
  <tr><td>Shift / Ctrl, R / F, 1–0</td><td>Throttle</td></tr><tr><td>B</td><td>Brakes</td></tr><tr><td>G</td><td>Gear up/down</td></tr><tr><td>V</td><td>Flaps</td></tr><tr><td>Space</td><td>Airshow smoke</td></tr><tr><td>C</td><td>Change camera</td></tr><tr><td>H</td><td>Hide HUD (photo mode)</td></tr><tr><td>Esc / P</td><td>Pause</td></tr></table>
  <p><b>Cars:</b> W / ↑ gas, S / ↓ brake (keep holding to reverse), A D steer, Space handbrake. On a tablet: the GAS and BRAKE pedals, and the stick steers.<br><b>Rockets:</b> the stick points the nose left, right, up or down on the screen; Q E (or the slider) roll.</p>
  <h4>Fly — tablet</h4><p>Left thumb: throttle lever and rudder slider. Right thumb: the stick (pull down to climb). Or switch on <b>Tilt the tablet</b> in Settings. Drag the sky to look around; pinch to zoom.</p>
  <h4>Jump out!</h4><p>You always wear a parachute. High up, press X (or tap JUMP OUT) to jump out of any vehicle. Stick or W forward dives, sideways turns; Space (or PARACHUTE) opens it, and near the ground it opens by itself. Pull back just before you land. Then X (or BRING MY PLANE) gets your vehicle back, good as new, on the nearest road or runway.</p>
  <h4>Game controller</h4><p>In the hangar and the menus: move with the left stick or the D-pad, A chooses, B goes back, the right stick scrolls. Flying: left stick: fly, steer or walk. Right stick: look around (press it to look straight ahead). Right trigger: gas or more power; left trigger: brake, reverse or less power. LB RB: rudder. A: brakes, handbrake, or jump on foot. B: gear. X: smoke, or repair on foot. Y: get in or out. View: camera. Menu: pause. D-pad: lights (up), flaps (down), map (left), instruments (right). Settings has the list, and changes any of them.</p>
  <h4>Tips</h4><p>Take off around the stall speed shown in the hangar. In Simulator mode, land gently (under ~3 m/s sink) or your gear will snap! Sailplanes can ride rising air under cumulus clouds and along sunny ridges.</p>
  <h4>Credits</h4><p>Voice callouts use the open-source Piper voice "joe". Engines, wind, tyres, weather, nature and crash sounds are real recordings from <a href="https://freesound.org" target="_blank" rel="noopener">Freesound</a>: <a href="assets/sfx/CREDITS.md" target="_blank" rel="noopener">sound credits</a>. Music: “Easy Lemon”, “Floating Cities” and “Heroic Age” by Kevin MacLeod (incompetech.com), licensed under <a href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Walking and running are motion capture from the <a href="http://mocap.cs.cmu.edu" target="_blank" rel="noopener">CMU Graphics Lab Motion Capture Database</a> (created with funding from NSF EIA-0196217).</p>
  <p>Crew helmets: “space helmet” by J4747 and “Fox X Supreme Helmet” by Muhammad Seno Aji (Sketchfab, <a href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>); “Motorcycle helmet - racing helmet” by ramyouny (Sketchfab). Simplified and recoloured.</p>
  <p>Jungfrau Region and Bora Bora: satellite imagery <a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2016</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016, CC BY 4.0); elevation from Terrain Tiles on AWS; Bora Bora's lagoon depths are estimated from the imagery; map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL).</p>
  <p>Grand Canyon: aerial imagery from the USDA National Agriculture Imagery Program (NAIP) via the USGS <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">National Map</a> (public domain), and Sentinel-2 cloudless 2016 by EOX (CC BY 4.0) farther out; elevation from Terrain Tiles on AWS (USGS 3DEP); map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL).</p>
  <p>Earth from space: NASA Visible Earth (<a href="https://visibleearth.nasa.gov" target="_blank" rel="noopener">Blue Marble Next Generation and Earth at Night</a>, public domain).</p>
  <p>New York City: aerial imagery from the USGS National Map (NAIP, public domain) and Sentinel-2 cloudless 2016 by EOX (CC BY 4.0); building footprints and heights from <a href="https://opendata.cityofnewyork.us/" target="_blank" rel="noopener">NYC Open Data</a> (NYC OTI Building Footprints); the building footprints of New Jersey, Westchester and Nassau from <a href="https://github.com/microsoft/USBuildingFootprints" target="_blank" rel="noopener">Microsoft</a> (ODbL), their heights from NOAA's and the USGS's lidar surveys of 2014 and 2018; elevation from Terrain Tiles on AWS; map data and building parts © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL); the trees of its yards from its land cover of 2017 (NYC Open Data), those of the towns round it from <a href="https://registry.opendata.aws/dataforgood-fb-forests/" target="_blank" rel="noopener">High Resolution Canopy Height Maps</a> by Meta and World Resources Institute (CC BY 4.0). The Statue of Liberty: <a href="https://sketchfab.com/3d-models/statue-of-liberty-a66ff5ea231f42e8839d68116dbfec8c" target="_blank" rel="noopener">photogrammetry scan</a> by TT3D (CC BY 4.0), cropped, recoloured and simplified.</p>
  <p>Road traffic and airport vehicles: <a href="https://sketchfab.com/3d-models/20f9af9b8a404d5cb022ac6fe87f21f5" target="_blank" rel="noopener">Generic passenger car pack</a> and <a href="https://sketchfab.com/3d-models/8ff2a13f30914932a70c7950cfa58465" target="_blank" rel="noopener">Generic civil service vehicles pack</a> by comrade1280, <a href="https://sketchfab.com/3d-models/443da3cd0f4547c980e52168bfbe7b76" target="_blank" rel="noopener">Fuel Truck</a> by abdullahjavedyo90 <a href="https://sketchfab.com/3d-models/7ae8444bb5044376a04ee7bb0664ff39" target="_blank" rel="noopener">Airport baggage cart</a> and <a href="https://sketchfab.com/3d-models/aircraft-tractor-lowpoly-model-2e9a078c365243c888f4c70f85be7b85" target="_blank" rel="noopener">Aircraft tractor</a> by propmaker1 (all CC BY 4.0), repainted and simplified.</p>
  <p>Every real place carries on past its baked data with elevation tiles (Terrain Tiles on AWS) and <a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2016</a> imagery by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016, CC BY 4.0), streamed while flying.</p>
  </div><div class="modal-foot"><button data-close class="primary">Got it</button></div>`, 'wide', onClose);
  }
  return { settingsModal, helpModal };
}
