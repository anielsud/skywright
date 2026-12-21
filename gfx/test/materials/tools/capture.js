/* In-page half of the exporter (export_slice.py imports this module into the running game through CDP).
   Read-only: it looks at window.__sky (src/main.js exposeSky) and the GL context, never changes game code.
   summary(): what is drawn around the camera, grouped by layer, to pick the slice.
   exportSlice(opts): the selected meshes' geometry, matrices, per-draw uniform values, textures and final GLSL.
   The hangar (export_slice.py --hangar; pose.hangar): the hangar's scene and camera, the meshes named in pose.meshes
   (and nothing else) drawn; pose.texPrefix names its texture files apart from a street pose's (same folder); pose.vehicle: and
   the loaded design's meshes (export_slice.py --vehicle). */
const S = () => window.__sky;

/* the material's program family, as src/shaderTiming.js names it: the custom cache key's last field, else three's shader id */
export function familyOf(renderer, m) {
  const p = renderer.properties.get(m)?.currentProgram; if (!p) return m.type + ':noprog';
  const k = p.cacheKey || '', id = k.slice(0, k.indexOf(',')) || p.name || '?', f = k.indexOf('function (shader)');
  if (f >= 0) return (id + '*' + k.slice(k.lastIndexOf('}') + 1)).slice(0, 40);
  return k.slice(k.lastIndexOf(',') + 1).replace(/\s+/g, ' ').slice(0, 40);
}
const chain = (o) => { const n = []; for (let p = o; p; p = p.parent) n.push(p.name || p.type); return n.reverse(); };
const visibleChain = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

export function summary(radius = 800) {
  const { THREE, F, rig, renderer } = S(), cam = rig.cam, scene = F.world.scene;
  const out = {}, v = new THREE.Vector3(), sph = new THREE.Sphere();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!(o.isMesh || o.isLine || o.isPoints) || !visibleChain(o)) return;
    const g = o.geometry; if (!g) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    const d = Math.max(0, sph.center.distanceTo(cam.position) - sph.radius);
    if (d > radius && !o.isInstancedMesh && !o.isBatchedMesh) return;
    const path = chain(o), fam0 = [].concat(o.material).map((m) => familyOf(renderer, m)).join('+'), key = fam0 + ' @ ' + path.slice(1, 4).join('/');
    const mats = [].concat(o.material).map((m) => {
      const mp = renderer.properties.get(m), p = mp?.currentProgram;
      return `${m.type}:${m.name || ''}:${p ? (p.cacheKey || '').slice(-40).replace(/\s+/g, ' ') : 'noprog'}`;
    });
    const e = (out[key] ||= { n: 0, tris: 0, verts: 0, kinds: {}, mats: {} });
    e.n++; e.verts += g.attributes.position?.count || 0;
    e.tris += (g.index ? g.index.count : g.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.count : 1);
    const kind = o.isBatchedMesh ? 'batched' : o.isInstancedMesh ? 'instanced' : o.isMesh ? 'mesh' : o.type;
    e.kinds[kind] = (e.kinds[kind] || 0) + 1;
    for (const m of mats) e.mats[m] = (e.mats[m] || 0) + 1;
  });
  return {
    cam: cam.position.toArray(), tier: S().settings.quality, info: { ...renderer.info.render }, programs: renderer.info.programs.length,
    shadow: renderer.shadowMap.enabled, sunShadow: !!F.world.sun?.castShadow, pr: renderer.getPixelRatio(), size: renderer.getSize(new THREE.Vector2()).toArray(),
    groups: out,
  };
}

/* ---------------- export ---------------- */
/* geometry and textures already written by an earlier pose of this launch: referenced, not written again */
const SEEN = { bufs: new Map(), texs: new Map() };
/* the slice's layers, by program family (the material's custom program key): buildings and the ground surface
   (the baked layout's ground, roads and pavements, and the terrain under and round it) */
