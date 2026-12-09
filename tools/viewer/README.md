# Viewer mode

A developer viewer for reviewing a place's road layout and terrain (#294/#358): opens straight at a location, a free
camera to fly round it, a list of locations from the link to jump between, and pins dropped by clicking the surface,
saved to a local file. Only with `?viewer` in the URL (`src/viewer.js`, loaded by `src/main.js`'s `bootViewer`); players
never see it. With `?viewer` no hangar is built, drawn or shown: the place's World starts loading as soon as the code is in.

## Run

    python3 tools/viewer/serve.py            # --port 8358, --root DIR (default: this repo/worktree), --pins PATH

It serves the game as `tools/test/smoke.py` does (no-store) and prints the base URL. Open a viewer link in Chrome.

## Links

One location (the camera looks at ground point `at` from `dist` m, `elev` degrees down, `heading` degrees: 0 looks
along -z, 90 along +x; the same pose as `tools/test/goto.py`'s `{at, dist, elev, heading}`):

    http://localhost:8358/?viewer&loc=lauterbrunnen&tier=high&at=-3910,8575&heading=108&dist=55&elev=35

Several locations: repeat `p=x,z,heading,dist,elev,label` (label is the rest, commas allowed; URL-encode spaces):

    http://localhost:8358/?viewer&loc=lauterbrunnen&tier=high&p=-3910,8575,108,55,35,d9%20merge&p=-9562.5,11169.9,200,40,25,-20%2C22%20portal

They show as a numbered list (top right); it starts at `at` if given, else at item 1. Defaults: `heading=0`, `dist=60`,
`elev=35`, `tier=high`. Also: `time=13`, `weather=clear`, `trees=1` (trees are off by default), `vehicle=<preset name>`,
and any of the game's own flags (`layout=0`, `laywalls=0`, `setbacks=0`, ...).

## Keys

- Drag: orbit round the point the crosshair looks at. Right drag or Shift drag: look round from where the camera is.
- Trackpad pinch: zoom toward the point under the cursor. Two-finger drag: move over the ground like W/A/S/D (fingers
  up: forward; a mouse wheel moves forward/back).
- W/A/S/D or arrows: move (Shift: 4x faster; speed grows with height). Q/E: down/up.
- `[` / `]`: previous / next item in the list; click an item to jump there.
- Click the scene: a pin at that surface point (x, z, height, chunk, the layout's surface kind there, the nearest ways)
  with a note box; Save sends it to the server.
- Bottom left: camera x, z, the crosshair's point and height, chunk `ix,iz` (500 m) and whether it has **meshed**: red
  `NOT MESHED` means the layout's chunk there isn't drawn (you're looking at today's roads), with a count of unmeshed
  chunks round it. "Copy link to this view" puts a viewer URL for the current pose on the clipboard (the link's `p=`
  list kept).

## Pins

`POST /pin` appends one JSON line per pin to `<root>/.viewer/pins.jsonl` (gitignored; `--pins PATH` for another file):

    {"time", "loc", "x", "z", "y", "chunk": [ix, iz], "note", "view": {x, z, heading, dist, elev, link}, "kind", "ways", "meshed"}

`GET /pins` returns them as a JSON list (`/pins?loc=lauterbrunnen`: one place's). The viewer loads that place's saved
pins into the list (tagged `saved`, purple) next to the link's (`link`, blue) and this session's new ones (`new`, orange).
`view.link` opens the viewer at the pin.

A saved or new pin has a ✕ in the list: it deletes the pin (`POST /unpin {time, x, z}` takes that line out of the file) and its marker.
