#!/usr/bin/env python3
"""Where New York's shops are, and what each sells (#876 step 4): tools/bake/shops.mjs gives them to the buildings.
     python3 tools/bake/shops.py <a folder for the answers> tools/bake/shops_nyc.json.gz        (3 minutes the first time, then seconds: an answer that is there is not asked for again)
From: the city's lots (PLUTO: which have shop floors), its restaurant inspections, its licences (stoop line stands: fruit out on the sidewalk) and the state's food shops, all open data; and OpenStreetMap's shops.
Only where each is and its kind are kept, no names. Written: JSON, gzipped: { lots: [x, z ...] the lots with shop floors, near: [i, j ...] the 100 m squares that have lots of the city's at all,
shops: [kind, x, z ...] the surest first, stands: [x, z ...] }, decimetres; kinds: kern/shopKinds.h.
Map data (c) OpenStreetMap contributors, ODbL."""
import gzip, json, math, os, re, subprocess, sys, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
R_EARTH, LAT0, LON0, NORTH = 6371008.8, 40.77730, -73.87740, math.radians(32) # (as looks_osm.py)
DELI, GROCERY, RESTAURANT, CAFE, FAST, PHARMACY, LAUNDRY, BARBER, BEAUTY, BAR, LIQUOR, BANK, CLOTHES, HARDWARE, PHONES, FLOWERS, BOOKS, OTHER = range(1, 19)
SHOP = {**dict.fromkeys(['convenience', 'deli', 'tobacco', 'newsagent', 'e-cigarette', 'kiosk', 'cannabis', 'lottery', 'variety_store'], DELI), **dict.fromkeys(['supermarket', 'greengrocer', 'grocery', 'butcher', 'seafood', 'health_food', 'frozen_food', 'farm'], GROCERY),
        **dict.fromkeys(['bakery', 'coffee', 'tea', 'pastry', 'confectionery', 'chocolate', 'ice_cream', 'cheese', 'juice'], CAFE), **dict.fromkeys(['chemist', 'medical_supply'], PHARMACY), **dict.fromkeys(['laundry', 'dry_cleaning', 'tailor'], LAUNDRY),
        **dict.fromkeys(['beauty', 'cosmetics', 'massage', 'tattoo', 'perfumery', 'nails'], BEAUTY), **dict.fromkeys(['alcohol', 'wine', 'beverages'], LIQUOR), **dict.fromkeys(['clothes', 'shoes', 'fashion_accessories', 'jewelry', 'bag', 'boutique', 'department_store', 'second_hand', 'fabric', 'watches', 'leather', 'gift', 'toys', 'antiques', 'furniture', 'interior_decoration', 'sports'], CLOTHES),
        **dict.fromkeys(['hardware', 'doityourself', 'paint', 'houseware', 'electrical', 'locksmith', 'trade', 'car_parts', 'tyres', 'car_repair', 'bicycle', 'bathroom_furnishing', 'flooring'], HARDWARE), **dict.fromkeys(['mobile_phone', 'electronics', 'computer', 'telecommunication'], PHONES), 'florist': FLOWERS, 'garden_centre': FLOWERS, **dict.fromkeys(['books', 'stationery', 'music', 'art', 'comics'], BOOKS)}
AMENITY = {'restaurant': RESTAURANT, 'cafe': CAFE, 'ice_cream': CAFE, 'bar': BAR, 'pub': BAR, 'nightclub': BAR, 'fast_food': FAST, 'pharmacy': PHARMACY, 'bank': BANK}
BOX = (40.60, -74.10, 40.93, -73.70)


def local(lat, lon):
    e = math.radians(lon - LON0) * R_EARTH * math.cos(math.radians(LAT0)); n = math.radians(lat - LAT0) * R_EARTH
    return round(10 * (e * math.cos(NORTH) - n * math.sin(NORTH))), round(-10 * (e * math.sin(NORTH) + n * math.cos(NORTH)))


def curl(url, data=None): # (the system's certificates)
    return subprocess.run(['curl', '-sS', '-f', '-m', '170', '-A', 'Mozilla/5.0 (compatible; map-bake/1.0)', url] + (['--data-urlencode', 'data=' + data] if data else []), capture_output=True)


def table(folder, name, host, ds, page=50000, **q):
    f = f'{folder}/{name}.json'
    if not os.path.exists(f):
        out = []
        while True:
            u = f'https://{host}/resource/{ds}.json?' + urllib.parse.urlencode({**{'$' + k: v for k, v in q.items()}, '$limit': page, '$offset': len(out)})
            for _ in range(3):
                r = curl(u)
                if r.returncode == 0: break
                time.sleep(3)
            else: sys.exit(f'{name}: {r.stderr.decode()[:300]}')
            L = json.loads(r.stdout); out += L
            if len(L) < page: break
        json.dump(out, open(f, 'w'))
    return json.load(open(f))


