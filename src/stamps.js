// The stamp each stored file was made with, and what the game wants of it: a file carries its stamp in its own header, STAMPS says which one this game was built for, and a file with another
// (or none) is an error that names it. Whether a stamp is still right for today's data and code is no business of the game's: tools/bake/stamps.mjs works that out (from the data's bytes and the
// bake's own code), writes this table when it bakes or stamps anew, and says so when they part (tools/test/bakekeys.js, and tools/release.py, which won't release).
// JSON between the marks: the tool rewrites it, and a program without JavaScript reads it from here. A stamp's parts are written with : between them here, - in the files: these are fingerprints of
// files, and with - New York's have the very shape of a mail service's secret key, which GitHub then takes them for
export const STAMPS = /* stamps */ {
  "islands": {
    "net": "7f79d64f12db322c8a1e7cbd:127ce35d:05a72a12",
    "layout": "3737646:6d2d2651",
    "roadside": "7f79d64f12db322c8a1e7cbd:127ce35d:05a72a12:cba8490f"
  },
  "lauterbrunnen": {
    "net": "29befe2bfe290dacb9597277:127ce35d:388e6b1c",
    "layout": "3737646:c5d51b49",
    "roadside": "29befe2bfe290dacb9597277:127ce35d:388e6b1c:f313629a"
  },
  "canyon": {
    "net": "c7d61894b48cfa8700a9a925:127ce35d:af41c367",
    "layout": "3737646:35d16f86",
    "roadside": "c7d61894b48cfa8700a9a925:127ce35d:af41c367:79d7349a"
  },
  "nyc": {
    "net": "5cc381c53200d8e64279e3d438681089:127ce35d:616a1c77",
    "layout": "3737646:20968fa3",
    "setbacks": "087df086:bf505f84:9e4b0f27",
    "lanes": "5cc381c53200d8e64279e3d438681089:127ce35d:616a1c77 e7b46902 684506bd",
    "roadside": "5cc381c53200d8e64279e3d438681089:127ce35d:616a1c77:71297ff7",
    "farcity": "405bedfe"
  }
} /* end */;
export const wanted = (place, kind) => STAMPS[place]?.[kind]?.replaceAll(':', '-');
export function stamped(file, place, kind, its) {
  const want = wanted(place, kind); if (want && its === want) return want;
  throw new Error(`${file}: made for other data or code (its stamp ${its || 'none'}, this game wants ${want || 'none: it knows of no such file'}). Bake it again, or stamp it: tools/bake/stamps.mjs`);
}
