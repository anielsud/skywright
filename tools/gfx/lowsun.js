/* The city's day and low-sun look, Classic against New (#642 low sun): evaluated in the game page by tools/gfx/lowsun.py.
   window.__ls.hide(): only the canvas seen (HUD, menus hidden), the pacer off, New drawing every frame.
   window.__ls.pose(p): a pose as tools/test/goto.py place_pose takes it, from { cam, heading, pitch } or { ll: [lat, lon],
     to: [lat, lon], agl, pitch } (New York's own coordinates, src/realworld.js toLocal) or { at: [x, z], dist, elev, heading }:
     returned as { cam, look, pos } (the vehicle 400 m under the camera, out of the shot), and the camera's focus (what Classic's
     sun shadow box follows, world.js: a flying vehicle's place) 25 m in front of the camera.
   window.__ls.sun(): the light's direction and the game's sun numbers at this hour.
   window.__ls.shadow(k) (Classic): the sun's shadows' strength (three's light.shadow.intensity, a uniform: no program change),
     1 as the game draws, 0 none: a frame against its twin without shadows gives the pixels in Classic's shadow.
   window.__ls.mask() (Classic): one more render of the scene with the game's camera, a class a pixel: R the facade code of a
     wall (merged walls with `atl`: buildings.js codes), G the class (255 a wall, 200 a roof, 150 an instanced facade piece, 100
     ground or street (up-facing, not a building), 50 anything else opaque, 0 sky), B the world normal's bearing (0..255 over
     360 degrees from +x towards +z). Transparent things hidden, occlusion the game's. Nothing of the game's is changed. */
