// What goes about round a flight, drawn (game.cpp): the street's traffic and signals, the birds, the boats, the plane in the circuit and the helicopter, the people about town and what they sit on. What there is
// and how it moves: kern/abroad.h, traffic.h, movers.h, crowd.h; what it looks like: roam.h, throng.h, stood.h. On the website src/gfx/layers/traffic.js, airWater.js, people.js and furniture.js do this.
// G: game.cpp's Game. The people are the World's (townUp, with its other layers), the rest the flight's: put up as it begins, gone with it (Game::parted, by name)
#pragma once
struct Flying;
extern "C" { const double* game_ogGoes(const Flying*); const double* game_gaPeople(); uint8_t* game_gaFigures(); Flying* runFlying(); }
enum { GO_STREET, GO_LIGHTS, GO_MOVERS, GO_GULLS, GO_BOATS, GO_PLANE, GO_HELI, GO_CLOCK }; // (kern/outing.h ogGoes)
template <class G> void townUp(G& g, double soil) {
    game_worldIn(g.home); const bool any = game_gaPeople() != nullptr; game_worldIn(nullptr); if (!any) return;
    g.layer("world.crowd.group", { soil }, g.home, nullptr, [soil] { static double q[16]; memcpy(q, game_gaPeople(), 5 * 8); q[0] = soil; q[3] = double(uintptr_t(game_gaFigures())); return (const double*)q; });
    g.layer("world.crowd.furn", { soil }, g.home); // (High and Ultra)
}
template <class G> void livingUp(G& g, double soil) {
    const double* q = game_ogGoes(runFlying()); if (!q || !q[GO_STREET]) return; const auto up = [&](const char* name, double of, double more = 0) { if (of) g.layer(name, { soil, of, more }, g.home, nullptr, nullptr, false, true); };
    up("traffic.cars", q[GO_STREET]); up("traffic.signals", q[GO_LIGHTS]); up("traffic.birds", q[GO_STREET], q[GO_GULLS]); if (q[GO_BOATS]) up("traffic.boats", q[GO_MOVERS]); if (q[GO_PLANE]) up("traffic.pattern", q[GO_MOVERS]); if (q[GO_HELI]) up("traffic.heli", q[GO_MOVERS]);
}
// a frame: what each is of, the wind, a rig's lamps as lit as they are. -> the streets' clock (kern/ways.h: signals, cars and walkers go by it)
template <class G> double livingNow(G& g, const Frame& f) {
    const double* q = game_ogGoes(runFlying()); game_worldIn(g.home); const double* c = game_gaPeople(); const double folk = c ? c[1] : 0; game_worldIn(nullptr); const double *b = g.wx("windBase"), *u = g.wx("gust"); const double w[4] = { f.t, b[0] + u[0], b[1] + u[1], b[2] + u[2] };
    const auto now = [&](const char* name, double of, double lamps = 0) { Shown* l = g.line(name); if (!l) return; memcpy(l->v, w, sizeof w); l->v[4] = of; if (!lamps) return; const double n[6] = { lamps, f.t, *g.wx("nightK"), double(f.ph), g.mine[1] > 0 ? g.mine[1] : 1, *g.wx("murk") * 0.6 }; memcpy(l->v + 5, n, sizeof n); };
    now("world.crowd.group", folk); now("world.crowd.furn", folk); if (!q) return fmod(f.t, 4140); now("traffic.cars", q[GO_STREET]); now("traffic.signals", q[GO_LIGHTS]); now("traffic.birds", q[GO_STREET]); now("traffic.boats", q[GO_MOVERS]); now("traffic.pattern", q[GO_MOVERS], q[GO_PLANE]); now("traffic.heli", q[GO_MOVERS], q[GO_HELI]);
    return q[GO_CLOCK];
}
