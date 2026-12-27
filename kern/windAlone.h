// The wind tunnel opened, run and shut where there is no JavaScript to do it (tools/native/app/run.cpp). On the website src/windTunnel.js, tunnelK.js and tunnelFlow.js do this, for the vehicle and its figure are objects there. The sums, the
// smoke, the gauges and what the page is told are the same: tunnelRun.h, flow.h, border/tunnel.h. The vehicle is the design on the hangar's bench, a block of numbers of its own to be blown at.
//   waOpen    opened: tier: how much smoke, and how long a frame may trace it. 0: nothing on the bench
//   waFrame   a frame: dt s on, aspect: the picture's
//   waReady   its opening screen may go
//   waAt      for who draws it: 0 the camera (x, y, z, which way it's turned), 1 where the model hangs (16 numbers), 2 the smoke (kern/setup.h tunnel_set), 3 what of the room moves (shed.h RoomMoves), 4, 5 the block it's blown at by, and how many of each, 6 which part of the design each of its parts is
//   waEnd     shut, all of it given back
#pragma once
namespace game {
struct WindAlone {
  static constexpr double Y0 = 5, BOX[6] = {-8, 8, 0, 10, -11, 17}; // (src/tunnelScene.js: how high the model's middle hangs; the test section, where the rake is and where the smoke ends)
  border::Border* B; TunRun* R; Flow* flow; double* d; i32 *n, *who; double budget, root[16]; int air;
  bool open(border::Border* b, int tier) {
    using namespace bench; const auto& D = bench::B.P; if (!D.n) return false; B = b; const int k = tier < 0 ? 0 : tier > 3 ? 3 : tier; static const int LINES[4][4] = {{7, 4, 4, 64}, {9, 5, 6, 88}, {11, 6, 8, 104}, {13, 7, 10, 120}}; static const double MS[4] = {2.5, 3.5, 5, 6};
    AtHome x; budget = MS[k]; R = tunNew(); auto& T = R->d; air = (int)T.air; const made::Made* M = made::made(D.p, D.n, 2 - air); /* (the tunnel's airs: Simulator, Pilot, Arcade; made.h's the other way round) */ const int np = M->n[0], all = 32 + M->rows * 8 + np * 4; char* m = (char*)halloc((u32)all); memcpy(m, M->n, 24); memset(m + 24, 0, 8); memcpy(m + 32, M->d, (u32)M->rows * 8); who = (i32*)(m + 32 + M->rows * 8); memcpy(who, M->d + M->rows, np * 4); n = (i32*)m; d = (double*)(m + 32);
    const i32* row = (const i32*)(M->d + M->rows); const bench::Look& L = *look(D.p, D.n, bench::B.upright); Vehicle A = vehicleAt(d, n); Head& h = A.h; h.trim = 0; h.gearDown = h.gearT = 1; T.car = L.car != 0; T.heli = L.heli != 0; T.wingArea = L.wingArea; T.finArea = L.finArea; T.stall = L.stall; T.radius = h.radius; T.span = 0; R->act(TunRun::O_SETUP, 0, 0, 0); R->act(TunRun::O_SAY, 0, 0, 0);
    // the smoke: what it goes round: its strips, everything that lifts nothing and is no wheel as a box, its hull's points (src/tunnelFlow.js setModel)
    flow = flowNew(LINES[k][0], LINES[k][1], LINES[k][2], LINES[k][3], BOX); Vec<double> body = {}, strip = {}; const auto add = [](Vec<double>& V, V3 v) { V.push(v.x); V.push(v.y); V.push(v.z); }; bool flaps = false;
    for (int i = 0; i < np; i++) {
      const bench::Part& p = D.p[row[i]]; const Fact& f = *factOf(p.id); const M34 P = placeOf(p), O = linear(p.q, {0, 0, 0}, {1, 1, 1}); flaps |= f.flaps != 0;
      if (f.wing == 0 && (int)made::GISTS[p.id].drag != made::D_GEAR) { const double* b = f.box; add(body, craft::on(P, V3{b[0] + b[3], b[1] + b[4], b[2] + b[5]} * 0.5)); add(body, along(O, {1, 0, 0})); add(body, along(O, {0, 1, 0})); add(body, along(O, {0, 0, 1})); add(body, V(A.P[i], s) * 0.5); }
      for (int j = 0; j < (int)f.surfs; j++) { const game::Surf& s = A.S[(int)A.P[i].s0 + j]; add(strip, V(s, p)); add(strip, V(s, n)); add(strip, V(s, f)); add(strip, V(s, s)); strip.push(s.area); strip.push(sized(FACES[(int)f.surf + j], p.size).chord); strip.push(f.kind() == CAT_WING); }
    }
    const double s = 1 / T.scaleN; flow->model(body.p, body.n / 15, strip.p, strip.n / 15, &A.H[0].x, A.nh, V(h, com), s, {0, Y0, 0}); T.span = flow->span; R->act(TunRun::O_CAMERA, Y0, 0, 0);
    { static const char* const TIER[4] = {"low", "medium", "high", "ultra"}; char* t = anew<char>(400); Json j; j.start(t, 400); j.open(); j.key("track"); j.open(); j.s("quality", TIER[k]); j.close(); j.close(); wnOpen(B, R, t, flaps, h.mass); } // (its name and what kind it is: the page knows, src/main.js)
    steer(); { Vehicle F = fresh(d, n); Flight f(F); R->d.events = 0; R->physics(f, 0); } if (flow->tick(0, T.V)) while (flow->more()); hang(); return true;
  }
  void steer() { Head& h = *(Head*)d; const auto& T = R->d; h.pitch = T.elev; h.roll = T.ail; h.yaw = T.rud; h.flaps = T.flaps; if ((int)T.air != air) made::real(h, 2 - (air = (int)T.air)); R->d.span = flow->span; }
  // on its sting: turned about its middle, which hangs where the air is worked out for
  void hang() { const Head& h = *(const Head*)d; const Qt q = {R->d.q[0], R->d.q[1], R->d.q[2], R->d.q[3]}; const double s = 1 / R->d.scaleN; const V3 p = rot(V(h, com) * -s, q) + V3{0, Y0, 0}; for (int k = 0; k < 3; k++) { put(root + k * 4, rot(V3{k == 0 ? s : 0, k == 1 ? s : 0, k == 2 ? s : 0}, q)); root[k * 4 + 3] = 0; } put(root + 12, p); root[15] = 1; }
  void frame(double dt, double aspect) { AtHome x; areset(); R->d.aspect = aspect; steer(); wnFrame(B, R, d, n, flow, dt, p_clock(), budget); hang(); Vehicle A = vehicleAt(d, n); for (int k = 0; k < A.ne; k++) if ((int)A.En[k].type == 0) A.En[k].rpm = R->d.rpm; A.h.mach = R->d.mach; } // (propellers windmill)
  void end() { wnShut(B); flowEnd(flow); tunFree(R); hfree(n); }
};
}
EX(waOpen) game::WindAlone* waOpen(border::Border* B, int tier) { AtHome x; areset(); game::WindAlone* W = (game::WindAlone*)halloc(sizeof(game::WindAlone)); memset((void*)W, 0, sizeof *W); if (W->open(B, tier)) return W; hfree(W); return 0; }
EX(waFrame) void waFrame(game::WindAlone* W, double dt, double aspect) { W->frame(dt, aspect); }
EX(waReady) void waReady(game::WindAlone* W) { wnReady(W->B); }
EX(waAt) void* waAt(game::WindAlone* W, int what) { switch (what) { case 0: return W->R->d.camPos; case 1: return W->root; case 2: return W->flow; case 3: return tunMovers(W->R); case 4: return W->d; case 5: return W->n; case 6: return W->who; } return 0; }
// for the tests: its speed, angle, lift and drag (kg), where it stalls, how many lines of smoke
EX(waSays) const double* waSays(const game::WindAlone* W) { static double o[6]; const auto& d = W->R->d; o[0] = d.V; o[1] = d.aoa; o[2] = d.L; o[3] = d.D; o[4] = d.stallAt; o[5] = W->flow->active; return o; }
EX(waEnd) void waEnd(game::WindAlone* W) { W->end(); hfree(W); }
