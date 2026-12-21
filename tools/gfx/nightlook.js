/* The city's night look, Classic against New (#642 night city): evaluated in the game page by tools/gfx/nightlook.py.
   window.__nl.setup(): the comparison route held (tools/gfx/fragcount.py's hold: the vehicle on src/gfxCompare.js's route at
   st.t s, or held level at st.at = [x, y, z, heading]), the game clock set by setTime(h) on request, and the window lights'
   shares (buildings.js BLD_U.uLit x, y, z) overridable: uLit 0 puts every window lamp out and keeps everything else (the
   floodlights, uLit w, the street-lamp glow), so a frame against its twin with the lamps out gives the lit windows' pixels.
   window.__nl.mask() (Classic only): the walls' pixels, one more render of the scene with the game's camera, every geometry
   with `atl` (merged walls, the towns', the skyline's, the far city's) drawn 255, instanced facade pieces 128, any other
   opaque mesh 0 (depth only, so occlusion is the game's), transparent ones hidden. Nothing of the game's is changed: the
   materials and visibility are put back. Classic and New build the same walls at the same camera, so it masks both. The
   vehicle is hidden (its lamps too) while the poses are held. */
(() => {
  const NL = (window.__nl = {});
  NL.setup = async () => {
    const S = window.__sky, F = S.F, M = await import(new URL('src/gfxCompare.js', location.href).href);
    const B = await import(new URL('src/buildings.js', location.href).href);
    const ac = F.ac, step0 = ac.step; ac.damage = () => {};
    const st = (NL.st = { t: 20, at: null });
    let route = null; try { route = M.makeRoute(F.world); } catch { route = null; }
    const T3 = S.THREE, up = new T3.Vector3(0, 1, 0);
    const hold = () => { const [x, y, z, h] = st.at, r = h * Math.PI / 180; ac.x.set(x, y, z); ac.q.setFromAxisAngle(up, -r); ac.v?.set(Math.sin(r) * 55, 0, -Math.cos(r) * 55); ac.w?.set?.(0, 0, 0); };
    /* (the vehicle and its lamps hidden, the landing lights' glare and pool with them: the walls seen, the same in both renderers) */
    ac.step = function (dt, env) { step0.call(this, dt, env); if (st.at || !route) { if (st.at) hold(); } else M.pose(ac, route, st.t, true); if (ac.root) ac.root.visible = false; };
    if (route) M.pose(ac, route, st.t, true);
    /* the lamps' shares: BLD_U.uLit is set every frame by updateBuildingLights (set(home, office, shop, flood)) */
    const v = B.BLD_U.uLit.value, set0 = v.set.bind(v);
    NL.lit = null; v.set = (x, y, z, w) => (NL.lit ? set0(NL.lit[0], NL.lit[1], NL.lit[2], w) : set0(x, y, z, w));
    if (S.pacer) S.pacer.mode = 'off';
    if (S.gfx.renderer === 'new') S.gfx.core.loop.gfx.framePolicy('always');
    /* the HUD and menus hidden: only the canvas (and what holds it) seen */
    const keep = new Set(); for (const c of document.querySelectorAll('canvas')) for (let e = c; e; e = e.parentElement) keep.add(e);
    for (const e of document.querySelectorAll('body *')) if (!keep.has(e) && !e.closest('canvas')) e.style.visibility = 'hidden';
    return { renderer: S.gfx.renderer, route: !!route, sites: (F.world.net?.towns || []).slice(0, 12).map((s) => [s.name, Math.round(s.c.x), Math.round(s.c.y), Math.round(s.c.z)]) };
  };
  /* a pose: { t } on the route, or { at: [x, y, z, heading] }, or { ll: [lat, lon], to: [lat, lon], agl } (the vehicle agl m over
     the ground at ll, heading to `to`), or { town: name, back: m, agl, bearing }: back m from the town's centre on that bearing
     (degrees from north), facing it */
  NL.pose = async (p) => {
    const S = window.__sky, F = S.F, w = F.world, st = NL.st;
    if (p.t != null && !p.ll && !p.town && !p.at) { st.at = null; st.t = p.t; return { t: p.t }; }
    let x, z, h;
    if (p.ll) {
      const R = await import(new URL('src/realworld.js', location.href).href), meta = w.real.meta;
      [x, z] = R.toLocal(meta, p.ll[0], p.ll[1]); const [tx, tz] = R.toLocal(meta, p.to[0], p.to[1]);
      h = Math.atan2(tx - x, -(tz - z)) * 180 / Math.PI;
    } else if (p.town) {
      const s = (w.net?.towns || []).find((q) => q.name === p.town) || (w.net?.towns || [])[0];
      const b = (p.bearing ?? 180) * Math.PI / 180; x = s.c.x + Math.sin(b) * p.back; z = s.c.z - Math.cos(b) * p.back;
      h = Math.atan2(s.c.x - x, -(s.c.z - z)) * 180 / Math.PI;
    } else [x, , z, h] = p.at;
    const y = (w.heightAt(x, z) ?? 0) + (p.agl ?? 120);
    st.at = [x, y, z, h];
    return { at: st.at.map((q) => Math.round(q)) };
  };
  NL.time = (hh) => { const w = window.__sky.F.world; w.setTime(hh); return { time: w.time, dark: w.lightsK, el: w.sunElev }; };
  NL.mask = async () => {
    const THREE = await import('three');
    const S = window.__sky, F = S.F, R = S.renderer, scene = F.scene;
    let cam = null; const r0 = R.render; R.render = function (s, c) { if (s === scene) cam = c; return r0.apply(this, arguments); };
    try { for (let i = 0; i < 30 && !cam; i++) await new Promise((r) => requestAnimationFrame(r)); } finally { R.render = r0; }
    if (!cam) throw new Error('no frame rendered the flight scene');
    const W = R.domElement.width, H = R.domElement.height;
    const B = await import(new URL('src/buildings.js', location.href).href);
    /* the walls' ID program: R the code the pixel shows (a composed code resolved as building_low.mat resolves it: the ground
       floor's code under gH, its doors, the band, the top line), G 255, B 1 on a shop's ground floor */
    const wallM = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { tFacU: { value: B.FAC_UTEX } },
      vertexShader: `in vec4 atl; in float dmg; out vec4 vAtl; out vec2 vUv; flat out highp uvec4 vFU; flat out highp uvec4 vFU3;
        uniform highp usampler2D tFacU;
        void main() { vAtl = atl; vUv = uv; int c = int(floor(atl.x + 0.5)); vFU = c > 63 ? texelFetch(tFacU, ivec2(0, c), 0) : uvec4(0u); vFU3 = c > 63 ? texelFetch(tFacU, ivec2(1, c), 0) : uvec4(0u);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); if (dmg > 254.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }`,
      fragmentShader: `precision highp float; precision highp int; in vec4 vAtl; in vec2 vUv; flat in highp uvec4 vFU; flat in highp uvec4 vFU3; out vec4 oc;
        vec4 facB(highp uint u) { return vec4(uvec4(u, u >> 8u, u >> 16u, u >> 24u) & 255u); }
        void main() {
          float ci = floor(vAtl.x + 0.5), ly = vAtl.z / 4.0 - 4.0, shop = 0.0;
          if (ci > 63.5) {
            vec4 f0 = facB(vFU.x), f1 = facB(vFU.y), f2 = facB(vFU.z), f3 = facB(vFU.w);
            float gH = f1.x / 20.0, bH = f1.y / 80.0, b0 = floor(vUv.x); int fl = int(f1.w + 0.5);
            bool door0 = b0 == 0.0 && f0.z < 254.5, door2 = f1.z > 0.5 && f0.w < 254.5 && mod(b0, f1.z) < 0.5;
            ci = f0.x;
            if ((fl & 32) != 0 && door0 && vUv.y < 1.0) ci = f0.z;
            else if (ly < gH && gH > 0.0) { ci = f0.y; if (door0) ci = f0.z; else if (door2) ci = f0.w; if ((fl & 2) != 0) shop = 1.0; }
            if (bH > 0.0 && ly >= gH && ly < gH + bH) ci = f2.w;
            float tv = vUv.y - vAtl.w;
            if (vAtl.w > 0.5 && tv >= 0.0) ci = f3.w;
          }
          oc = vec4(ci / 255.0, 1.0, shop / 255.0, 1.0);
        }`,
    });
    const wallI = new THREE.MeshBasicMaterial({ color: 0x008000 }), black = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const saved = [];
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite)) return;
      saved.push([o, o.material, o.visible]);
      if (!o.visible) return;
      const g = o.geometry, m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!o.isMesh || (m && (m.transparent || m.depthWrite === false))) { o.visible = false; return; }
      if (g?.attributes?.atl && !o.isInstancedMesh) { o.material = wallM; return; }
      o.material = g?.attributes?.fv || g?.attributes?.atl ? wallI : black;
    });
    const was = { bg: scene.background, fog: scene.fog, tgt: R.getRenderTarget(), auto: R.autoClear };
    const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true }), px = new Uint8Array(W * H * 4);
    try {
      scene.background = null; scene.fog = null; R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.autoClear = true; R.clear();
      R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, px);
    } finally {
      for (const [o, m, v] of saved) { o.material = m; o.visible = v; }
      scene.background = was.bg; scene.fog = was.fog; R.setRenderTarget(was.tgt); R.autoClear = was.auto; rt.dispose(); wallM.dispose();
    }
    /* three bytes a pixel (code, 255 a wall / 128 an instanced piece / 0, shop), top row first (readPixels is bottom up) */
    const out = new Uint8Array(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = ((H - 1 - y) * W + x) * 3; out[o] = px[i]; out[o + 1] = px[i + 1]; out[o + 2] = px[i + 2]; }
    let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
    return { W, H, b64: btoa(s), codes: Array.from(B.codeTable()) };
  };
})();
