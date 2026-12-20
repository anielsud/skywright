/* The facade codes on screen (#642 facade composed): evaluated in the game page (Classic) by tools/gfx/facade_codes.py.
   One extra render of the game's scene with the game's camera into a target of the canvas's size: the merged walls
   (geometry with `atl`) drawn with an ID program that runs the composed facade's decision as building_low.mat does it
   (the same words from FAC_UTEX, the same ly / bay / top-line tests), every other opaque mesh black (depth only, so
   occlusion is the game's), transparent ones hidden. Per pixel: R the code, G the composed path's class (CLS below), B 255
   a merged wall, 128 an instanced facade piece. Then the merged walls' composed triangles are cut at the boundaries the
   composed path tests (a candidate's build side: every piece one class), for the triangle growth. Nothing of the game's is
   changed: materials and visibility are put back before it returns. */
(() => {
  const CLS = ['plain code', 'door (doorUp)', 'ground', 'ground door', 'ground door2', 'band', 'upper', 'top shade', 'top', 'shop ground', 'cornice top'];
  window.__facadeCodes = async (opts = {}) => {
    const THREE = await import('three');
    const B = await import(new URL('src/buildings.js', location.href).href);
    const S = window.__sky, F = S.F, R = S.renderer, scene = F.scene;
    /* the game's flight camera: the one its next frame renders the scene with */
    let cam = null; const r0 = R.render; R.render = function (s, c) { if (s === scene) cam = c; return r0.apply(this, arguments); };
    try { for (let i = 0; i < 30 && !cam; i++) await new Promise((r) => requestAnimationFrame(r)); } finally { R.render = r0; }
    if (!cam) throw new Error('no frame rendered the flight scene');
    const W = R.domElement.width, H = R.domElement.height;
    const idMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { tFacU: { value: B.FAC_UTEX } },
      vertexShader: `in vec4 atl; in float dmg; out vec4 vAtl; out vec2 vUv; flat out highp uvec4 vFU;
        uniform highp usampler2D tFacU;
        void main() { vAtl = atl; vUv = uv; int c = int(floor(atl.x + 0.5)); vFU = c > 63 ? texelFetch(tFacU, ivec2(0, c), 0) : uvec4(0u);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); if (dmg > 254.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }`,
      fragmentShader: `precision highp float; precision highp int; in vec4 vAtl; in vec2 vUv; flat in highp uvec4 vFU; out vec4 oc;
        vec4 facB(highp uint u) { return vec4(uvec4(u, u >> 8u, u >> 16u, u >> 24u) & 255u); }
        void main() {
          float ci = floor(vAtl.x + 0.5), ly = vAtl.z / 4.0 - 4.0, k = 0.0;
          if (ci > 63.5) {
            vec4 f0 = facB(vFU.x), f1 = facB(vFU.y);
            float gH = f1.x / 20.0, bH = f1.y / 80.0, b0 = floor(vUv.x); int fl = int(f1.w + 0.5);
            bool door0 = b0 == 0.0 && f0.z < 254.5, door2 = f1.z > 0.5 && f0.w < 254.5 && mod(b0, f1.z) < 0.5;
            k = 6.0;
            if ((fl & 32) != 0 && door0 && vUv.y < 1.0) k = 1.0;
            else if (ly < gH && gH > 0.0) { k = 2.0; if (door0) k = 3.0; else if (door2) k = 4.0; if ((fl & 2) != 0) k = 9.0; }
            if (bH > 0.0 && ly >= gH && ly < gH + bH) k = 5.0;
            float tv = vUv.y - vAtl.w;
            if (vAtl.w > 0.5 && tv > -0.12) { if (tv < 0.0) { if ((fl & 16) != 0) k = 7.0; } else k = (fl & 16) != 0 ? 10.0 : 8.0; }
          }
          oc = vec4(ci / 255.0, k / 255.0, 1.0, 1.0);
        }`,
    });
    const black = new THREE.MeshBasicMaterial({ color: 0x000000 }), inst = new THREE.MeshBasicMaterial({ color: 0x000080 });
    const saved = [], walls = [];
    scene.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints || o.isSprite)) return;
      saved.push([o, o.material, o.visible]);
      if (!o.visible) return;
      const g = o.geometry, m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!o.isMesh || (m && (m.transparent || m.depthWrite === false))) { o.visible = false; return; }
      if (g?.attributes?.atl && !o.isInstancedMesh) { o.material = idMat; walls.push(o); return; }
      o.material = g?.attributes?.fv ? inst : black;
    });
    const was = { bg: scene.background, fog: scene.fog, ov: scene.overrideMaterial, tgt: R.getRenderTarget(), auto: R.autoClear };
    const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true });
    const px = new Uint8Array(W * H * 4);
    try {
      scene.background = null; scene.fog = null; R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.autoClear = true; R.clear();
      R.render(scene, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, px);
    } finally {
      for (const [o, m, v] of saved) { o.material = m; o.visible = v; }
      scene.background = was.bg; scene.fog = was.fog; R.setRenderTarget(was.tgt); R.autoClear = was.auto; rt.dispose(); idMat.dispose();
    }
    /* per code and per class: pixels */
    const per = {}, cls = new Array(CLS.length).fill(0); let wall = 0, instPx = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 2] === 255) { wall++; const c = px[i], k = px[i + 1]; per[c] = (per[c] || 0) + 1; if (c >= 64) { cls[k]++; const e = (per['k' + c] ||= new Array(CLS.length).fill(0)); e[k]++; } }
      else if (px[i + 2] === 128) instPx++;
    }
    /* the composed programs' words (FAC_DATA: [upper, ground, door, door2] [gH*20, band*80, every, flags] [band rgb, band cell] [ground rgb, top cell]) */
    const D = (await import(new URL('src/facades.js', location.href).href)).FAC_DATA, words = {};
    if (D) for (const c of Object.keys(per).map(Number).filter((c) => c >= 64)) words[c] = Array.from(D.subarray(c * 16, c * 16 + 16));
    /* the build side's cut (candidate BLDG_PIECE, gfx/test/bench_pixels.js composedPieces): each composed triangle of the
       merged walls cut where the composed path changes sub-code, in the wall's own linear functions over the triangle:
       ly = atl.z / 4 - 4 at gH and gH + band; tv = v - atl.w at -0.12 and 0 (a top line); in a non-shop ground floor
       with a door, u at 0 and 1 (bay 0). (The piece program does the ground floor's v rescale and its shade itself; a
       shop's ground floor and a cornice stay composed, uncut) */
    let triAll = 0, triComp = 0, triCut = 0, triCutH = 0, noCpu = 0;
    let cutErr = null;
    if (D && opts.cut !== false) try {
      for (const o of walls) {
        const g = o.geometry, A = g.attributes.atl?.array, U = g.attributes.uv?.array, idx = g.index ? g.index.array : null;
        if (!A?.length || !U?.length || (g.index && !idx?.length)) { noCpu++; continue; } /* (a geometry whose arrays were let go after upload) */
        const n = idx ? idx.length / 3 : g.attributes.position.count / 3, dr = g.drawRange, i0 = Math.floor((dr.start || 0) / 3), i1 = Math.min(n, isFinite(dr.count) ? i0 + Math.floor(dr.count / 3) : n);
        for (let t = i0; t < i1; t++) {
          triAll++;
          const v = [0, 1, 2].map((j) => (idx ? idx[3 * t + j] : 3 * t + j)), c = Math.round(A[4 * v[0]]);
          if (c < 64 || Math.round(A[4 * v[1]]) < 64 || Math.round(A[4 * v[2]]) < 64) continue;
          triComp++;
          const o16 = c * 16, gH = D[o16 + 4] / 20, bH = D[o16 + 5] / 80, fl = D[o16 + 7];
          let poly = v.map((j) => ({ u: U[2 * j], ly: A[4 * j + 2] / 4 - 4, tv: U[2 * j + 1] - A[4 * j + 3], top: A[4 * j + 3] }));
          const hasTop = poly[0].top > 0.5;
          const cutsH = [];
          if (gH > 0) cutsH.push(['ly', gH]); if (bH > 0) cutsH.push(['ly', gH + bH]);
          if (hasTop) cutsH.push(['tv', -0.12], ['tv', 0]);
          let ps = [poly];
          for (const [f, x] of cutsH) ps = ps.flatMap((p) => split(p, f, x));
          triCutH += ps.reduce((s, p) => s + p.length - 2, 0);
          /* (doors: bay 0's two lines, in the ground floor, for codes without the shop flag (a shop's ground floor stays
             composed whole: its colours and awnings); doorUp: also v = 1) */
          if (gH > 0 && D[o16 + 2] < 255 && !(fl & 2)) ps = ps.flatMap((p) => (Math.min(...p.map((q) => q.ly)) >= gH ? [p] : split(p, 'u', 0).flatMap((r) => split(r, 'u', 1))));
          triCut += ps.reduce((s, p) => s + p.length - 2, 0);
        }
      }
    } catch (e) { cutErr = String(e.stack).slice(0, 600); }
    return { cutErr, canvas: [W, H], px: W * H, wall, inst: instPx, per, cls, classes: CLS, words, tri: { all: triAll, composed: triComp, cutH: triCutH, cut: triCut, wallsNoCpu: noCpu }, walls: walls.length };
    function split(p, f, x) { /* a convex polygon cut by f = x: the pieces on each side (linear values interpolated) */
      const a = [], b = []; let any = false;
      for (let i = 0; i < p.length; i++) {
        const P = p[i], Q = p[(i + 1) % p.length], dp = P[f] - x, dq = Q[f] - x;
        if (dp <= 0) a.push(P); if (dp >= 0) b.push(P);
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { any = true; const s = dp / (dp - dq), M = {}; for (const k in P) M[k] = P[k] + s * (Q[k] - P[k]); a.push(M); b.push(M); }
      }
      if (!any) return [p];
      return [a, b].filter((r) => r.length >= 3);
    }
  };
})();
