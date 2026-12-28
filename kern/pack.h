// A job, or its answer, as one block of bytes: what goes between the page and a worker, and what the drawing reads railways from.
// First a pair for each array { where in the block, how many }, then the arrays, each at a multiple of 16.
#pragma once
#include "mem.h"
struct Piece1 { uptr at; i32 bytes, to; }; // (one to copy: from where, to where in the block)
static struct { i32 bytes, n; Piece1 a[33]; i32 head[64]; } PK;
static void packOpen(int pairs) { PK.n = 1; PK.bytes = pairs * 8; PK.a[0] = {(uptr)PK.head, PK.bytes, 0}; memset(PK.head, 0, sizeof PK.head); }
// (n entries of `size` bytes, as slot s)
static void packAdd(int s, const void* p, int n, int size) { if (!n) return; const i32 to = (PK.bytes + 15) & ~15; PK.head[s * 2] = to; PK.head[s * 2 + 1] = n; PK.a[PK.n++] = {(uptr)p, n * size, to}; PK.bytes = to + n * size; }
template <class T> static const T* inBlock(const u8* B, int s) { const i32* h = (const i32*)B + s * 2; return h[1] ? (const T*)(B + h[0]) : 0; }
static inline int countIn(const u8* B, int s) { return ((const i32*)B)[s * 2 + 1]; }
