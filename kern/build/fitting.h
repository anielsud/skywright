// What makes one machine of a vehicle's parts, on its tree: the parts and their meshes given to the fitter (kern/fit.h) where they lie, and what it made put on: fillets,
// pylons, canopy sills and wells, landing gear on its way to the skin, doors, aerials, exhausts, fenders, a car's axles and links, feet.
#pragma once
#include "build/inside.h"
#include "build/rig.h"
namespace build {
static const double *TANDW = 0, *TANDH = 0; static int nTand = 0; // (the tandem canopy's width and height along it, [z, that])
static bool named(int paint, int shop, int name) { const Asked& a = AK.p[paint]; return a.shop == shop && a.name == name; }
static void fitPart(const Vehicle& V, int k, bool quick, const u8* riveted, Vec<i32>& given, fit::Part& q) {
  memset(&q, 0, sizeof q); q.parent = -1; q.id = -1; const Prt& p = V.P.p[k]; const int o = p.first; if (o < 0) return; const Def& d = *defOf(p.word); const Pod* pod = podOf(p.word); q.W = frameOf(V.N.p[o].W); q.pos = {p.pos[0], p.pos[1], p.pos[2]}; memcpy(q.q, p.q, 32); memcpy(q.scale, p.scale, 24); q.lin = p.lin; q.parent = p.parent; q.colour = p.colour; q.id = p.word;
  i32 f = fit::VALID | (p.seated ? fit::SEATED : 0) | (p.mirror ? fit::MIRROR : 0) | (p.tubs ? fit::TUBBED : 0) | (bodyish(d) ? fit::BODYISH : 0); int leg = 0; const auto is = [&](bool on, i32 b) { if (on) f |= b; };
  if (d.wing) wingNumbers(d, q.w); if (pod) { const double a[8] = {pod->r, pod->z0, pod->z1, pod->aft, pod->soot, pod->ex[0], pod->ex[1], pod->ex[2]}; memcpy(q.pod, a, 64); }
  Told g = told(V, o, T_GEAR_LEG), st = told(V, o, T_STRUT_LEGS); const bool legged = g && g.there(), posts = st && st.there(); bool skid = false;
  if (legged && d.kind() != C_CAR) { g.there(); for (int i = 0; i < 3; i++) { const double x = g.n(); q.g[i] = x == x ? x : 0; } leg = fit::LEG; if (g.there()) leg |= fit::FAIRED; if (g.there()) leg |= fit::BOGIE; if (g.there()) leg |= fit::STEERS; if (g.there()) leg |= fit::TAILWHEEL; }
  if (d.gear) { q.g[3] = d.r == d.r ? d.r : 0; q.g[4] = d.len == d.len ? d.len : 0; } if (posts) { int n; const double* z = list(st, n); q.st[0] = st.n(); q.st[1] = z[0]; q.st[2] = z[1]; q.st[3] = st.n(); q.st[4] = st.n(); skid = st.i() == W_SKID; }
  BodyT b; if (bodyTold(V, o, b)) { const double a[5] = {b.sx, b.sy, d.rampZ0 == d.rampZ0 ? d.rampZ0 : 0, d.rampZ1 == d.rampZ1 ? d.rampZ1 : 0, d.rampDoor}; memcpy(q.body, a, 40); q.prof = b.prof; q.nProf = b.np / 2; q.rise = riseIn(b.rise, b.nr); }
  CornerT c; if (cornerTold(V, o, c)) { q.c[0] = c.r; q.c[1] = c.w; q.c[2] = c.len; q.c[3] = c.arm; q.c[4] = c.steer; const Nod& s = V.N.p[c.strut]; double L[16]; turnedBy(s.p, s.q, s.s, L); q.S = frameOf(L); f |= fit::CORNER; }
  Told e = told(V, o, T_EXHAUST); if (e && e.there()) { int n; points(e, n); q.ex = e.n(); f |= fit::EXHAUSTED; }
  if (d.kind() == C_ROTOR) for (int i = o + 1; i < V.N.n && V.N.p[i].part == k; i++) { const Nod& a = V.N.p[i]; if (a.up != o || a.how & OFF || a.kind != K_MESH || a.shape < 0) continue; const int s = V.S.p[a.shape].stored; if (s < 0 || F.S[s].round < 0 || F.S[s].kind != W_CYLINDER_GEOMETRY || !named(a.paint, 0, W_STEEL)) continue; q.mast = F.Q[F.S[s].round + 1]; break; }
  const int hubs = nodeTold(V, o, T_WHEELS_FIXED); if (hubs >= 0) { q.H = frameOf(V.N.p[hubs].W); f |= fit::HUBBED; }
  Told t = told(V, o, T_FIT); const int nf = t ? t.i() : 0; if (nf > 0) { double* a = anew<double>(nf * 7); q.fits = a; q.nFits = nf; for (int i = 0; i < nf; i++, a += 7) { t.there(); a[0] = t.i() == W_SEAT; memcpy(a + 2, t.run(3), 24); a[5] = t.n(); a[6] = t.n(); a[1] = t.there(); } }
  Told w = told(V, o, T_FEET); const int nw = w ? w.i() : 0; if (nw > 0) { double* a = anew<double>(nw * 12); q.feet = a; q.nFeet = nw; for (int i = 0; i < nw; i++, a += 12) { w.there(); memcpy(a, w.run(6), 48); a[6] = w.n(); a[11] = w.i() == W_SQ; const int m = paintStored(w.i(), p.colour); int at = -1; for (int j = 0; j < given.n; j++) if (given[j] == m) at = j; if (at < 0) { at = given.n; given.push(m); } a[9] = at; const int on = w.i(); a[10] = on == W_SELF ? 2 : on == W_BODY ? 1 : 0; const double reach = w.n(), back = w.n(); a[7] = back == back ? back : 0.3; a[8] = reach == reach ? reach : 1.2; } }
  Space s; if (!quick && (nf > 0 || riveted[k]) && spaceOf(V, k, s)) { double* a = anew<double>(8 + s.I.n); memcpy(a, s.I.bx, 48); a[6] = s.I.margin; a[7] = s.I.slack; memcpy(a + 8, s.I.d, s.I.n * 8); q.in = a; q.nIn = 8 + s.I.n; q.wide = s.wide; }
  is(d.kind() == C_FUSELAGE, fit::FUSELAGE); is(d.wing, fit::WINGED); is(d.kind() == C_WING, fit::MAIN); is(d.gear, fit::GEARED); is(d.kind() == C_ROTOR, fit::ROTOR); is(d.kind() == C_ENGINE || p.word == W_X_TANK || p.word == W_X_RCS || p.word == W_X_SMOKE, fit::MOUNTED); is(d.kind() == C_CAR, fit::CAR); is(d.allMoving, fit::ALLMOVING); is(d.mudFlaps, fit::FLAPS); is(d.solidAxle, fit::SOLIDAXLE); is(!!told(V, o, T_BIKE_WHEEL), fit::BIKEWHEEL); is(p.word == W_FUS_FIGHTER, fit::FIGHTERBODY); is(p.word == W_FUS_AIRLINER, fit::AIRLINER); is(p.word == W_FUS_BOOM, fit::BOOM); q.f = f;
  if (d.gear) q.gear = leg | (d.retract ? fit::RETRACTS : 0) | (d.wheels ? fit::FOURWHEEL : 0) | (d.steer ? fit::NOSEFOLD : 0) | (d.floats ? fit::FLOATS : 0) | (posts ? fit::STRUTTED : 0) | (skid ? fit::SKID : 0);
  q.canopy = p.word == W_CK_BUBBLE ? fit::C_BUBBLE : p.word == W_CK_OPEN ? fit::C_OPEN : p.word == W_CK_FIGHTER ? fit::C_FIGHTER : p.word == W_CK_TANDEM ? fit::C_TANDEM : 0;
}
// the hinged surfaces a part says it has, slats and spoilers: f(its node, which tag), the part itself saying it or the first thing on it
template <class Fn> static void hinged(const Vehicle& V, int o, Fn f) {
  for (int h = 0; h < 2; h++) { const int i = o + h; if (i >= V.N.n || (h && V.N.p[i].up != o)) break;
    if (Told t = told(V, i, T_CONTROLS)) for (int c = t.i(); c > 0; c--) { t.there(); f(nodeOf(V, i, t.n()), T_CONTROLS); t.run(3 + 16); for (int s = t.i(); s > 0; s--) if (t.there()) t.run(4); }
    if (Told t = told(V, i, T_SLATS)) for (int c = t.i(); c > 0; c--) { t.there(); f(nodeOf(V, i, t.n()), T_SLATS); t.run(1); } if (Told t = told(V, i, T_SPOILERS)) for (int c = t.i(); c > 0; c--) { t.there(); f(nodeOf(V, i, t.n()), T_SPOILERS); } }
}
// a leg's own meshes: what's in the groups it says it's made into (its wheels are groups of their own), or a float's posts
template <class Fn> static void legMeshes(const Vehicle& V, int o, Fn f) {
  if (Told g = told(V, o, T_GEAR_LEG)) if (g.there()) { if (g.there()) g.run(7); const int n = g.i(); for (int k = 0; k < n; k++) { const double w = g.n(); if (w < 0) continue; const int up = nodeOf(V, o, w); for (int i = up + 1; i < V.N.n; i++) if (V.N.p[i].up == up && V.N.p[i].kind != K_GROUP && !(V.N.p[i].how & OFF)) f(i); } }
  if (told(V, o, T_STRUT_LEGS)) { const int up = nodeTold(V, o, T_STRUT_GROUP); if (up >= 0) each(V, up, [&](int i) { if (i != up) f(i); }); }
}
enum : i32 { N_SKIP = 1, N_MOVES = 2, N_WHEEL = 4, N_OLDPIPE = 8, N_OLDLEG = 16, N_HIDDEN = 32 };
static void fitMeshes(const Vehicle& V, Vec<fit::In>& M, Vec<i32>& of, Vec<i32>& listed) {
  const int n = V.N.n; u8* is = azero<u8>(n + 1); const float** more = azero<const float*>(V.S.n + 1); i32* sizes = azero<i32>(V.S.n + 1);
  for (int k = 0; k < V.P.n; k++) { const int o = V.P.p[k].first; if (o < 0) continue; const Def& d = *defOf(V.P.p[k].word); const bool body = bodyish(d), stands = !d.gear && d.kind() != C_ROTOR; const auto all = [&](int top, u8 b) { each(V, top, [&](int i) { is[i] |= b; }); };
    all(nodeTold(V, o, T_PROP), N_SKIP); all(nodeTold(V, o, T_FAN), N_SKIP); all(nodeTold(V, o, T_FLAME), N_SKIP); all(nodeTold(V, o, T_FLAME_CORE), N_SKIP); hinged(V, o, [&](int i, int) { all(i, N_MOVES); }); all(nodeTold(V, o, T_WHEELS), N_WHEEL); legMeshes(V, o, [&](int i) { is[i] |= N_OLDLEG; });
    for (int i = o + 1; i < n; i++) if (V.N.p[i].up == o && told(V, i, T_ROUTE)) { all(i, N_OLDPIPE); break; }
    each(V, o, [&](int i) { const Nod& a = V.N.p[i]; if (!(a.how & SEEN) || (a.up >= 0 && is[a.up] & N_HIDDEN)) is[i] |= N_HIDDEN; if (!mesh(a)) return; const Shp& s = V.S.p[a.shape]; const u8 w = is[i]; const bool shown = !(w & N_HIDDEN), seen = a.how & SEEN, skip = w & N_SKIP, see = clear(a), rays = !(a.yes & Y_IS_DISC) && !adds(a), near = a.yes & Y_NEAR, solid = rays && !skip && !see && !(a.yes & (Y_COSMETIC | Y_NEAR)) && !(a.how & JOINT);
      i32 f = 0; const auto say = [&](bool on, i32 b) { if (on) f |= b; }; say(solid, fit::SOLID); say(rays && seen && see, fit::GLASSY); say(rays && stands && shown && !skip && !near && !see, fit::STANDS); say(w & N_MOVES, fit::MOVES); say(near, fit::NEARBY); say(a.how & JOINT, fit::JOINT); say(rays && seen && !see && !skip, fit::OPAQUE); say(a.paint != HUD && coat(a.paint).side == FRONT, fit::ONESIDED); say(a.yes & Y_FOOT_TARGET, fit::FOOTING); say(rays && seen && !near, fit::HOLDS); say(w & N_OLDPIPE, fit::OLDPIPE); say(w & N_WHEEL, fit::WHEELY); say(w & N_OLDLEG, fit::OLDLEG);
      fit::In m; memset(&m, 0, sizeof m); m.W = frameOf(a.W); m.part = k; m.f = f; m.nv = s.nv; m.P = (const float*)s.a[S_POS]; m.uv1 = -1; m.iw = s.ix ? s.w : 4; int lists = 0; if (s.ix && f & (fit::SOLID | fit::GLASSY | fit::STANDS | fit::OPAQUE | fit::FOOTING | fit::HOLDS)) { m.ix = s.ix; m.ni = s.ni; }
      if (body && solid && s.a[S_NOR]) { lists = listsOf(s); if (!more[a.shape]) more[a.shape] = woven(s, lists, sizes[a.shape]); m.N = (const float*)s.a[S_NOR]; m.more = more[a.shape]; m.size = sizes[a.shape]; if (s.a[S_UV1]) m.uv1 = s.a[S_UV] ? 2 : 0; }
      M.push(m); of.push(i); listed.push(lists); }); }
}
// a leg's wheels turned upright, whatever angle the part was put on at: the turn that undoes its own (mirrored: the mirror image of one that does). The spin comes first (kern/craft.h)
static void standUp(Vehicle& V, int k) {
  Prt& p = V.P.p[k]; const int o = p.first; Told g = told(V, o, T_GEAR_LEG); g.there(); g.there(); g.n(); const double r = g.n(), w0 = g.n(), w = w0 > 0 ? w0 : r * 0.6; g.there(); const bool bogie = g.there(); const int wheels = nodeTold(V, o, T_WHEELS); if (wheels < 0) return;
  const double q[4] = {-p.q[0], p.mirror ? p.q[1] : -p.q[1], p.mirror ? p.q[2] : -p.q[2], p.q[3]}; int c = 0;
  if (!bogie) { const Frame M = fig::frameOf(q, {0, 0, 0}); const double m31 = clampd(M.x.z, -1, 1), y = fasin(-m31), z = ab(m31) < 0.9999999 ? jatan2(M.x.y, M.x.x) : jatan2(-M.y.x, M.y.y), s2 = fsin(y / 2), c2 = fcos(y / 2), s3 = fsin(z / 2), c3 = fcos(z / 2); p.stand[0] = y; p.stand[1] = z; for (int i = wheels + 1; i < V.N.n; i++) if (V.N.p[i].up == wheels && V.N.p[i].kind == K_GROUP) { double* t = V.N.p[i].q; t[0] = -s2 * s3; t[1] = s2 * c3; t[2] = c2 * s3; t[3] = c2 * c3; break; } }
  else for (int i = wheels + 1; i < V.N.n; i++) { Nod& a = V.N.p[i]; if (a.up != wheels || a.kind != K_GROUP) continue; const V3 at = turn(fig::frameOf(q, {0, 0, 0}), V3{(c & 1 ? 1 : -1) * w * 0.75, 0, (c & 2 ? 1 : -1) * r * 1.2}); a.p[0] = at.x; a.p[1] = at.y; a.p[2] = at.z; memcpy(a.q, q, 32); c++; }
}
static int fitPaint(int mat, int colour, const Vec<i32>& given) { return mat >= fit::GIVEN ? given.p[mat - fit::GIVEN] : paintKit(mat, colour); }
// a position light: its lens shows the colour of its side (red left, green right, white in the middle, as its bulb does in flight), its teardrop head turned to face the
// airflow, flat on the skin it's on, however the part was turned
static void navLight(Vehicle& V, int o) {
  const int head = nodeTold(V, o, T_NAV_HEAD), lens = nodeTold(V, o, T_NAV_LENS_OF), bulb = nodeTold(V, o, T_BULB); if (head < 0) return; const Frame W = frameOf(V.N.p[o].W); static const double SIDES[3][3] = {{1, 0.014443843596092545, 0.014443843596092545}, {1, 1, 1}, {0.014443843596092545, 1, 0.05126945837404324}}; const double* c = SIDES[W.t.x < -0.5 ? 0 : W.t.x > 0.5 ? 2 : 1];
  if (lens >= 0) { const int k = paintFrom(V.N.p[lens].paint, true); memcpy(C.p[k].c, c, 24); memcpy(C.p[k].glow, c, 24); V.N.p[lens].paint = k; } if (bulb >= 0) { const int k = paintFrom(V.N.p[bulb].paint, true); for (int i = 0; i < 3; i++) C.p[k].c[i] = c[i] * 6; V.N.p[bulb].paint = k; }
  const V3 f = turn(undo(W), {0, 0, -1}); if (f.x * f.x + f.z * f.z > 1e-4 * dot(f, f)) { const double a = jatan2(-f.x, -f.z) / 2; double* q = V.N.p[head].q; q[0] = q[2] = 0; q[1] = fsin(a); q[3] = fcos(a); placeAll(V, head); }
}
static void fitted(Vehicle& V, bool quick, bool full) {
  const int n = V.P.n; for (int k = 0; k < n; k++) { const int o = V.P.p[k].first; if (o >= 0 && told(V, o, T_CORNER)) for (int i = o + 1; i < V.N.n; i++) if (V.N.p[i].up == o && V.N.p[i].yes & Y_RIG_FALLBACK) V.N.p[i].how |= OFF; }
  u8* riveted = azero<u8>(n + 1); const int nr = full ? V.R.n / 7 : 0; for (int i = 0; i < nr; i++) riveted[(int)V.R.p[i * 7]] = 1; Vec<i32> given, of, lists; Vec<fit::In> M; fit::Part* P = anew<fit::Part>(n + 1); for (int k = 0; k < n; k++) fitPart(V, k, quick, riveted, given, P[k]); fitMeshes(V, M, of, lists);
  const double root[12] = {1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0}; const Out& R = *assemble(P, n, M.p, M.n, root, V.R.p, nr, TANDW, TANDH, nTand, full, quick);
  const CutOut* C = (const CutOut*)R.cuts; for (int i = 0; i < R.nc; i++) { const CutOut& c = C[i]; const int s = shapeFrom(V, (const float*)c.P, (const float*)c.N, (const float*)c.more, (const u32*)c.ix, c.nv, c.ni, lists[c.mesh]); V.N.p[of[c.mesh]].shape = s; }
  const double* L = (const double*)R.log; V.T.n = 0; for (int i = 0; i < R.nl; i++) V.T.add() = L[i]; i32 *door = anew<i32>(n + 1), *pipes = anew<i32>(n + 1); memset(door, 0xff, n * 4); memset(pipes, 0xff, n * 4); Vec<i32> axles; const auto v3 = [](const double* a) { return V3{a[0], a[1], a[2]}; };
  for (int at = 0; at < R.nl; at += (int)L[at + 1] + 2) { const double* a = L + at + 2; const int k = (int)a[0];
    switch ((int)L[at]) {
      case fit::T_ROUTE: { const int o = partTop(V, k); legMeshes(V, o, [&](int i) { V.N.p[i].how |= OFF; }); if (!told(V, o, T_STRUT_LEGS)) standUp(V, k); break; }
      case fit::T_DOORS: { DoorR& d = V.D.add(); door[k] = V.D.n - 1; d.part = k; d.well = -1; for (int h = 0; h < 2; h++) { const double* q = a + 1 + h * 7; const int g = groupOn(V, partTop(V, k)); V.N.p[g].kind = K_OBJECT; memcpy(V.N.p[g].p, q, 24); d.node[h] = g; memcpy(d.axis[h], q + 3, 24); d.sign[h] = q[6]; } break; }
      case fit::T_PIPES: { const int o = partTop(V, k); for (int i = o + 1; i < V.N.n; i++) if (V.N.p[i].up == o && told(V, i, T_ROUTE)) { V.N.p[i].how |= OFF; break; } if (a[1] >= 0) pipes[k] = groupOn(V, o); break; }
      case fit::T_AXLE: { const int x = nodeFree(V, K_OBJECT), b = (int)a[1]; while (axles.n <= k) axles.push(-1); axles[k] = x; placeAll(V); const Frame T = fig::frameOf(V.P.p[b].q, {0, 0, 0}); const int A = hub(V, (int)a[2]), B = hub(V, (int)a[3]); axleOn(V, x, A, B, T.y); break; }
      case fit::T_CORNER: { placeAll(V); CornerT c; const int o = partTop(V, k); if (!cornerTold(V, o, c)) break; const int ax = (int)a[1]; cornerLinks(V, o, c, ax >= 0 ? pinOn(V, axles[ax], v3(a + 2)) : -1, fit::sizeOf(frameOf(V.N.p[o].W))); break; }
      case fit::T_LINK: { placeAll(V); const auto pin = [&](const double* q) { const int j = (int)q[1], node = q[0] == 0 ? partTop(V, j) : q[0] == 1 ? nodeTold(V, partTop(V, j), T_WHEELS_FIXED) : axles[j]; return pinOn(V, node, v3(q + 2), q[5] != 0); }; const int A = pin(a), B = pin(a + 6); linkOn(V, A, B, ROD, paintKit((int)a[12]), a[13], a[14]); break; }
      case fit::T_TUB: { const int m = (int)a[1]; V3* q = anew<V3>(m * 3); for (int i = 0; i < m * 3; i++) q[i] = v3(a + 2 + i * 3); tubSaid(V, k, q, m); each(V, partTop(V, k), [&](int i) { if (V.N.p[i].yes & Y_OWN_TUB) V.N.p[i].how &= ~SEEN; }); break; }
    } }
  const RunOut* Q = (const RunOut*)R.runs; for (int i = 0; i < R.nr; i++) { const RunOut& r = Q[i]; const int s = shapeOf(V, (const float*)r.P, (const float*)r.N, (const float*)r.uv, (const float*)r.uv1, (const u32*)r.ix, r.nv, r.ni), o = r.part >= 0 ? partTop(V, r.part) : -1; const bool lamp = r.mat == fit::LAMP; int up = o;
    if (r.group >= fit::G_AXLE) up = axles[r.group - fit::G_AXLE]; else if (r.group == fit::G_LEG) { Told g = told(V, o, T_GEAR_LEG); if (g && g.there()) { if (g.there()) g.run(7); g.i(); up = nodeOf(V, o, g.n()); } else up = nodeTold(V, o, T_STRUT_GROUP); } else if (r.group == fit::G_FIXED) up = nodeTold(V, o, T_WHEELS_FIXED); else if (r.group == fit::G_WHEELS) up = nodeTold(V, o, T_WHEELS); else if (r.group == fit::G_DOOR || r.group == fit::G_DOOR2) up = V.D.p[door[r.part]].node[r.group == fit::G_DOOR2]; else if (r.group == fit::G_PIPE) up = pipes[r.part];
    const int m = meshOn(V, up, s, fitPaint(r.mat, r.colour, given), (r.f & fit::P_SHADE ? SHADOWS : 0) | (lamp ? 0 : SHADED) | (r.f & fit::P_JOINT ? JOINT : 0), (r.f & fit::P_NEAR ? Y_NEAR : 0) | (r.f & fit::P_JOINT ? Y_COSMETIC : 0) | (lamp ? Y_PLANE_LIGHT | Y_COSMETIC : 0)); if (r.group == fit::G_WELL && door[r.part] >= 0) V.D.p[door[r.part]].well = m; }
  for (int i = 0; i < V.D.n; i++) doorsAt(V, V.D.p[i], 1); placeAll(V); for (int k = 0; k < n; k++) if (V.P.p[k].first >= 0) navLight(V, V.P.p[k].first);
}
}
EX(tandemGiven) void tandemGiven(const double* w, const double* h, int n) { build::TANDW = (const double*)build::kept(w, n * 16); build::TANDH = (const double*)build::kept(h, n * 16); build::nTand = n; }
// the second: everything that joins the parts up or stands on them
EX(vehicleFit) void vehicleFit(build::Vehicle* V, int quick, int full) { build::fitted(*V, quick, full); }
