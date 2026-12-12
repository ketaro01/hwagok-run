"""Build the map from area.osm, two Terrarium PNGs and Overture z14 building tiles.

python scripts/prepare.py <data directory> (Pillow, shapely, networkx, mapbox-vector-tile)
OSM bbox 126.8306,37.5259,126.8552,37.5467 at api.openstreetmap.org/api/0.6/map
Elevation: s3.amazonaws.com/elevation-tiles-prod/terrarium/13/6982/{3172,3173}.png
Overture 2026-11-18.0 buildings.pmtiles, {13964,13965}-{6345,6346,6347}.mvt
"""
import json
import math
import re
import sys
from random import Random
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
import mapbox_vector_tile
import networkx as nx
from PIL import Image
from shapely import STRtree, LineString, Point, Polygon, box, union_all
from shapely.ops import nearest_points

folder = Path(sys.argv[1])
root = ET.parse(folder / "area.osm").getroot()
bounds = root.find("bounds").attrib
west, east, south, north = (float(bounds[k]) for k in ("minlon", "maxlon", "minlat", "maxlat"))
lat0, lon0 = (north + south) / 2, (east + west) / 2
mx, my = 111320 * math.cos(math.radians(lat0)), 111000
width, depth = round((east-west)*mx), round((north-south)*my)
zone = box(-width/2, -depth/2, width/2, depth/2)


def tags(el):
    return {t.get("k"): t.get("v") for t in el.findall("tag")}


def xy(lon, lat):
    return round((lon-lon0)*mx, 1), round((lat0-lat)*my, 1)


def number(value):
    match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*m?", value or "")
    return float(match[1]) if match else 0


nodes = {n.get("id"): xy(float(n.get("lon")), float(n.get("lat"))) for n in root.iter("node")}
ways = {w.get("id"): w for w in root.iter("way")}


def refs(w):
    return [n.get("ref") for n in w.iter("nd")]


def points(w):
    return [nodes[n] for n in refs(w)]


def tunnel_data(roads):
    # Keep each directed bore separate from roads drawn on the surface.
    result = []
    for way in ways.values():
        t = tags(way)
        if t.get("tunnel") != "yes" or t.get("tunnel:name") != "화곡터널":
            continue
        pts = points(way)
        entry = next(i for i,(p,kind,name) in enumerate(roads)
                     if name == t["name"] and p[-1] == pts[0])
        exit_road = next(i for i,(p,kind,name) in enumerate(roads)
                         if name == t["name"] and p[0] == pts[-1])
        result.append(dict(name=t["tunnel:name"], points=pts, lanes=int(t["lanes"]),
                           entry=entry, exit=exit_road))
    return result


def extra_footprints(existing):
    # Merge duplicate tile fragments by source ID before checking newer OSM outlines.
    fragments = defaultdict(list)
    for file in sorted(folder.glob("*.mvt")):
        tx, ty = map(int, file.stem.split("-"))
        layer = mapbox_vector_tile.decode(file.read_bytes())["building"]
        extent = layer["extent"]

        def vertex(p):
            u = (tx + p[0]/extent)/16384
            v = (ty + 1 - p[1]/extent)/16384
            return xy(u*360-180, math.degrees(math.atan(math.sinh(math.pi*(1-2*v)))))

        for feature in layer["features"]:
            props = feature["properties"]
            if props.get("@geometry_source") != "doi:10.5281/zenodo.8174931":
                continue
            geom = feature["geometry"]
            rings = geom["coordinates"]
            for poly in ([rings] if geom["type"] == "Polygon" else rings):
                shape = Polygon([vertex(p) for p in poly[0]]).buffer(0)
                if zone.intersects(shape):
                    fragments[props["id"]].append(shape)
    tree = STRtree(existing)
    for parts in fragments.values():
        shape = union_all(parts).simplify(.45)
        if shape.geom_type != "Polygon" or shape.area < 22 or not zone.contains(shape):
            continue
        if any(existing[i].intersection(shape).area > .08 * min(shape.area, existing[i].area)
               for i in tree.query(shape, predicate="intersects")):
            continue
        yield list(shape.exterior.coords)[:-1], 12, "yes"


def add_street(graph, way, t):
    kind = t["highway"]
    costs = {"footway":1, "path":1, "pedestrian":1, "residential":1.15, "living_street":1,
             "steps":1.6, "service":1.7, "tertiary":1.6, "primary":3, "secondary":2.4}
    if kind not in costs or t.get("area") == "yes" or t.get("tunnel") == "yes":
        return
    if t.get("access") in ("no", "private", "customers", "destination") or t.get("foot") in ("no", "private"):
        return
    if t.get("service") in ("parking_aisle", "driveway"):
        return
    ids = refs(way)
    for a,b in zip(ids, ids[1:]):
        dist = math.dist(nodes[a], nodes[b])
        if dist and zone.covers(Point(nodes[a])) and zone.covers(Point(nodes[b])):
            graph.add_edge(a, b, length=dist, weight=dist*costs[kind])