export const LAYERS = { buildings: /^bldg6/, ground: /^(layoutGround|layoutRoad|sidewalk3|terrain3|tarmac4)/ };
const layerOf = (fam) => Object.keys(LAYERS).find((k) => LAYERS[k].test(fam)) || null;

const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const GLT = { 0x1406: 'float', 0x8B50: 'vec2', 0x8B51: 'vec3', 0x8B52: 'vec4', 0x1404: 'int', 0x8B53: 'ivec2', 0x8B54: 'ivec3', 0x8B55: 'ivec4', 0x1405: 'uint',
  0x8DC6: 'uvec2', 0x8DC7: 'uvec3', 0x8DC8: 'uvec4', 0x8B56: 'bool', 0x8B5A: 'mat2', 0x8B5B: 'mat3', 0x8B5C: 'mat4', 0x8B5E: 'sampler2D', 0x8B60: 'samplerCube',
  0x8DC1: 'sampler2DArray', 0x8B5F: 'sampler3D', 0x8B62: 'sampler2DShadow', 0x8DCA: 'isampler2D', 0x8DD2: 'usampler2D' };
const arrName = (a) => a.constructor.name.replace('Array', '');

/* what a texture is, and its pixels: an image (or canvas / bitmap) as PNG, data as raw bytes */
async function texOut(t, files, id, pre = '', gl = null, renderer = null) {
  const img = t.image, d = { id, w: img?.width, h: img?.height, format: t.format, type: t.type, colorSpace: t.colorSpace, wrapS: t.wrapS, wrapT: t.wrapT,
    minFilter: t.minFilter, magFilter: t.magFilter, mipmaps: t.generateMipmaps, nMips: t.mipmaps?.length || 0, flipY: t.flipY, premultiplyAlpha: t.premultiplyAlpha,
    anisotropy: t.anisotropy, unpackAlignment: t.unpackAlignment, isData: !!t.isDataTexture, isArray: !!t.isDataArrayTexture, isCube: !!t.isCubeTexture, depth: img?.depth };
  if (t.isCubeTexture || t.isCompressedTexture) { d.skipped = 'cube/compressed'; return d; }
  if (t.isRenderTargetTexture && gl && renderer) { /* (a render target's colour (the hangar's PMREM reflection map, the floor's sun bake, a shadow map):
       read back from the GPU as it is now; half floats as floats (the bench uploads them as RGBA16F again)) */
    const glt = renderer.properties.get(t)?.__webglTexture; if (!glt || t.isDepthTexture) { d.skipped = 'render target: no colour texture'; return d; }
    const fb = gl.createFramebuffer(), prev = gl.getParameter(gl.FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glt, 0);
    const fl = t.type === 1015 || t.type === 1016, px = fl ? new Float32Array(img.width * img.height * 4) : new Uint8Array(img.width * img.height * 4);
    gl.readPixels(0, 0, img.width, img.height, gl.RGBA, fl ? gl.FLOAT : gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, prev); gl.deleteFramebuffer(fb);
    d.format = 1023; d.flipY = false; d.readBack = true; d.dataType = arrName(px); d.file = `tex_${pre}${id}.raw`;
    files.push({ name: d.file, b64: b64(new Uint8Array(px.buffer)) }); return d;
  }
  if (img?.data) { const u8 = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength); d.dataType = arrName(img.data); d.file = `tex_${pre}${id}.raw`; files.push({ name: d.file, b64: b64(u8) }); return d; }
  if (img && img.width) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    /* a big opaque image (the satellite photo: 40 MB as PNG) as a JPEG at 0.92: both renderers load the same file */
    let opaque = false;
    if (img.width * img.height >= 2048 * 2048) { const px = g.getImageData(0, 0, img.width, img.height).data; opaque = true; for (let i = 3; i < px.length; i += 4) if (px[i] !== 255) { opaque = false; break; } }
    const kind = opaque ? 'jpeg' : 'png', blob = await new Promise((r) => c.toBlob(r, 'image/' + kind, 0.92));
    d.lossy = opaque; d.file = `tex_${pre}${id}.${kind === 'jpeg' ? 'jpg' : 'png'}`; files.push({ name: d.file, b64: b64(new Uint8Array(await blob.arrayBuffer())) }); return d;
  }
  d.skipped = 'no image'; return d;
}

