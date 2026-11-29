# Renders the real Krnov data (OSM streets, VÚV Q100 zone, Copernicus GFM 15 Sept, OSM substations,
# synthetic register) into one SVG for the deck. Usage: python3 pitch/deck/build-map.py > pitch/deck/krnov-map.svg
import json, csv, math
W, H = 900, 640
LON0, LON1, LAT0, LAT1 = 17.635, 17.745, 50.062, 50.106
k = math.cos(math.radians(50.08))
sx = W / ((LON1 - LON0) * k); sy = H / (LAT1 - LAT0); s = max(sx, sy)
cx, cy = (LON0 + LON1) / 2, (LAT0 + LAT1) / 2
P = lambda lon, lat: ((lon - cx) * k * s + W / 2, H / 2 - (lat - cy) * s)
def ring(r): return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in (P(*c) for c in r)) + 'Z'
def polys(g):
    if g['type'] == 'Polygon': return [g['coordinates']]
    if g['type'] == 'MultiPolygon': return g['coordinates']
    return []
def path_of(fc):
    out = []
    for f in fc['features']:
        for p in polys(f['geometry']): out.append(' '.join(ring(r) for r in p))
    return ' '.join(out)
q100 = path_of(json.load(open('data/flood/krnov-q100.geojson')))
gfm = path_of(json.load(open('data/flood/opava-gfm-2024-09-15.geojson')))
streets = []
for e in json.load(open('data/osm/krnov-streets.overpass.json'))['elements']:
    g = e.get('geometry')
    if not g: continue
    hw = e.get('tags', {}).get('highway', '')
    w = 4 if hw in ('primary', 'secondary', 'trunk') else 2
    streets.append(f'<path d="M{"L".join(f"{x:.1f} {y:.1f}" for x, y in (P(p["lon"], p["lat"]) for p in g))}" stroke-width="{w}"/>')
subs = [e.get('center') or {'lat': e['lat'], 'lon': e['lon']} for e in json.load(open('data/osm/krnov-substations.overpass.json'))['elements']]
people = [(float(r['lon']), float(r['lat'])) for r in csv.DictReader(open('data/demo/krnov-register.csv'))]
print(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">')
print('<rect width="100%" height="100%" fill="#eef1f0"/>')
print(f'<g fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">{"".join(streets)}</g>')
print(f'<path d="{q100}" fill="#2f6fb0" fill-opacity="0.16" stroke="#2f6fb0" stroke-opacity="0.45" stroke-width="1" fill-rule="evenodd"/>')
print(f'<path d="{gfm}" fill="#1f4f8f" fill-opacity="0.75" fill-rule="evenodd"/>')
for p in people:
    x, y = P(*p)
    if 0 <= x <= W and 0 <= y <= H: print(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4.5" fill="#0e7c74" stroke="#fff" stroke-width="1.5"/>')
for sub in subs:
    x, y = P(sub['lon'], sub['lat'])
    if 0 <= x <= W and 0 <= y <= H: print(f'<rect x="{x-7:.1f}" y="{y-7:.1f}" width="14" height="14" rx="3" fill="#c2410c" stroke="#fff" stroke-width="2"/>')
print('</svg>')
