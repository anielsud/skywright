# What things cost the tablet

What was added to the game and what it takes of the tablet's frame rate, so that when something new needs room we know what can be bought back and where. Add a row when you release something that costs a measurable amount.

- Tablet: Samsung SM-X210 (Adreno 619), the Android app, Medium, 75% resolution, no frame cap. The aim is a steady 30 fps.
- Frames a second, before -> after. Only compare the two numbers of one row: the tablet's own speed drifts by the hour, so rows taken on different days don't add up.

| What | Released | Where | fps before -> after | How to buy it back |
|---|---|---|---|---|
| Trees: every tree changes to a picture at its own distance, two angles blended, a light middle tree (#878) | 1.531.0 on | Jungfrau, runway | 45 -> 43 | nearer distances: `kern/flora.h` TIERS |
| the same | | Grand Canyon, runway | 64 -> 60 | |
| Full car parks (#875) | 1.570.0 | over Citi Field | 56 -> 44 | fewer cars a lot, or a shorter reach |
| the same | | an ordinary lot | 49 -> 47 | |
| Yard trees and grass (#542, #940) | 1.582.0 | Queens | 49 -> 44.5 | the owner's first place to buy speed back: `tools/bake/yardtrees.py`, `yardgrass.py` |
| the same | | Flatbush | 45.5 -> 45.5 | |
| the same | | Jersey City | 51 -> 47.5 | |
| the same | | low over a Queens street | 48 -> 43.5 | |
| Street look (#993): worn ground, sooty walls, fire escapes, sills and air conditioners | 1.593.0 | Bleecker Street | 43.1 -> 38.2 | see below |
| the same | | First Avenue | 36.8 -> 32.7 | |
| the same | | Columbus Avenue | 46.3 -> 39.3 | |
| the same | | Fifth Avenue, Brooklyn | 39.0 -> 35.1 | |
| the same | | Steinway Street | 38.3 -> 35.0 | |
| the same | | over the roofs | 36.0 -> 34.7 | |
| the same, at Low | | Bleecker Street | 68 -> 66 | |
| the same, at Low | | First Avenue | 64 -> 61 | |
| the same, at Low | | Columbus Avenue | 79 -> 76 | |
| Wet streets that mirror the city (#874), rain only | 1.594.0 | W 42 St by night, rain, timed without the street look | 60 -> 56 | lower `STREET` or draw it less often: `kern/waters.h` reflect; a moving camera costs some 2 ms more (not timed) |
| the same | | the same corner, up the avenue | 51.7 -> 46.8 | |
| the same | | from 75 m up | 80.5 -> 80.4 | |
| Window glass whose panes hang each their own way (#874) | 1.595.0 | W 42 St | 48.1 -> 47.6 | `include/lean_env.glsl` leanEnvRefl |
| the same | | close to a glass tower | 59.6 -> 57.7 | |
| Trees of whole branches (#1013), one short reading each | 1.600.0 | Central Park, among the trees | 28.9 -> 26.3 (a poor view: inside a crown) | fewer boughs in the middle form: `whole()` in `tools/models/plants.mjs`; or its distance, `kern/flora.h` TIERS mid |
| the same | | over Central Park | 27.5 -> 26.2 | |
| the same | | three streets, an earlier version | 40.6 -> 36.9, 35.5 -> 34.9, 42.2 -> 40.3 | |
| Blinds in brick and stone windows (#876) | 1.599.0 | not timed: released on the owner's word, the tablet was in use | a first version, which worked out each window's exact edges for every pixel, cost 35.0 -> 31.6 over brick blocks and was dropped; this one is a few sums and no read | `facade_lean.mat`, `blind` |
| Grass in the ground's own colour, blades on the ground near by (#1032) | 1.605.0 | not timed: on the list in #1020 | one more picture read for each grass pixel near by, and one on open land and city grass; more leaves a patch | fewer strips a patch: `cover()` in `tools/models/plants.mjs`; or the reach, `kern/woods.h` `grass()` |
| Grass as blades, tall meadows, wind (#1032) | 1.611.0 | Central Park on foot: a lawn, a road through the woods, by the lake | 27.0 -> 23.4, 32.5 -> 29.0, 24.1 -> 21.9 (the app as put right in 1.614.0, against 1.610.0) | `NEAR_` in `kern/trees.h` (Medium: lawns 10 m, long grass 15 m), or fewer blades in `tools/models/plants.mjs` |
| **Bought back**: trees out of view left out, grass with a program of its own, blades solid; and close trees with every twig a shape (#1020) | 2027-01-01 | the same three, over the park, First Avenue | 23.5 -> 29.6, 29.0 -> 34.8, 21.9 -> 24.6, 25.7 -> 27.1, 32.9 -> 35.0 | the close trees: `by` in `kern/trees.h` (14 m at Medium) |
| Every plant of the other places as whole branches (#1022) | 1.621.0 | Jungfrau: in the forest on foot, its edge, the valley | 25.4 -> 21.1, 23.5 -> 23.5, 24.8 -> 24.7 | `by` in `kern/trees.h`, or fewer twigs on a spruce (`twigs()` in `tools/models/plants.mjs`; 16,000 triangles by the camera, 3,500 near) |
| the same, and scrub all over the Canyon's shelves (#892) | 1.621.0 | Canyon: on a shelf, over the rim's junipers | 42.1 -> 37, 32.8 -> 31.5 | fewer bushes: `rim()` in `kern/woods.h`, `d[5]` |
| the same | 1.621.0 | Bora Bora: among the palms, over the trees | 26.8 -> 26.8, 31.9 -> 32.5 | |
| **Bought back**: leaves and grass strips lit at their corners, and the air between leaves thrown away first (`veg_low.mat`); the same picture | 1.621.0 | Jungfrau: in the forest, its edge; Central Park: a lawn, woods road, lakeside, over it; First Avenue | 21.1 -> 24.4, 23.5 -> 26.2; 29.9 -> 34.2, 33.8 -> 36.2, 24.1 -> 27.4, 26.4 -> 27.8; 34.8 -> 35.9 | |
| Grass to 90 m, each tuft to a distance of its own (#1052) | 1.623.0 | Jungfrau: a meadow's edge, open meadow, in the forest; Central Park's lawn and lakeside (timed at 110 m) | 26.2 -> 24.2, 34.8 -> 33.8, 23.3 -> 22.9; 34.1 -> 33.4, 27.6 -> 27.4 | `grass` in `kern/flora.h` TIERS (Medium 90) |
| Trees lit by the evening sky (#1063) | 1.622.0 | Jungfrau: in the forest, its edge | 24.2 -> 23.3, 26.0 -> 26.4 | |
| Glow round the sun, and lamps that glow in their own colour (#874) | 2027-01-01 | towards the low sun | 34.6 -> 34.5 | nothing to buy back: sums in `sky_low.mat` and `lamp_pts_low.mat`, no draw and one picture read less |
| the same | | a street with traffic, 22:00 | 36.2 -> 36.8 | |
| the same | | a runway, 22:00 | 54.1 -> 54.0 | |
| Far trees cut to their outline out to 700 m, rounder past that, pictures of 64 px (#1060) | 2027-01-01 | Jungfrau: the valley, Grindelwald, Interlaken | 24.1 -> 21.2, 28.7 -> 28.5, 28.9 -> 28.2 | `SOLID_D`-to-`MID_D` in `kern/trees.h` stands(); `LOOKS_` in `kern/placeTrees.h` |
| **Bought back**: open land drawn by a program of its own, without what walls, slabs, concrete and tracks need; the same picture (#1060) | 2027-01-01 | Jungfrau: the valley, with the trees above | 20.3 -> 27.5 | nothing to buy back: `squares_low.mat` SQ_OPEN, `kern/sheets.h` OPEN |
| **Bought back**: trees nobody can see from here not sent, and four corners for eight past 1.3 km | 2027-01-01 | the same | 26.8 -> 28.2 | `sift`, `DIA_D` in `kern/trees.h` |
| **Bought back**: no rock worked out on slopes too gentle for rock (28 to 44 degrees in the Alps); one view of a tree past 1.3 km, not two blended; chunks of 825 m (#1060) | 2027-01-01 | Jungfrau: the valley, Grindelwald, Interlaken | 28 -> 29.3, 31.5 -> 33.5, 32.2 -> 33.6 | nothing to buy back: `ground_real.glsl` rockBands; `octimp_far` |
| Far crowns keep eight corners to 2.4 km, not 1.3: they were diamonds up to 18 pixels tall (#1060) | 2027-01-01 | the same | 29.3 -> 28.7, 33.5 -> 31.5, 33.6 -> 32.5 | `FOUR_D` in `kern/trees.h` |
| All of #1060's together, 1.630.0 -> now | 2027-01-01 | Canyon: the rim, its pines; Bora Bora: palms, a grove | 35.0 -> 46.6, 34.3 -> 39.3; 25.4 -> 26.4, 32.8 -> 32.9 (the Canyon without the row above) | |
| Tiles, ledge and dirt in New York's tunnels (#1026) | 1.636.0 | Holland and Battery Tunnels | 65 -> 57, 63 -> 56 | bought back: the tiled walls are drawn before the squares, whose plain ones behind them cost nothing then (`kern/sheets.h` tube): 57 -> 77, 55 -> 69, the picture the same to the texel |
| Surfaces on placed parts (#1026) | 1.637.0 | under the elevated railway; at a bridge's piers | 50.4 -> 49.1 (0.5 ms); none | `gfx/materials/parts_low.mat`: no `grit` picture |
| Stoops along the building, solid street furniture (#1081) | 1.634.0 | a brownstone street, standing still | 42.2 -> 42.5: none | |
| Smooth shores (#1094) | 1.640.0 | Jungfrau: the valley, Grindelwald, Interlaken, its quay, the lake, the Aare; Bora Bora: the lagoon, a beach | 29.0 -> 29.0, 31.6 -> 31.3, 32.5 -> 32.5, 33.0 -> 33.1, 34.3 -> 34.1, 37.4 -> 36.9; 48.9 -> 48.2, 42.6 -> 43.1: none | |
| Snow that keeps its hollows, lakes without bands, streams on the ground (#1099) | 1.643.0 | the Jungfraujoch; high pastures | 70.9 -> 70.8; 26.5 -> 26.6: none | nothing to buy back. The first try put the snow's two sums in the far land's shader (`gfx/materials/terrain_low.mat`) too: 71 -> 64. Leave that one alone |

**Wall pictures kept compressed in graphics memory, tried 2027-01-02 (not in the game):** the lean walls' layers (`kern/atlas.cpp`) as ASTC 6x6, Medium. Bleecker Street, First Avenue, Columbus Avenue, a brownstone street, ms: today 27.1 27.7 24.2 23.8; compressed 26.7 27.4 23.7 23.3; twice as fine and compressed 26.7 27.4 24.1 23.3; twice as fine, plain 27.5 28.0 24.4 23.8. Memory: 12 MB today, 1.35, 5.4, 48. At today's fineness the blocks smear thin lines (shutters, brick joints); twice as fine they don't show.

**Tried and not worth it: drawing fewer pixels and scaling the picture up well** (#874, 2027-01-01). Filament's own scalers on the Adreno 619, ms a frame, Bleecker Street / First Avenue: as it is (75% of the window, which Android stretches for nothing) 26.4 / 29.4; 75% through Filament's plain stretch 38.6 / 40.4; 60% plain 31.8 / 34.1; 60% with Qualcomm's SGSR 33.6 / 35.8; 60% with AMD's FSR 37.1 / 39.7. Going through a picture of its own and the passes after it costs about 12 ms, a 75 to 60% cut in pixels saves 6 to 7, SGSR itself takes about 2. Only a single pass of our own could come near to even.

**The street look, part by part** (each left out in turn, 2026-12-31): worn ground 0.6 to 1.4 ms (`squares_low.mat`), dirt on the walls 0.6 ms (`facade_lean.mat`), holes in the ironwork nothing. The rest, 1 to 2 ms, is put down to the sills, air conditioners and stairs (`kern/cityRelief.h`) and not measured by itself. What stands on the sidewalks (trash bags, newspaper boxes, bicycles: `kern/people.h`) is not in the rows above, taken with the game paused; with it running and all of it drawn: Bleecker Street 46.9 -> 40.8, First Avenue 40.9 -> 35.4, Columbus Avenue 50.0 -> 41.9, about 1 fps of it the sidewalks'. (To draw it for a test's camera, `crStep` in `kern/outing.h` has to be given that camera: it goes by the flight's own.)

Costs that are not written here were not measured, or not found when this was started (2026-12-31).

## Where a picture of the Lauterbrunnen valley goes (2027-01-01, the tablet, Medium, 35.5 ms after the rows above)

Each layer left out in turn on one flight, the whole picture timed again between (`adb shell setprop debug.sky.off "squares"`, test app only: `tools/native/app/game.cpp` hideNow; words are parts of layers' names, or t1 t2 t4 t8 for near trees, tree pictures, far trees, grass; `all`).

| Left out | ms saved |
|---|---|
| trees past 700 m (8.3 of it with a quarter of the pixels: it is their corners, not their pixels) | 10.3 |
| the ground's squares (22.0 before open land had its own program) | 9.2 |
| tree pictures to 700 m | 3.9 |
| the ground beyond the squares | 2.0 |
| water, sky, towns, airport, people and traffic, grass | under 0.5 each |
| nothing drawn at all still takes | 11.1 |

Tried here and not worth it (ms of 35): a third program for level meadows, without the cliffs' code, 0.3 (a pixel that leaves early costs next to nothing); the rock's noise from a table, 0.1; a cheaper arctangent in the trees' program, 0. Blending two views of each tree between 700 m and 1.3 km takes some 3, and without it they flick from one view to the next. Runs settle on one of two sets of the ground's squares, 306,000 or 323,000 triangles, 0.8 ms apart: compare like with like.

### A flight's start: the programs the driver makes (#1088; the tablet, Lauterbrunnen at Medium)

About 99 drawing programs. Made from nothing: 9 s on a thread of their own, behind the loading screen, which goes at 21 s. Taken from the kept file, as after an ordinary update: none made, the screen goes at 8.7 s. One program takes 50 to 200 ms, the skies and the player's vehicle 300 to 900. What made three of them take 2.8 s each was 24 layers of paint written out one after the other: a loop now (`vehicle_low.mat`). Raising the thread's priority changes nothing: it is the driver's own pace, and it makes one at a time.