export async function exportSlice(pose) {
  const sky = S(), { THREE, F, rig, renderer } = sky, HG = pose.hangar ? sky.hangar : null, cam = HG ? HG.camera : rig.cam, scene = HG ? HG.scene : F.world.scene, gl = renderer.getContext();
  const named = HG ? new Set(pose.meshes) : null; /* (the hangar: these meshes only, whatever their program) */
  /* (pose.vehicle, #642 vehicle lean: and every mesh of the loaded design, export_slice.py --vehicle) */
  const inDesign = (o) => { if (!pose.vehicle || !HG?.designGroup) return false; for (let p = o; p; p = p.parent) if (p === HG.designGroup) return true; return false; };
  const W = 1280, H = 800, radius = pose.radius;
  scene.updateMatrixWorld(true);
  /* 1. which meshes: visible chain, of the two layers, within the radius; everything else hidden for the one frame */
  const sph = new THREE.Sphere(), keep = new Set(), hidMats = new Map(), hidObjs = new Map();
  scene.traverse((o) => {
    if (o.material && !named) for (const m of [].concat(o.material)) {
      const L = layerOf(familyOf(renderer, m));
      if (!L && m.visible) { hidMats.set(m, true); m.visible = false; }
    }
    if (!(o.isMesh || o.isLine || o.isPoints) || !o.geometry) return;
    const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    sph.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
    const far = sph.center.distanceTo(cam.position) - sph.radius > radius && !o.isInstancedMesh;
    const any = named ? named.has(o.name) || inDesign(o) : [].concat(o.material).some((m) => layerOf(familyOf(renderer, m)));
    if (any && (named || !far) && o.visible) keep.add(o); else if (o.visible) { hidObjs.set(o, true); o.visible = false; }
  });
  /* 2. one frame drawn as the game draws it, at 1280x800, every draw call recorded with its program's uniform values */
  const was = { pr: renderer.getPixelRatio(), size: renderer.getSize(new THREE.Vector2()), aspect: cam.aspect };
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
  const draws = [], progs = new Map(); let cur = null;
  const hooks = [];
  for (const o of keep) { const f0 = o.onBeforeRender; hooks.push([o, f0]); o.onBeforeRender = function (r, s, c, g, m, grp) { cur = { o, m, grp }; return f0.apply(this, arguments); }; }
  const progInfo = (p) => {
    if (progs.has(p)) return progs.get(p);
    const sh = gl.getAttachedShaders(p), src = sh.map((s) => [gl.getShaderParameter(s, gl.SHADER_TYPE), gl.getShaderSource(s)]);
    const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), un = [];
    for (let i = 0; i < nu; i++) { const a = gl.getActiveUniform(p, i); un.push({ name: a.name, type: GLT[a.type] || a.type, size: a.size, loc: gl.getUniformLocation(p, a.name) }); }
    const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES), at = [];
    for (let i = 0; i < na; i++) { const a = gl.getActiveAttrib(p, i); at.push({ name: a.name, type: GLT[a.type] || a.type, size: a.size, loc: gl.getAttribLocation(p, a.name) }); }
    const e = { id: progs.size, vs: src.find((s) => s[0] === gl.VERTEX_SHADER)[1], fs: src.find((s) => s[0] === gl.FRAGMENT_SHADER)[1], uniforms: un, attributes: at };
    progs.set(p, e); return e;
  };
  const val = (v) => (v == null ? null : typeof v === 'number' || typeof v === 'boolean' ? v : Array.from(v));
  const onDraw = (kind, mode, count, type, offset, inst) => {
    if (!cur) return; const p = gl.getParameter(gl.CURRENT_PROGRAM), e = progInfo(p);
    const u = {};
    for (const x of e.uniforms) {
      if (/sampler/.test(x.type)) { u[x.name] = { unit: gl.getUniform(p, x.loc) }; continue; }
      if (x.size > 1) { const base = x.name.replace(/\[0\]$/, ''), arr = []; for (let i = 0; i < x.size; i++) arr.push(val(gl.getUniform(p, gl.getUniformLocation(p, `${base}[${i}]`)))); u[x.name] = arr; }
      else u[x.name] = val(gl.getUniform(p, x.loc));
    }
    /* the vertex data as the GPU has it (the game frees most CPU copies after upload): each attribute location's
       buffer binding, read back after the frame (getBufferSubData) */
    const bind = {};
    for (const a of e.attributes) {
      const nloc = a.type === 'mat4' ? 4 : a.type === 'mat3' ? 3 : 1;
      for (let k = 0; k < nloc; k++) {
        const loc = a.loc + k, key = nloc > 1 ? `${a.name}#${k}` : a.name, A = (q) => gl.getVertexAttrib(loc, q);
        if (!A(gl.VERTEX_ATTRIB_ARRAY_ENABLED)) { bind[key] = { constant: Array.from(A(gl.CURRENT_VERTEX_ATTRIB)) }; continue; }
        bind[key] = { buf: A(gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING), size: A(gl.VERTEX_ATTRIB_ARRAY_SIZE), type: A(gl.VERTEX_ATTRIB_ARRAY_TYPE), normalized: A(gl.VERTEX_ATTRIB_ARRAY_NORMALIZED),
          stride: A(gl.VERTEX_ATTRIB_ARRAY_STRIDE), offset: gl.getVertexAttribOffset(loc, gl.VERTEX_ATTRIB_ARRAY_POINTER), divisor: A(gl.VERTEX_ATTRIB_ARRAY_DIVISOR), integer: A(gl.VERTEX_ATTRIB_ARRAY_INTEGER) };
      }
    }
    const elem = kind === 'elements' ? gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING) : null;
    draws.push({ o: cur.o, m: cur.m, grp: cur.grp, prog: e.id, kind, mode, count, type, offset, inst, u, bind, elem, cull: gl.isEnabled(gl.CULL_FACE) ? gl.getParameter(gl.CULL_FACE_MODE) : 0, front: gl.getParameter(gl.FRONT_FACE),
      depthTest: gl.isEnabled(gl.DEPTH_TEST), depthMask: gl.getParameter(gl.DEPTH_WRITEMASK), depthFunc: gl.getParameter(gl.DEPTH_FUNC), blend: gl.isEnabled(gl.BLEND), polyOff: gl.isEnabled(gl.POLYGON_OFFSET_FILL) ? [gl.getParameter(gl.POLYGON_OFFSET_FACTOR), gl.getParameter(gl.POLYGON_OFFSET_UNITS)] : null });
    cur = null;
  };
  const orig = { de: gl.drawElements, da: gl.drawArrays, dei: gl.drawElementsInstanced, dai: gl.drawArraysInstanced };
  gl.drawElements = function (mode, count, type, offset) { onDraw('elements', mode, count, type, offset, 0); return orig.de.apply(this, arguments); };
  gl.drawArrays = function (mode, first, count) { onDraw('arrays', mode, count, 0, first, 0); return orig.da.apply(this, arguments); };
  gl.drawElementsInstanced = function (mode, count, type, offset, n) { onDraw('elements', mode, count, type, offset, n); return orig.dei.apply(this, arguments); };
  gl.drawArraysInstanced = function (mode, first, count, n) { onDraw('arrays', mode, count, 0, first, n); return orig.dai.apply(this, arguments); };
  let shot, clear, info, projection;
  const t0 = performance.now();
  try {
    renderer.render(scene, cam); info = { ...renderer.info.render };
    shot = renderer.domElement.toDataURL('image/png');
    projection = cam.projectionMatrix.toArray();
    clear = { color: renderer.getClearColor(new THREE.Color()).toArray(), alpha: renderer.getClearAlpha(), background: scene.background?.isColor ? scene.background.toArray() : scene.background ? 'texture' : null };
  } finally {
    Object.assign(gl, { drawElements: orig.de, drawArrays: orig.da, drawElementsInstanced: orig.dei, drawArraysInstanced: orig.dai });
    for (const [o, f0] of hooks) o.onBeforeRender = f0;
    for (const m of hidMats.keys()) m.visible = true; for (const o of hidObjs.keys()) o.visible = true;
    renderer.setPixelRatio(was.pr); renderer.setSize(was.size.x, was.size.y, false); cam.aspect = was.aspect; cam.updateProjectionMatrix();
  }
  const renderMs = performance.now() - t0;
  /* 3. out: geometry (one binary per pose, every attribute as it is), meshes, programs, textures */
  const files = [], chunks = []; let off = 0;
  const put = (ta) => { const u8 = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength); const at = off; chunks.push(u8); off += u8.byteLength; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } return at; };
  const bufs = SEEN.bufs, texs = SEEN.texs, meshes = new Map(), outDraws = [], newBufs = [], newTexs = [];
  const bufOut = (b) => {
    if (!b) return null;
    if (bufs.has(b)) return bufs.get(b).id;
    gl.bindBuffer(gl.COPY_READ_BUFFER, b); const n = gl.getBufferParameter(gl.COPY_READ_BUFFER, gl.BUFFER_SIZE), u8 = new Uint8Array(n);
    gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, u8); gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    const e = { id: bufs.size, bin: `${pose.name}.bin`, off: put(u8), bytes: n }; bufs.set(b, e); newBufs.push(e); return e.id;
  };
  const progList = [...progs.values()];
  for (const d of draws) {
    const o = d.o, m = d.m, g = o.geometry;
    if (!meshes.has(o)) {
      const me = { id: meshes.size, name: o.name, path: chain(o).join('/'), matrixWorld: o.matrixWorld.toArray(), instanced: !!o.isInstancedMesh, batched: !!o.isBatchedMesh, renderOrder: o.renderOrder,
        count: o.isInstancedMesh ? o.count : 0, bsphere: g.boundingSphere ? [...g.boundingSphere.center.toArray(), g.boundingSphere.radius] : null,
        instanceBox: o.isInstancedMesh ? (() => { o.computeBoundingSphere?.(); const s = o.boundingSphere; return s ? [...s.center.toArray(), s.radius] : null; })() : null };
      meshes.set(o, me);
    }
    const vao = {}; for (const [k, b] of Object.entries(d.bind)) vao[k] = b.constant ? b : { ...b, buf: bufOut(b.buf) };
    /* samplers: the three.js texture behind the material's uniform of that name (the merged onBeforeCompile uniforms) */
    const mp = renderer.properties.get(m), tu = {};
    for (const [name, v] of Object.entries(d.u)) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || !('unit' in v)) continue;
      /* (the hangar: an array of samplers too, directionalShadowMap[0], and render targets read back (texOut); a street pose as before) */
      const ai = HG && /^(\w+)\[(\d+)\]$/.exec(name), uv = ai ? mp.uniforms?.[ai[1]]?.value?.[+ai[2]] : mp.uniforms?.[name]?.value;
      const t = uv ?? m[name] ?? null;
      if (t && t.isTexture) { if (!texs.has(t)) { const x = await texOut(t, files, texs.size, pose.texPrefix || '', HG && gl, HG && renderer); texs.set(t, x); newTexs.push(x); } tu[name] = texs.get(t).id; } else tu[name] = null;
    }
    const fam = familyOf(renderer, m);
    outDraws.push({ mesh: meshes.get(o).id, prog: d.prog, layer: layerOf(fam), family: fam, material: { type: m.type, name: m.name, side: m.side, transparent: m.transparent, depthWrite: m.depthWrite, depthTest: m.depthTest, alphaTest: m.alphaTest, polygonOffset: m.polygonOffset ? [m.polygonOffsetFactor, m.polygonOffsetUnits] : null, vertexColors: m.vertexColors },
      vao, elem: bufOut(d.elem),
      group: d.grp ? { start: d.grp.start, count: d.grp.count, mi: d.grp.materialIndex } : null, kind: d.kind, mode: d.mode, count: d.count, indexType: d.type, offset: d.offset, inst: d.inst,
      state: { cull: d.cull, front: d.front, depthTest: d.depthTest, depthMask: d.depthMask, depthFunc: d.depthFunc, blend: d.blend, polyOff: d.polyOff }, uniforms: d.u, textures: tu });
  }
  const bin = new Uint8Array(off); { let p = 0; for (const c of chunks) { bin.set(c, p); p += c.byteLength; } }
  files.push({ name: `${pose.name}.bin`, b64: b64(bin) });
  files.push({ name: `${pose.name}_game.png`, b64: shot.split(',')[1] });
  const sun = HG ? HG.env.sun : F.world.sun, hemi = HG ? HG.env.hemi : F.world.hemi;
  const tris = outDraws.reduce((s, d) => s + d.count / 3 * Math.max(1, d.inst), 0);
  return {
    pose, bin: `${pose.name}.bin`, meshNames: HG ? [...keep].map((o) => o.name) : undefined, gameShot: `${pose.name}_game.png`,
    camera: { position: cam.position.toArray(), quaternion: cam.quaternion.toArray(), matrixWorld: cam.matrixWorld.toArray(), matrixWorldInverse: cam.matrixWorldInverse.toArray(), projection, fov: cam.fov, near: cam.near, far: cam.far, aspect: W / H, lookAtWorld: window.__pose?.l },
    canvas: { width: W, height: H, pixelRatio: 1, gamePixelRatio: was.pr, gameSize: was.size.toArray(), antialias: !!gl.getContextAttributes().antialias, samples: gl.getParameter(gl.SAMPLES),
      outputColorSpace: renderer.outputColorSpace, toneMapping: renderer.toneMapping, toneMappingExposure: renderer.toneMappingExposure, sortObjects: renderer.sortObjects,
      renderer: (() => { const x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })() },
    clear, fog: scene.fog ? { type: scene.fog.type, color: scene.fog.color.toArray(), near: scene.fog.near, far: scene.fog.far, density: scene.fog.density } : null,
    light: { sun: sun ? { color: sun.color.toArray(), intensity: sun.intensity, position: sun.position.toArray(), target: sun.target.position.toArray(), castShadow: sun.castShadow } : null, hemi: hemi ? { sky: hemi.color.toArray(), ground: hemi.groundColor.toArray(), intensity: hemi.intensity } : null },
    tier: sky.settings.quality, shadowMapEnabled: renderer.shadowMap.enabled, gameInfo: info, gameRenderMs: renderMs,
    stats: { draws: outDraws.length, triangles: Math.round(tris), meshes: meshes.size, buffers: new Set(outDraws.flatMap((d) => Object.values(d.vao).map((b) => b.buf).concat([d.elem]))).size, newBuffers: newBufs.length, newTextures: newTexs.length, programs: progList.length, textures: texs.size, binMB: +(off / 1e6).toFixed(2), byLayer: Object.fromEntries(Object.keys(LAYERS).map((k) => [k, outDraws.filter((d) => d.layer === k).length])) },
    programs: progList.map(({ id, vs, fs, uniforms, attributes }) => ({ id, vs, fs, uniforms: uniforms.map(({ name, type, size }) => ({ name, type, size })), attributes: attributes.map(({ name, type, size, loc }) => ({ name, type, size, loc })) })),
    textures: newTexs, buffers: newBufs, meshes: [...meshes.values()], draws: outDraws, files,
  };
}
