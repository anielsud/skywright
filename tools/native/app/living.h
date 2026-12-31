// What goes about round a flight, drawn (game.cpp): the street's traffic and signals, the birds, the boats, the plane in the circuit and the helicopter, the people about town and what they sit on. What there is
// and how it moves: kern/abroad.h, traffic.h, movers.h, crowd.h; what it looks like: roam.h, throng.h, stood.h. On the website src/gfx/layers/traffic.js, airWater.js, people.js and furniture.js do this.
// And what is knocked down there: a wrecked building's debris, glass, rubble, scorch marks, hollows and its falling top (kern/wreck.h, debris.h).
// And what is laid over the picture: the sun's flare, what a crash or hot air does to it, a rocket's ladder; the ring race's rings; the other players' lamps' beams.
// G: game.cpp's Game. The people are the World's (townUp, with its other layers), the rest the flight's: put up as it begins, gone with it (Game::parted, by name)
#pragma once
struct Flying; struct Screen;
extern "C" { const double* game_ogGoes(const Flying*); const double* game_gaPeople(); uint8_t* game_gaFigures(); Flying* runFlying(); const void* game_ogScreen(Flying*, Screen*, int has, int full, const double* cam, double aspect, double* flare); int game_ogLadder(Flying*, double* o, double w, double h, double pw, double ph, const double* P); const void* game_ogRings(const Flying*); const void* game_ogChute(const Flying*); }
enum { GO_STREET, GO_LIGHTS, GO_MOVERS, GO_GULLS, GO_BOATS, GO_PLANE, GO_HELI, GO_CLOCK, GO_TRAINS }; // (kern/outing.h ogGoes)
template <class G> void townUp(G& g, double soil) {
    g.layer("world.destruct.group", { soil }, g.home, nullptr, nullptr, false, true); game_worldIn(g.home); const bool any = game_gaPeople() != nullptr; game_worldIn(nullptr); if (!any) return;
    g.layer("world.crowd.group", { soil }, g.home, nullptr, [soil] { static double q[16]; memcpy(q, game_gaPeople(), 5 * 8); q[0] = soil; q[3] = double(uintptr_t(game_gaFigures())); return (const double*)q; });
    g.layer("world.crowd.furn", { soil }, g.home); // (High and Ultra)
}
template <class G> void livingUp(G& g, double soil) {
    const double* q = game_ogGoes(runFlying()); if (!q || !q[GO_STREET]) return; const auto up = [&](const char* name, double of, double more = 0) { if (of) g.layer(name, { soil, of, more }, g.home, nullptr, nullptr, false, true); };
    up("traffic.cars", q[GO_STREET]); up("traffic.signals", q[GO_LIGHTS]); up("traffic.trains", q[GO_TRAINS]); up("traffic.birds", q[GO_STREET], q[GO_GULLS]); if (q[GO_BOATS]) up("traffic.boats", q[GO_MOVERS]); if (q[GO_PLANE]) up("traffic.pattern", q[GO_MOVERS]); if (q[GO_HELI]) up("traffic.heli", q[GO_MOVERS]);
}
// a frame: what each is of, the wind, a rig's lamps as lit as they are. -> the streets' clock (kern/ways.h: signals, cars and walkers go by it)
template <class G> double livingNow(G& g, const Frame& f) {
    const double* q = game_ogGoes(runFlying()); game_worldIn(g.home); const double* c = game_gaPeople(); const double folk = c ? c[1] : 0, wreck = double(uintptr_t(game_cvWreck())); game_worldIn(nullptr); const double *b = g.wx("windBase"), *u = g.wx("gust"); const double w[4] = { f.t, b[0] + u[0], b[1] + u[1], b[2] + u[2] };
    const auto now = [&](const char* name, double of, double lamps = 0) { Shown* l = g.line(name); if (!l) return; memcpy(l->v, w, sizeof w); l->v[4] = of; if (!lamps) return; const double n[6] = { lamps, f.t, *g.wx("nightK"), double(f.ph), g.mine[1] > 0 ? g.mine[1] : 1, *g.wx("murk") * 0.6 }; memcpy(l->v + 5, n, sizeof n); };
    now("world.destruct.group", wreck); now("world.crowd.group", folk); now("world.crowd.furn", folk); if (!q) return fmod(f.t, 4140); now("traffic.cars", q[GO_STREET]); now("traffic.signals", q[GO_LIGHTS]); now("traffic.trains", q[GO_TRAINS]); now("traffic.birds", q[GO_STREET]); now("traffic.boats", q[GO_MOVERS]); now("traffic.pattern", q[GO_MOVERS], q[GO_PLANE]); now("traffic.heli", q[GO_MOVERS], q[GO_HELI]);
    return q[GO_CLOCK];
}

