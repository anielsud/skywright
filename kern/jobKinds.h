// The door to the stream workers' jobs (kern/jobs.cpp jobRun does them, kern/queue.h says who does which and when): what kinds of job there are, how one ends, what one
// may ask for. In numbers only: the page's side (src/jobsK.js) has the same lists, in the same order.
#pragma once
enum JobKind { // (what each takes and gives: jobs.cpp, beside the code that does it)
  JOB_GROUND, /* what the worker stands on: put in, changed, let go of. In order with the rest; answers nothing */
  JOB_CHUNK, /* a chunk of the baked layout meshed */
  JOB_SQUARE, /* a file of the new ground opened: its ground near or far, its ways, its parts */
  JOB_NET, JOB_TILE, JOB_RAIL, /* the roads: the network's junctions, a road tile, a square's railways */
  JOB_WOODS, JOB_CELLS, JOB_TUFTS, /* what grows: the place (answers nothing), cells of trees, cells of grass */
  JOB_CITY, JOB_LOW, JOB_TALL, JOB_FAR, JOB_RELIEF, /* New York: the city (answers nothing), a low tile, a tall group, far copies, relief */
  JOB_KINDS
};
enum JobEnd { // (every one but the first says why, in words)
  JOB_DONE,
  JOB_ASKS, /* it needs the heights of points this thread's ground hasn't got: three numbers each (ASK_*: which height, a spare one). It is sent again, the same bytes, with the answers */
  JOB_CANT, /* not to be done here (its ground isn't in, a tape it can't follow): the page's side makes it */
  JOB_BAD, /* the job or the file it holds is broken. Nothing was done, and the next job isn't touched by it */
};
enum JobAsk { ASK_GRID, ASK_MESH, ASK_TWO, ASK_LAID, ASK_WORLD }; // (the ground's height; the baked grid's own; whether two roads overlap there; the layout's surface, NaN off it; the World's grid as a building stands on it)
enum GroundJob { GR_ALL, GR_SQUARE, GR_UNSQUARE, GR_TILE, GR_UNTILE, GR_CHUNK, GR_DROP, GR_FORGET }; // (a JOB_GROUND's own first number)