def osm(folder):
    """the map's shops, a box at a time (public servers: one question at a time), each box's answer kept: ask again after a failure and only what is missing is asked for"""
    la = [40.60, 40.63, 40.66, 40.68, 40.70, 40.715, 40.73, 40.745, 40.76, 40.78, 40.80, 40.83, 40.86, 40.93]; host = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']; out, bad = [], []
    keep = ('shop', 'amenity', 'craft', 'leisure', 'cuisine', 'outdoor_seating')
    for a, b in zip(la, la[1:]):
        for c, d in ((-74.10, -73.97), (-73.97, -73.91), (-73.91, -73.85), (-73.85, -73.70)):
            f = f'{folder}/osm_{a}_{c}.json'
            for k in range(6):
                if os.path.exists(f): break
                r = curl(host[k % 3], f'[out:json][timeout:120][bbox:{a},{c},{b},{d}];(nwr["shop"];nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|pharmacy|bank|ice_cream|nightclub)$"];nwr["craft"];nwr["leisure"="fitness_centre"];);out tags center qt;')
                try:
                    q = json.loads(r.stdout)
                    if q.get('remark'): raise ValueError(q['remark']) # (it gave up half way)
                    json.dump([[e.get('lat') or e['center']['lat'], e.get('lon') or e['center']['lon'], {k: v for k, v in e['tags'].items() if k in keep}] for e in q['elements']], open(f, 'w'))
                except Exception: time.sleep(5)
                time.sleep(1)
            if os.path.exists(f): out += json.load(open(f))
            else: bad.append((a, c))
    if bad: sys.exit(f'osm: no answer yet for {bad}: run it again')
    return out


def kind(t):
    s = t.get('shop')
    if s in ('vacant', 'no', 'disused'): return 0
    if s == 'hairdresser': return BARBER if zlib_odd(t) else BEAUTY
    if s: return SHOP.get(s, OTHER)
    if t.get('amenity') in AMENITY: k = AMENITY[t['amenity']]; return FAST if k == RESTAURANT and 'pizza' in t.get('cuisine', '') else CAFE if k == FAST and re.search('coffee|donut|bagel|ice_cream', t.get('cuisine', '')) else k
    return OTHER if t.get('leisure') else 0


def zlib_odd(t): zlib_odd.n += 1; return zlib_odd.n % 5 < 2 # (the map says no more of a hairdresser's: two in five a barber's)
zlib_odd.n = 0


def main():
    folder, to = sys.argv[1:3]; os.makedirs(folder, exist_ok=True); ny = 'data.cityofnewyork.us'
    jobs = [lambda: table(folder, 'lots', ny, '64uk-42ks', select='latitude,longitude,retailarea,landuse,bldgclass,comarea,bldgfront,numfloors', where='latitude is not null', order='bbl'),
            lambda: table(folder, 'food', ny, '43nn-pn8j', select='camis,latitude,longitude,cuisine_description', where="latitude is not null and latitude!='0'", group='camis,latitude,longitude,cuisine_description', order='camis'),
            lambda: table(folder, 'stores', 'data.ny.gov', '9a8c-vfzj', select='*', where="county in('NEW YORK','KINGS','QUEENS','BRONX','New York','Kings','Queens','Bronx')", order=':id'),
            lambda: table(folder, 'licences', ny, 'w7w3-xahh', select='business_category,latitude,longitude,license_status', where="license_status='Active' and latitude is not null", order=':id'), lambda: osm(folder)]
    with ThreadPoolExecutor(5) as pool: lots, food, stores, licences, m = pool.map(lambda f: f(), jobs)
    inside = lambda la, lo: BOX[0] <= la <= BOX[2] and BOX[1] <= lo <= BOX[3]
    out, stands, near, shop = [], [], set(), []
    def put(k, la, lo):
        if k and inside(la, lo): out.append((k, *local(la, lo)))
    for la, lo, t in m: put(kind(t), la, lo)
    n = [len(out)]
    for f in food:
        c = (f.get('cuisine_description') or '').lower(); put(CAFE if re.search('coffee|bakery|donut|dessert|juice|bagel', c) else FAST if re.search('pizza|hamburger|chicken|sandwich|hotdog', c) else RESTAURANT, float(f['latitude']), float(f['longitude']))
    n.append(len(out))
    for s in stores:
        if not s.get('georeference'): continue
        name = (s.get('dba_name') or '').upper(); lo, la = s['georeference']['coordinates']
        put(PHARMACY if re.search(r'PHARM|DRUG|\bCVS\b|DUANE|RITE AID|WALGREEN', name) else GROCERY if re.search('SUPERM|FOODTOWN|KEY FOOD|C-?TOWN|FRUIT|PRODUCE|MEAT|FISH|MARKETPLACE|UNIVERSE|BRAVO|ASSOCIATED|FAIRWAY|WHOLE FOODS|TRADER', name) else BEAUTY if 'BEAUTY' in name else LIQUOR if re.search('LIQUOR|BEVERAGE|BEER', name) else CAFE if re.search('BAKERY|COFFEE|BAGEL', name) else DELI, la, lo)
    n.append(len(out))
    for q in licences:
        c, la, lo = q['business_category'], float(q['latitude']), float(q['longitude'])
        if c == 'Stoop Line Stand' and inside(la, lo): stands += local(la, lo)
        put({'Tobacco Retail Dealer': DELI, 'Electronics': PHONES, 'Pawnbroker': PHONES}.get(c, 0), la, lo)
    n.append(len(out))
    for q in lots:
        la, lo = float(q['latitude']), float(q['longitude'])
        if not inside(la, lo): continue
        x, z = local(la, lo); near.add((x // 1000, z // 1000))
        if float(q.get('retailarea') or 0) > 0: shop += [x, z]
    b = json.dumps({'lots': shop, 'near': [v for p in sorted(near) for v in p], 'shops': [v for s in out for v in s], 'stands': stands}, separators=(',', ':')).encode(); open(to, 'wb').write(gzip.compress(b, 9, mtime=0))
    print(f'{len(shop) // 2} lots with shops, {len(out)} shops (up to: the map {n[0]}, restaurants {n[1]}, food shops {n[2]}, licences {n[3]}), {len(stands) // 2} stands; {os.path.getsize(to)} bytes')


if __name__ == '__main__': main()
