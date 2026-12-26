// What the road network asks of the page: its own tan and atan2 (their last bit is the engine's, fused multiply-adds in an arm64 build's), and whether a signal's lane in of heading y is of the
// cross street of one of y0 (near: src/netK.js)
#pragma once
#ifdef __wasm__
extern "C" { double m_tan(double x); double m_atan2(double y, double x); int m_near(double y, double y0); }
#else
#include <math.h>
static double m_tan(double x) { return tan(x); } static double m_atan2(double y, double x) { return atan2(y, x); } int m_near(double y, double y0);
#endif