def walks(graph, entrances, park_shapes):
    graph = graph.subgraph(max(nx.connected_components(graph), key=len)).copy()
    edges = list(graph.edges)
    lines = [LineString([nodes[a],nodes[b]]) for a,b in edges]
    index = STRtree(lines)
    stops = {}

    def snap(name):
        if name in stops:
            return stops[name]
        if name == "까치산근린공원":
            return "4500287965"  # mapped footway beside the northern park entrance
        target = Point(entrances[name]) if name in entrances else park_shapes[name].centroid
        i = index.nearest(target)
        a, b = edges[i]
        point = nearest_points(lines[i], target)[0]
        assert point.distance(target) < 25
        for n in (a,b):
            if point.distance(Point(nodes[n])) < 1:
                return n
        nodes[name] = tuple(round(v,1) for v in point.coords[0])
        edge = graph[a][b]
        graph.remove_edge(a,b)
        for n in (a,b):
            dist = math.dist(nodes[name],nodes[n])
            graph.add_edge(n, name, length=dist, weight=edge["weight"]*dist/edge["length"])
        return name

    plans = [
        ("배다리공원 한 바퀴", ["까치산역 1번", "배다리공원", "더부리어린이공원", "까치산역 1번"]),
        ("까치산 언덕길", ["까치산역 1번", "더부리어린이공원", "까치산근린공원", "노을공원", "화곡역 4번"]),
        ("서쪽 공원 잇기", ["까치산역 4번", "까치어린이공원", "은행어린이공원", "초롱어린이공원", "화곡역 7번"]),
    ]
    for _, names in plans:
        for name in names:
            if name not in stops:
                stops[name] = snap(name)
    result = []
    for title, names in plans:
        local = graph.copy()
        path = [stops[names[0]]]
        markers = [0]
        for name in names[1:]:
            segment = nx.shortest_path(local, path[-1], stops[name], weight="weight")
            path.extend(segment[1:])
            markers.append(len(path)-1)
            for a,b in zip(segment,segment[1:]):
                local[a][b]["weight"] *= 6
        assert nx.is_path(graph, path)
        meters = round(nx.path_weight(graph, path, "length"))
        print(title, meters, "m", len(path), "points")
        result.append(dict(title=title, names=names, markers=markers, meters=meters, points=[nodes[n] for n in path]))
    return result


def sample_lots():
    """Decorative low-rise models, separate from mapped footprints and routing."""
    obstacles = [Polygon(pts).buffer(1.1) for pts,_,_ in buildings] + protected
    obstacles.extend(Polygon(rings[0]).buffer(3) for rings in parks if len(rings[0])>2)
    widths = {"trunk":21, "primary":15, "secondary":14, "tertiary":10, "residential":5.5}
    for pts, kind, _ in roads:
        obstacles.append(LineString(pts).buffer(widths.get(kind,4)/2+2))
    tree = STRtree(obstacles)
    occupied = defaultdict(list)
    rng = Random(517)
    lots = []
    # Frontage first, then setback houses on deep parcels. Keep all models opt-out.
    segments = [(a,b,kind) for pts,kind,_ in roads
                if kind in ("residential","tertiary","secondary","primary","service")
                for a,b in zip(pts,pts[1:])]
    for setback in (0, 15, 29):
        for a,b,kind in segments:
            length = math.dist(a,b)
            if length<15:
                continue
            dx,dz = (b[0]-a[0])/length, (b[1]-a[1])/length
            for side in (-1,1):
                for step in range(8+rng.randrange(3), int(length)-4, 14):
                    offset = (widths.get(kind,4)/2+10.2+setback+rng.uniform(-.6,.9))*side
                    x,z = a[0]+step*dx-offset*dz, a[1]+step*dz+offset*dx
                    if abs(x)>width/2-12 or abs(z)>depth/2-12:
                        continue
                    col,row = math.floor(x/20),math.floor(z/20)
                    size = rng.choice([4.1,4.7,5.2,5.8])
                    half = rng.choice([4.8,5.5,6.2,6.7])
                    corners = [(round(x+s*dx-t*dz,1),round(z+s*dz+t*dx,1))
                               for s,t in ((-size,-half),(size,-half),(size,half),(-size,half))]
                    parcel = Polygon(corners)
                    if tree.query(parcel,predicate="intersects").size:
                        continue
                    if any(parcel.distance(other)<1.5 for i in range(col-1,col+2)
                           for j in range(row-1,row+2) for other in occupied[i,j]):
                        continue
                    occupied[col,row].append(parcel)
                    levels = [12,16,18,21,24] if not setback and kind in ("primary","secondary") else [7,9,10,12,14,15]
                    lots.append([corners, rng.choice(levels), "model"])
    return lots


