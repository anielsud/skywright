// Made by gfx/build/warm_manifest.mjs from src/gfx/quality.js, where each of these is explained: don't edit. What each quality has: low, medium, high, ultra.
#pragma once
#include "outputs.h"
namespace quality {
enum { LOW, MEDIUM, HIGH, ULTRA, TIERS };
static const char* const NAME[] = {"low", "medium", "high", "ultra"};
struct Shadows { int on, mapSize, cascades; double far, nearHint, farHint, constantBias, normalBias, splits[3], fillKeep; };
static const Shadows SHADOWS[TIERS] = {{},
  {},
  {1, 2048, 2, 600.0, 20.0, 0.0, 0.002, 1.5, {0.15, 0.0, 0.0}, 0.5},
  {1, 2048, 3, 2000.0, 20.0, 0.0, 0.002, 1.5, {0.0, 0.0, 0.0}, 0.5}};
struct Post { int on, bloom, threshold, add, levels, vignette; double midPoint, roundness, feather; };
static const Post POST[TIERS] = {{},
  {},
  {1, 1, 1, 1, 6, 1, 0.765, 0.5, 0.2},
  {1, 1, 1, 1, 6, 1, 0.765, 0.5, 0.2}};
enum { AO = 1, SHAFTS = 2, SHOCK = 4, SHIMMER = 8 };
static const int SCREEN[TIERS] = {0, 0, 12, 14};
struct Looks { int on; double env, glass; };
static const Looks LOOKS[TIERS] = {{}, {1, 1.0, 1.0}, {1, 1.0, 1.0}, {1, 1.0, 1.0}};
struct Grounds { double pave, hemi, env; };
static const Grounds GROUNDS[TIERS] = {{0.0, 1.0, 1.0}, {1.0, 0.4, 0.5}, {1.0, 0.4, 0.5}, {1.0, 0.4, 0.5}};
static constexpr double NIGHT_SUN = 0.05, BLOOM_K = 1.0, HDR_GAIN = 0.25, PTS_FXAA = 1.5, LOOK_K = 1.8, LOOK_SHEEN = 0.05;
static const unsigned char CASTS[] = {0, // (by layer, a bit a quality: all of it throws a shadow)
  14, 14, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 14, 0, 0, 0, 0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 14, 0, 0, 0, 12, 0, 0, 12, 0, 0, 0, 0, 12, 0, 0, 0, 0, 12, 12, 12, 0, 0, 0, 0, 0};
}
