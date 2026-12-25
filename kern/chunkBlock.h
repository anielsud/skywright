// What is drawn of one chunk of the baked layout, at one level, as one block of bytes (made by layoutPack.h in a worker, read by streets.h, chunks.h and waters.h where it lies): a pair
// { where in the block, how many } a slot, then the arrays, each at a multiple of 16 (roads.h packOpen). An array that isn't there: 0, 0.
//   the surface       its corners, triangles (32-bit), its groups (a material's triangles, in squares), the squares one group after another, its box
//   three parts       the carriageway, the pavements, the tracks: PT_*, from CB_PARTS on, CB_PART slots each. PT_INFO: how many squares in each of four runs (near and far of the triangles that
//                     read their records, of the others: near 0, near 1, far 0, far 1), whether its long triangles are cut near the camera, whether its corners' numbers are 32-bit, its table's size
//   the water         its corners, the ground's depth under each, its triangles
//   the four sides    (west, east, south, north) the mesh's points on each in order: a skirt hangs from them
//   walls, railways   last: the page keeps CB_INFO's first so many bytes of the block, and hands these over apart (chunks.h works); bed, deck, tube, sleepers, steel, as lining.h has them
#pragma once
enum { CB_INFO, CB_POS, CB_NRM, CB_ANG, CB_IX, CB_GROUPS, CB_SQUARES, CB_BOX, CB_PARTS = 8, CB_PART = 12, CB_WATER = 44, CB_SIDES = 48, CB_WALL = 52, CB_RAILS = 56, CB_PIERS = 71, CB_SLOTS = 72 };
enum { PT_POS, PT_NRM, PT_A0, PT_A1, PT_A2, PT_IX, PT_SQUARES, PT_INFO, PT_BOX, PT_TABLE };
enum { IN_KEPT, IN_WATER, IN_WALL, IN_RAILS }; // (CB_INFO: how many of its bytes are kept; whether the water's, the walls' and each railway's corners' numbers are 32-bit)
struct Square { i32 from, count; float b[6]; i32 x, z; }; // (a run of triangles over one square of the ground: its box, which square)
struct Group { i32 from, count, of, n; }; // (of: which material; n: its squares)
struct Brink { float along, y, n[3]; }; // (a point of a side: how far along, how high, the ground's normal)