(() => {
  const LS = (window.__ls = {});
  LS.hide = () => {
    const S = window.__sky;
    if (S.pacer) S.pacer.mode = 'off';
    if (S.gfx.renderer === 'new') S.gfx.core.loop.gfx.framePolicy('always');
    try { S.gfx.core?.layers?.show('dev.grid', false); } catch { /* none */ }
    if (!document.getElementById('ls-css')) { const st = document.createElement('style'); st.id = 'ls-css'; st.textContent = '* { visibility: hidden !important; transition: none !important } canvas#c { visibility: visible !important }'; document.head.appendChild(st); }
    return 1;
  };
  LS.pose = async (p) => {
    const S = window.__sky, w = S.F.world;
    let c, h, e = (p.pitch ?? 14) * Math.PI / 180;
    if (p.ll) {
      const R = await import(new URL('src/realworld.js', location.href).href), meta = w.real.meta;
      const [x, z] = R.toLocal(meta, p.ll[0], p.ll[1]), [tx, tz] = R.toLocal(meta, p.to[0], p.to[1]);
      c = [x, (w.heightAt(x, z) ?? 0) + (p.agl ?? 200), z]; h = Math.atan2(tx - x, -(tz - z));
    } else if (p.at) {
      const [x, z] = p.at, y = w.groundAt(x, z, 1e4)?.h ?? w.heightAt(x, z), d = p.dist ?? 40; h = (p.heading ?? 0) * Math.PI / 180; e = (p.elev ?? 4) * Math.PI / 180;
      const l = [Math.sin(h) * Math.cos(e), -Math.sin(e), -Math.cos(h) * Math.cos(e)];
      c = [x - l[0] * d, y + 1.7 - l[1] * d, z - l[2] * d];
    } else { c = p.cam.slice(); h = (p.heading ?? 0) * Math.PI / 180; }
    const look = [Math.sin(h) * Math.cos(e), -Math.sin(e), -Math.cos(h) * Math.cos(e)];
    return { cam: c, look, pos: [c[0], c[1] - 400, c[2]], noLift: true };
  };
  /* (and the buildings' lights for this hour: buildings.js BLD_U (uDay, uDark, the lit shares, the lean sky) is set by the towns'
     update, which a paused flight does not run: set after the clock, or a frame shows the last hour's windows and sky) */
  LS.focus = () => {
    const S = window.__sky, F = S.F, cam = S.rig.cam, f = new S.THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    cam.userData.focus = cam.position.clone().addScaledVector(f, 25); if (F.ac.root) F.ac.root.visible = false;
    F.world.towns?.update(1 / 60, F.world.t, null, cam.position); return 1;
  };
  LS.sun = () => { const w = window.__sky.F.world, d = w.lightDir || w.sunDir; return { time: w.time, el: w.sunElev, dir: [d.x, d.y, d.z], sun: w.sun.intensity, hemi: w.hemi.intensity, dark: w.lightsK }; };
  LS.shadow = (k) => {
    const S = window.__sky, w = S.F.world, L = [w.sun, ...(w.cascades?.lights || [])];
    for (const l of L) if (l?.shadow) { l.shadow.userData ??= {}; l.shadow.userData.i0 ??= l.shadow.intensity ?? 1; l.shadow.intensity = k * l.shadow.userData.i0; }
    return L.length;
  };
  LS.mask = async () => {
    const THREE = await import('three');
    const S = window.__sky, F = S.F, R = S.renderer, scene = F.scene;
    let cam = null; const r0 = R.render; R.render = function (s, c) { if (s === scene) cam = c; return r0.apply(this, arguments); };
    try { for (let i = 0; i < 30 && !cam; i++) await new Promise((r) => requestAnimationFrame(r)); } finally { R.render = r0; }
    if (!cam) throw new Error('no frame rendered the flight scene');
    const W = R.domElement.width, H = R.domElement.height;
    const mk = (atl) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: `${atl ? 'in vec4 atl; out float vCode;' : ''} in float dmg; out vec3 vN;
        void main() { mat4 M = modelMatrix;
          #ifdef USE_INSTANCING
          M = M * instanceMatrix;
          #endif
          vN = normalize(mat3(M) * normal); ${atl ? 'vCode = floor(atl.x + 0.5);' : ''}
          gl_Position = projectionMatrix * viewMatrix * M * vec4(position, 1.0); }`,
      fragmentShader: `precision highp float; in vec3 vN; ${atl ? 'in float vCode;' : ''} out vec4 oc;
        void main() { vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); float az = atan(n.z, n.x) / 6.2831853 + 0.5;
          ${atl ? 'float cls = n.y > 0.6 ? 200.0 : abs(n.y) < 0.35 ? 255.0 : 50.0; float code = min(vCode, 255.0);' : 'float cls = n.y > 0.8 ? 100.0 : 50.0; float code = 0.0;'}
          oc = vec4(code / 255.0, cls / 255.0, az, 1.0); }`,
    });
    const flat = (v) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: '#include <common>\n#include <batching_pars_vertex>\n#include <skinning_pars_vertex>\nvoid main() {\n#include <begin_vertex>\n#include <batching_vertex>\n#include <skinbase_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\n}',
      fragmentShader: `precision highp float; out vec4 oc; void main() { oc = vec4(0.0, ${v} / 255.0, 0.0, 1.0); }` });
    const wallM = mk(true), otherM = mk(false), pieceM = flat('150.0'), plainM = flat('50.0');
    const saved = [];
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite)) return;
      saved.push([o, o.material, o.visible]);
      if (!o.visible) return;
      const g = o.geometry, m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!o.isMesh || (m && (m.transparent || m.depthWrite === false))) { o.visible = false; return; }
      if (o.isBatchedMesh || o.isSkinnedMesh || !g?.attributes?.normal) { o.material = plainM; return; }
      if (g.attributes.fv) { o.material = pieceM; return; }
      o.material = g.attributes.atl && !o.isInstancedMesh ? wallM : otherM;
    });
    const was = { bg: scene.background, fog: scene.fog, tgt: R.getRenderTarget(), auto: R.autoClear, cs: R.outputColorSpace, tm: R.toneMapping };
    const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true }), px = new Uint8Array(W * H * 4);
    try {
      scene.background = null; scene.fog = null; R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.autoClear = true; R.toneMapping = THREE.NoToneMapping; R.clear();
      R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, px);
    } finally {
      for (const [o, m, v] of saved) { o.material = m; o.visible = v; }
      scene.background = was.bg; scene.fog = was.fog; R.setRenderTarget(was.tgt); R.autoClear = was.auto; R.toneMapping = was.tm; rt.dispose(); for (const m of [wallM, otherM, pieceM, plainM]) m.dispose();
    }
    const B = await import(new URL('src/buildings.js', location.href).href);
    const out = new Uint8Array(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = ((H - 1 - y) * W + x) * 3; out[o] = px[i]; out[o + 1] = px[i + 1]; out[o + 2] = px[i + 2]; }
    let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
    return { W, H, b64: btoa(s), codes: Array.from(B.codeTable()) };
  };
})();
