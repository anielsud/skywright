// The far city New York's game loads (src/cityFits.js withFits): that of the buildings on the new streets once its squares are switched on
// (assets/real/nyc/squares.json), else the old streets'. For the suites that read one (farcity, horizonk, gunzipkern).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const D = fileURLToPath(new URL('../../assets/real/nyc/', import.meta.url)), Q = JSON.parse(readFileSync(D + 'squares.json', 'utf8'));
export const FITS = Q.n.length && Q.far ? D + Q.dir + 'buildings.gz' : null, FAR = (FITS ? D + Q.dir : D) + 'farcity.bin.gz';
