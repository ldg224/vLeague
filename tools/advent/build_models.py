# S-53 Advent calendar: builds the locker room's models (assets/advent/advent.glb). Run headless:
#   blender -b --python tools/advent/build_models.py -- assets/advent/advent.glb [preview.png]
# Everything is made in code so it can be re-run and tweaked. Blender is Z up, front is -Y; the glTF export turns it Y up for three.js.
# Objects (found by name in js/advent-3d.js):
#   cell          one locker compartment, open at the front (the bank is 8 x 3 of them, instanced)
#   door          its door, origin on the hinge (left edge), vents cut through, a recess for the number plate
#   plate         the brass number plate (child of door); its front face is UV-mapped 0..1 so a canvas with the number fits it
#   handle        the lift handle (child of door), origin on its pivot
#   bench         a changing-room bench, wooden slats on steel legs
#   box, box_tape the cardboard box (Coins)
#   chest, chest_lid, chest_bands, chest_lock   the wooden chest (match items and looks); the lid's origin is on its hinge
#   pkg, pkg_lid, pkg_ribbon, pkg_bow   the gift package (the big prizes)
import bpy, bmesh, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
PREVIEW = argv[1] if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- helpers
def mat(name, colour, metal=0.0, rough=0.5, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*colour, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength
    return m

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def box(name, size, loc=(0, 0, 0), material=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material:
        o.data.materials.append(material)
    return o

def cyl(name, r, depth, loc=(0, 0, 0), rot=(0, 0, 0), verts=24, material=None):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    if material:
        o.data.materials.append(material)
    return o

def bevel(o, width, segs=3, angle=40):
    m = o.modifiers.new('bevel', 'BEVEL')
    m.width = width
    m.segments = segs
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    m.harden_normals = True
    return m

def smooth(o):
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    except Exception:
        bpy.ops.object.shade_smooth()
    o.select_set(False)

def cut(target, cutter):
    m = target.modifiers.new('cut', 'BOOLEAN')
    m.operation = 'DIFFERENCE'
    m.object = cutter
    m.solver = 'EXACT'
    cutter.hide_render = True
    cutter.hide_viewport = True
    return m

def apply_all(o):
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)

def join(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o

def origin_at(o, p):
    scene.cursor.location = p
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')

def paint(o, m):
    # One material for every face (a boolean cut leaves the cut faces pointing at a slot that doesn't exist, which renders white).
    o.data.materials.clear()
    o.data.materials.append(m)
    for f in o.data.polygons:
        f.material_index = 0

def parent(child, par):
    child.parent = par
    child.matrix_parent_inverse = par.matrix_world.inverted()

# ---------------------------------------------------------------- materials (tinted again per locker in the browser)
steel = mat('locker_paint', srgb('#1d4fa3'), metal=0.55, rough=0.38)
inside = mat('locker_inside', srgb('#0b1d3d'), metal=0.3, rough=0.7)
brass = mat('brass', srgb('#c9a24a'), metal=1.0, rough=0.28)
chrome = mat('chrome', srgb('#d8dde4'), metal=1.0, rough=0.15)
wood = mat('wood', srgb('#9a6a3a'), metal=0.0, rough=0.55)
dark_steel = mat('dark_steel', srgb('#30343a'), metal=0.8, rough=0.35)
card = mat('cardboard', srgb('#a26f38'), metal=0.0, rough=0.85)
tape = mat('tape', srgb('#c99a5c'), metal=0.0, rough=0.25)
chest_wood = mat('chest_wood', srgb('#4a2a12'), metal=0.0, rough=0.6)
gold = mat('gold', srgb('#e0b04a'), metal=1.0, rough=0.22)
pkg_paper = mat('pkg_paper', srgb('#1f5fd1'), metal=0.2, rough=0.35)
ribbon = mat('ribbon', srgb('#f2b632'), metal=0.7, rough=0.22, emit=srgb('#ffcf6b'), strength=0.25)

# ---------------------------------------------------------------- the locker compartment
W, H, D, T = 0.46, 0.56, 0.48, 0.018      # width, height, depth, sheet thickness (metres)
parts = [
    box('back', (W, T, H), (0, D / 2 - T / 2, 0)),
    box('left', (T, D, H), (-W / 2 + T / 2, 0, 0)),
    box('right', (T, D, H), (W / 2 - T / 2, 0, 0)),
    box('top', (W, D, T), (0, 0, H / 2 - T / 2)),
    box('bottom', (W, D, T), (0, 0, -H / 2 + T / 2)),
]
cell = join('cell', parts)
cell.data.materials.clear()
cell.data.materials.append(inside)
# a front lip so neighbouring compartments read as one welded bank
lip = box('lip_outer', (W, 0.012, H), (0, -D / 2 - 0.006, 0))
hole = box('lip_hole', (W - 0.05, 0.05, H - 0.05), (0, -D / 2 - 0.006, 0))
cut(lip, hole)
apply_all(lip)
bpy.data.objects.remove(hole, do_unlink=True)
paint(lip, steel)
bevel(lip, 0.004, 2)
apply_all(lip)
cell = join('cell', [cell, lip])
smooth(cell)

# the door: a sheet with rolled edges, six louvred vents near the top, a recess for the plate
DW, DH, DT = W - 0.056, H - 0.056, 0.016
door = box('door', (DW, DT, DH), (0, -D / 2 - 0.02, 0), steel)
bevel(door, 0.006, 3)
apply_all(door)
cutters = []
for i in range(6):
    z = DH / 2 - 0.07 - i * 0.022
    c = box(f'vent{i}', (DW * 0.56, 0.05, 0.008), (0, -D / 2 - 0.02, z))
    bevel(c, 0.003, 2)
    apply_all(c)
    cutters.append(c)
vent = join('vents', cutters)
cut(door, vent)
apply_all(door)
bpy.data.objects.remove(vent, do_unlink=True)
paint(door, steel)
# a pressed panel line around the lower half, as on real locker doors
panel = box('door_panel', (DW * 0.72, 0.006, DH * 0.42), (0, -D / 2 - 0.029, -DH * 0.16), steel)
bevel(panel, 0.004, 3)
apply_all(panel)
door = join('door', [door, panel])
smooth(door)
origin_at(door, (-DW / 2, -D / 2 - 0.02, 0))

# brass number plate: a small rounded plate with its front face mapped 0..1 for the number canvas
plate = box('plate', (0.13, 0.006, 0.07), (0, -D / 2 - 0.0315, DH / 2 - 0.21), brass)
bevel(plate, 0.008, 4, 60)
apply_all(plate)
bm = bmesh.new(); bm.from_mesh(plate.data)
uv = bm.loops.layers.uv.verify()
xs = [v.co.x for v in bm.verts]; zs = [v.co.z for v in bm.verts]
x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
for f in bm.faces:
    for l in f.loops:
        l[uv].uv = ((l.vert.co.x - x0) / (x1 - x0), (l.vert.co.z - z0) / (z1 - z0))
bm.to_mesh(plate.data); bm.free()
smooth(plate)
for o in (plate,):
    parent(o, door)

# lift handle: a chrome bar on a round boss, on the right of the door
boss = cyl('handle_boss', 0.016, 0.012, (DW / 2 - 0.05, -D / 2 - 0.034, -0.02), (math.pi / 2, 0, 0), 24, chrome)
bar = box('handle_bar', (0.016, 0.016, 0.075), (DW / 2 - 0.05, -D / 2 - 0.046, -0.045), chrome)
bevel(bar, 0.006, 3)
apply_all(bar)
handle = join('handle', [boss, bar])
smooth(handle)
origin_at(handle, (DW / 2 - 0.05, -D / 2 - 0.034, -0.02))
parent(handle, door)
# two hinges on the left edge
hinges = [cyl(f'hinge{i}', 0.008, 0.06, (-DW / 2 - 0.004, -D / 2 - 0.02, z), (0, 0, 0), 16, dark_steel) for i, z in enumerate((DH / 2 - 0.08, -DH / 2 + 0.08))]
hinge = join('hinges', hinges)
smooth(hinge)
parent(hinge, door)

# ---------------------------------------------------------------- the bench
legs = []
for x in (-0.7, 0.7):
    legs.append(box(f'leg{x}', (0.04, 0.3, 0.04), (x, 0, 0.2)))
    legs.append(box(f'legv{x}a', (0.04, 0.04, 0.42), (x, -0.13, 0.21)))
    legs.append(box(f'legv{x}b', (0.04, 0.04, 0.42), (x, 0.13, 0.21)))
legs.append(box('rail', (1.44, 0.03, 0.03), (0, 0, 0.12)))
for o in legs:
    bevel(o, 0.008, 2)
    apply_all(o)
frame = join('bench_frame', legs)
frame.data.materials.clear(); frame.data.materials.append(dark_steel)
slats = []
for i in range(6):   # six narrow slats with clear gaps, as on a real changing-room bench (the user's reference, 29 Nov 2026)
    s = box(f'slat{i}', (1.7, 0.046, 0.034), (0, -0.145 + i * 0.058, 0.443), wood)
    bevel(s, 0.008, 3)
    apply_all(s)
    slats.append(s)
bench = join('bench', [frame] + slats)
smooth(bench)

# ---------------------------------------------------------------- cardboard box (Coins): flaps closed, a strip of tape
B = 0.28
cb = box('box', (B, B * 0.85, B * 0.75), (0, 0, B * 0.375), card)
bevel(cb, 0.006, 2)
apply_all(cb)
seam = box('box_seam', (0.004, B * 0.86, 0.004), (0, 0, B * 0.75))   # the gap between the top flaps
cut(cb, seam); apply_all(cb); bpy.data.objects.remove(seam, do_unlink=True); paint(cb, card)
smooth(cb)
tp = box('box_tape', (0.06, B * 0.85 + 0.004, 0.003), (0, 0, B * 0.75 + 0.0015), tape)
tp2 = box('box_tape_f', (0.06, 0.003, 0.08), (0, -B * 0.425 - 0.0015, B * 0.75 - 0.04), tape)
tp3 = box('box_tape_b', (0.06, 0.003, 0.08), (0, B * 0.425 + 0.0015, B * 0.75 - 0.04), tape)
tape_o = join('box_tape', [tp, tp2, tp3])

# ---------------------------------------------------------------- the chest: a body, a domed lid on a hinge at the back, gold bands and a lock
CW, CD, CH = 0.34, 0.24, 0.17
body = box('chest', (CW, CD, CH), (0, 0, CH / 2), chest_wood)
bevel(body, 0.012, 3)
apply_all(body)
smooth(body)
bpy.ops.mesh.primitive_cylinder_add(radius=CD / 2, depth=CW, vertices=40, location=(0, 0, CH), rotation=(0, math.pi / 2, 0))
lid = bpy.context.active_object; lid.name = 'chest_lid'
half = box('lid_cut', (CW + 0.1, CD + 0.1, CD), (0, 0, CH - CD / 2))
cut(lid, half); apply_all(lid); bpy.data.objects.remove(half, do_unlink=True)
paint(lid, chest_wood)
bevel(lid, 0.01, 3)
apply_all(lid)
smooth(lid)
origin_at(lid, (0, CD / 2, CH))
bands = []
for x in (-CW / 2 + 0.05, CW / 2 - 0.05):
    bands.append(box(f'band{x}', (0.03, CD + 0.008, CH + 0.004), (x, 0, CH / 2)))
    bpy.ops.mesh.primitive_cylinder_add(radius=CD / 2 + 0.005, depth=0.03, vertices=40, location=(x, 0, CH), rotation=(0, math.pi / 2, 0))
    ring = bpy.context.active_object
    inner = cyl('ring_in', CD / 2 - 0.004, 0.05, (x, 0, CH), (0, math.pi / 2, 0), 40)
    low = box('ring_low', (0.1, CD + 0.1, CD), (x, 0, CH - CD / 2))
    cut(ring, inner); cut(ring, low); apply_all(ring)
    bpy.data.objects.remove(inner, do_unlink=True); bpy.data.objects.remove(low, do_unlink=True)
    ring.name = f'lid_band{x}'
    paint(ring, gold)
    parent(ring, lid)
band_o = join('chest_bands', bands)
band_o.data.materials.clear(); band_o.data.materials.append(gold)
bevel(band_o, 0.003, 2); apply_all(band_o); smooth(band_o)
lock = box('chest_lock', (0.06, 0.02, 0.07), (0, -CD / 2 - 0.01, CH - 0.01), gold)
bevel(lock, 0.008, 3); apply_all(lock); smooth(lock)
key = cyl('keyhole', 0.007, 0.03, (0, -CD / 2 - 0.02, CH - 0.015), (math.pi / 2, 0, 0), 12)
cut(lock, key); apply_all(lock); bpy.data.objects.remove(key, do_unlink=True); paint(lock, gold)

# ---------------------------------------------------------------- the gift package: a box and lid, ribbon both ways, a bow on top
P = 0.26
pb = box('pkg', (P, P, P * 0.8), (0, 0, P * 0.4), pkg_paper)
bevel(pb, 0.006, 2); apply_all(pb); smooth(pb)
pl = box('pkg_lid', (P + 0.02, P + 0.02, 0.06), (0, 0, P * 0.8 + 0.01), pkg_paper)
bevel(pl, 0.008, 3); apply_all(pl); smooth(pl)
rb = [box('rib_a', (0.045, P + 0.026, P * 0.8 + 0.07), (0, 0, P * 0.4 + 0.02)), box('rib_b', (P + 0.026, 0.045, P * 0.8 + 0.07), (0, 0, P * 0.4 + 0.02))]
rib = join('pkg_ribbon', rb)
rib.data.materials.clear(); rib.data.materials.append(ribbon)
loops = []
top = P * 0.8 + 0.045
for s_ in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.055, minor_radius=0.013, major_segments=32, minor_segments=10, location=(0, 0, 0))
    t = bpy.context.active_object
    t.scale = (1, 0.42, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # stand the loop up along X, lean it out and up from the knot
    t.rotation_euler = (math.pi / 2, s_ * math.radians(-35), s_ * math.radians(12))
    t.location = (s_ * 0.05, 0, top + 0.03)
    loops.append(t)
for s_ in (-1, 1):
    tail = box(f'tail{s_}', (0.03, 0.006, 0.08), (s_ * 0.03, -0.02, top - 0.015))
    tail.rotation_euler = (0, s_ * math.radians(30), 0)
    loops.append(tail)
knot = box('knot', (0.04, 0.035, 0.035), (0, 0, top + 0.01))
bevel(knot, 0.01, 3); apply_all(knot)
bow = join('pkg_bow', loops + [knot])
bow.data.materials.clear(); bow.data.materials.append(ribbon)
bpy.ops.object.select_all(action='DESELECT')
bow.select_set(True); bpy.context.view_layer.objects.active = bow
smooth(bow)
for o in (rib, bow):
    parent(o, pl)

# ---------------------------------------------------------------- export
keep = ['cell', 'door', 'plate', 'handle', 'hinges', 'bench', 'box', 'box_tape', 'chest', 'chest_lid', 'chest_bands', 'chest_lock', 'pkg', 'pkg_lid', 'pkg_ribbon', 'pkg_bow'] + [o.name for o in bpy.data.objects if o.name.startswith('lid_band')]
bpy.ops.object.select_all(action='DESELECT')
for n in keep:
    bpy.data.objects[n].select_set(True)
# spread them out only for the preview render; the export keeps each at its own origin (the browser places them)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_materials='EXPORT')
print('EXPORTED', OUT)

if PREVIEW:
    shift = {'bench': (0, 1.2, 0), 'box': (-0.7, -0.6, 0), 'box_tape': (-0.7, -0.6, 0), 'chest': (0, -0.6, 0), 'chest_bands': (0, -0.6, 0), 'chest_lock': (0, -0.6, 0), 'chest_lid': (0, -0.6, 0),
             'pkg': (0.7, -0.6, 0), 'pkg_lid': (0.7, -0.6, 0)}
    for n, d in shift.items():
        bpy.data.objects[n].location += Vector(d)
    for n in ('cell', 'door'):
        bpy.data.objects[n].location += Vector((0, 0, 0.9))
    bpy.data.objects['chest_lid'].rotation_euler.x = -0.5
    bpy.ops.object.camera_add(location=(1.6, -2.6, 1.6))
    cam = bpy.context.active_object
    d = Vector((0, -0.1, 0.45)) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    bpy.ops.object.light_add(type='AREA', location=(1, -2, 3)); bpy.context.active_object.data.energy = 600; bpy.context.active_object.data.size = 3
    bpy.ops.object.light_add(type='AREA', location=(-2, -1, 2)); bpy.context.active_object.data.energy = 200
    world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.05, 0.06, 0.08, 1)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.cycles.device = 'CPU'
    scene.render.resolution_x, scene.render.resolution_y = 1100, 800
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', PREVIEW)