buildings, roads, parks, places, schools, protected = [], [], [], [], [], []
graph, entrances, park_shapes = nx.Graph(), {}, {}
surfaces = []
for n in root.iter("node"):
    t = tags(n)
    if t.get("railway") == "subway_entrance":
        p = nodes[n.get("id")]
        station = "화곡역" if p[1] < 0 else "까치산역"
        entrances[f"{station} {t['ref']}번"] = p
for way in ways.values():
    t, pts = tags(way), points(way)
    if len(pts) < 2:
        continue
    if len(pts)>3 and pts[0]==pts[-1]:
        use = t.get("amenity") or t.get("leisure") or t.get("landuse")
        if use in ("school","parking","pitch","playground","residential") and not t.get("building"):
            if t.get("parking") not in ("underground","multi-storey"):
                surfaces.append([pts,use,t.get("sport","")])
    if len(pts)>3 and pts[0]==pts[-1] and (t.get("amenity") or t.get("natural") or
            t.get("landuse") in ("construction","cemetery","recreation_ground","railway")):
        protected.append(Polygon(pts).buffer(1))
    if t.get("building") and pts[0] == pts[-1] and len(pts)>3:
        if all(abs(x)<=width/2 and abs(z)<=depth/2 for x,z in pts):
            height = number(t.get("height")) or number(t.get("building:levels"))*3.1
            fallback = {"house":8,"apartments":24,"commercial":17,"terrace":10}.get(t["building"],12)
            buildings.append([pts[:-1], round(height or fallback,1), t["building"]])
    if t.get("highway") and t["highway"] not in ("construction","proposed") and t.get("tunnel") != "yes":
        road_type = "crossing" if t.get("footway") == "crossing" else t["highway"]
        roads.append([pts,road_type,t.get("name","")])
        add_street(graph, way, t)
    if t.get("amenity") == "school" and t.get("name") and len(pts)>3:
        campus = Polygon(pts).buffer(0)
        if zone.covers(campus.centroid):
            schools.append([t["name"],[round(v,1) for v in campus.centroid.coords[0]]])
    if t.get("leisure") in ("park","playground","pitch","garden") or t.get("landuse") in ("forest","grass") or t.get("natural") == "wood":
        parks.append([pts])
        if t.get("name") and t.get("leisure")=="park":
            poly = Polygon(pts).buffer(0)
            name = t["name"].replace(" ","")
            if zone.covers(poly.centroid):
                park_shapes[name] = poly
                places.append([name, [round(v,1) for v in poly.representative_point().coords[0]]])
for rel in root.iter("relation"):
    if tags(rel).get("natural") == "wood":
        rings = [points(ways[m.get("ref")]) for role in ("outer","inner")
                 for m in rel.iter("member") if m.get("role")==role and m.get("ref") in ways]
        if rings:
            parks.append(rings)
original = len(buildings)
buildings.extend(extra_footprints([Polygon(pts).buffer(0) for pts,_,_ in buildings]))
track = refs(ways["641231868"])
route = [nodes[n] for n in track[track.index("6039313999"):track.index("6039314003")+1]]
dem = Image.new("RGB",(256,512))
for tile in (3172,3173):
    dem.paste(Image.open(folder / f"{tile}.png").convert("RGB"),(0,(tile-3172)*256))


def elevation(lon,lat):
    x=((lon+180)/360*8192-6982)*256-.5
    y=((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*8192-3172)*256-.5
    i,j=math.floor(x),math.floor(y)
    def sample(a,b):
        r,g,blue=dem.getpixel((a,b))
        return r*256+g+blue/256-32768
    return round(sum(sample(i+a,j+b)*(1-abs(x-i-a))*(1-abs(y-j-b))
                     for a in (0,1) for b in (0,1)),1)


cols,rows=105,113
heights=[elevation(west+(east-west)*i/(cols-1), north-(north-south)*j/(rows-1))
         for j in range(rows) for i in range(cols)]
data=dict(width=width,depth=depth,lat0=lat0,lon0=lon0,mx=mx,my=my,buildings=buildings,
          roads=roads,tunnels=tunnel_data(roads),parks=parks,places=places,route=route,cols=cols,rows=rows,heights=heights,
          schools=schools,walks=walks(graph,entrances,park_shapes),models=sample_lots(),surfaces=surfaces)
print(len(data["models"]), "illustrative models")
Path("src/map.json").write_text(json.dumps(data,separators=(",",":"),ensure_ascii=False),encoding="utf8")
print(f"{original} OSM + {len(buildings)-original} additional footprints, {len(roads)} roads, {len(parks)} green areas")