// ---- the flight's own, over the picture and in the air: put up with it, gone with it. air: the sky's numbers (Game::A)
template <class G> void laidUp(G& g, double soil, double air) {
    if (const void* q = game_ogChute(runFlying())) g.layer("F.chute", { soil, double(uintptr_t(q)) }, g.home, nullptr, nullptr, true);
    g.layer("post.flare", { air, double(uintptr_t(g.W)) }); g.layer("post.screen", {}, g.home); g.layer("F.ladder", {}, g.home); if (const void* q = game_ogRings(runFlying())) g.layer("F.mission.group", { soil, double(uintptr_t(q)) }, g.home, nullptr, nullptr, true); // (none at a quality that hasn't them)
}
// a frame. C: the camera, its lens and view (show.h Lens: from 6 its lens, from 22 its view); world: where it is; pw, ph: the picture's size, ratio: how many of its pixels to one of the page's; full: the costlier parts of the picture are on
template <class G> void laidNow(G& g, const double* lens, const double* view, const double* world, double pw, double ph, double ratio, bool full, bool posted) {
    Flying* F = runFlying(); if (!F) return; double cam[48]; memcpy(cam, world, 128); memcpy(cam + 16, view, 128); memcpy(cam + 32, lens, 128); auto *s = g.up("post.screen"); double flare[8]; const int has = posted ? int(game_stageIn(g.S)[SCREEN_]) : 0; game_worldIn(g.home); const void* hot = game_ogScreen(F, s ? (Screen*)s->kit : nullptr, has, full, cam, pw / ph, flare);
    if (s) s->line->v[0] = double(uintptr_t(hot)); if (Shown* l = g.line("post.flare")) { l->v[0] = posted; memcpy(l->v + 1, flare, sizeof flare); } if (Shown* l = g.line("F.ladder")) l->on = game_ogLadder(F, l->v, pw / ratio, ph / ratio, pw, ph, lens); game_worldIn(nullptr);
}
// the other players' lamps: a layer for each who has some, by who carries them
static std::string beamsOf(const Figure* f) { return "F.nav@" + std::to_string(uintptr_t(f)); }
template <class G> void beams(G& g, const Figure* own) {
    const std::vector<Figure*>& O = figOthers(own); for (size_t k = g.L.size(); k--;) if (g.L[k].name.compare(0, 6, "F.nav@") == 0 && std::none_of(O.begin(), O.end(), [&](const Figure* f) { return beamsOf(f) == g.L[k].name; })) g.drop(k);
    for (const Figure* f : O) { const double* N = (const double*)figNav(f); if (!N) continue; const std::string is = beamsOf(f); if (!g.up(is.c_str()) && std::none_of(g.due.begin(), g.due.end(), [&](const auto& d) { return d.name == is; })) { const size_t n = g.due.size(); if (g.layer("F.nav", {}, g.home)) g.L.back().name = is; else if (g.due.size() > n) g.due.back().name = is; }
        if (Shown* l = g.line(is.c_str())) { l->v[0] = double(uintptr_t(N)); memcpy(l->v + 1, figRoot(f), 128); l->on = N[1] != 0; } }
}
