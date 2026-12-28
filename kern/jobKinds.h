// The door to the stream workers' jobs (kern/jobs.cpp jobRun does them, kern/queue.h says who does which and when): what kinds of job there are, how one ends, what one
// may ask for. In numbers only: the page's side (src/jobsK.js) has the same lists, in the same order.
#pragma once
enum JobKind { // (what each takes and gives: jobs.cpp, beside the code that does it)
  JOB_GROUND, /* what the worker stands on: put in, changed, let go of. In order with the rest; answers nothing */
  JOB_SQUARE, /* a file of the ground opened: its ground near or far, its ways, its parts */
  JOB_RAIL, /* the railways of 2 km by 2 km */
  JOB_WOODS, JOB_CELLS, JOB_TUFTS, /* what grows: the place (answers nothing), cells of trees, cells of grass */
  JOB_CITY, JOB_LOW, JOB_TALL, JOB_FAR, JOB_RELIEF, /* New York: the city (answers nothing), a low tile, a tall group, far copies, relief */
  JOB_KINDS
};
enum JobEnd { // (every one but the first says why, in words)
  JOB_DONE,
  JOB_ASKS, /* it needs the heights of points this thread's ground hasn't got: three numbers each (its x, z, a spare one). It is sent again, the same bytes, with the answers */
  JOB_CANT, /* not to be done here (its ground isn't in): the page's side makes it */
  JOB_BAD, /* the job or the file it holds is broken. Nothing was done, and the next job isn't touched by it */
};
enum GroundJob { GR_ALL, GR_SQUARE, GR_UNSQUARE, GR_TILE, GR_UNTILE, GR_FORGET }; // (a JOB_GROUND's own first number)
