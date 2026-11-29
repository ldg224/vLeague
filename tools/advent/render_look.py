# S-53 Advent: a Cycles test render of the locker room's target look (the user's reference, 29 Nov 2026: a modern changing room with
# LED strips under the lockers and bench glowing on a polished concrete floor, warm downlights, a slatted timber bench, a dark wall above).
#   blender -b --python tools/advent/render_look.py -- assets/advent/advent.glb out.png [cream|blue] [samples]
import bpy, sys, math, random
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUT = argv[0], argv[1]
PAINT = argv[2] if len(argv) > 2 else 'blue'
SAMPLES = int(argv[3]) if len(argv) > 3 else 96
random.seed(7)

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=GLB)
src = {o.name: o for o in bpy.data.objects}
for n in ('box', 'box_tape', 'pkg', 'pkg_lid', 'pkg_bow', 'pkg_ribbon'):
    src[n].hide_render = True

COLS, ROWS, W, H, BASE = 8, 3, 0.46, 0.56, 0.15

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]

def mat(name, colour, rough=0.5, metal=0.0, emit=None, strength=0.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(colour)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    if emit:
        b.inputs['Emission Color'].default_value = srgb(emit)
        b.inputs['Emission Strength'].default_value = strength
    return m

# ---- locker paint: powder-coated steel, a satin finish
paint = bpy.data.materials['locker_paint']
pb = paint.node_tree.nodes['Principled BSDF']
pb.inputs['Base Color'].default_value = srgb('#e9e1d2' if PAINT == 'cream' else '#1f4f9e')
pb.inputs['Roughness'].default_value = 0.42
pb.inputs['Metallic'].default_value = 0.0
pb.inputs['Coat Weight'].default_value = 0.15
pb.inputs['Coat Roughness'].default_value = 0.4
pb.inputs['Roughness'].default_value = 0.55   # powder coat, satin, not gloss
inside = bpy.data.materials['locker_inside'].node_tree.nodes['Principled BSDF']
inside.inputs['Base Color'].default_value = srgb('#cfc6b6' if PAINT == 'cream' else '#183c78')

# ---- the bank: cell + door (with its handle, hinges and plate) for each locker
cell, door = src['cell'], src['door']
zmin = min((cell.matrix_world @ Vector(c)).z for c in cell.bound_box)
open_days = {1, 2, 4, 5, 6}   # 3 was missed
TODAY = 7
plate_mat = bpy.data.materials['brass']
bb_ = plate_mat.node_tree.nodes['Principled BSDF']; bb_.inputs['Base Color'].default_value = srgb('#d9b25a'); bb_.inputs['Metallic'].default_value = 0.85; bb_.inputs['Roughness'].default_value = 0.42   # satin brass
import os
BOLD = next((bpy.data.fonts.load(f) for f in (r'C:\Windows\Fontsrialbd.ttf', r'C:\Windows\Fonts\segoeuib.ttf') if os.path.exists(f)), None)
num_mat = mat('engrave', '#0d0905', 0.75)

def place(day):
    i = day - 1; col, row = i % COLS, ROWS - 1 - i // COLS
    return Vector(((col - (COLS - 1) / 2) * W, 0, BASE + row * H - zmin))

for day in range(1, COLS * ROWS + 1):
    off = place(day)
    c = cell.copy(); c.location = cell.location + off; bpy.context.collection.objects.link(c)
    d = door.copy(); d.location = door.location + off; bpy.context.collection.objects.link(d)
    for ch in door.children:
        k = ch.copy(); k.parent = d; k.matrix_parent_inverse = ch.matrix_parent_inverse.copy(); bpy.context.collection.objects.link(k)
        if ch.name.startswith('plate'):
            bpy.ops.object.text_add(location=(0, 0, 0))
            t = bpy.context.object; t.data.body = str(day); t.data.align_x = 'CENTER'; t.data.align_y = 'CENTER'
            t.data.size = 0.052; t.data.extrude = 0.0012; t.data.font = BOLD; t.data.materials.append(num_mat)
            t.parent = k; t.location = (0, -0.0035, 0); t.rotation_euler = (math.pi / 2, 0, 0)
    if day == 24:
        gm = mat('gold_paint', '#d4a73a', 0.3, 0.9)
        d.data = d.data.copy(); d.data.materials[0] = gm
    d.rotation_mode = 'XYZ'
    if day in open_days:
        d.rotation_euler.z = math.radians(-112 + random.uniform(-6, 6))
    if day == TODAY:
        d.rotation_euler.z = math.radians(-118)
        for n in ('chest', 'chest_lid', 'chest_bands', 'chest_lock'):
            o = src[n]; o.location = o.location + off + Vector((0, 0.12, zmin + 0.01))
        li = bpy.data.lights.new('in', 'POINT'); li.energy = 10; li.color = srgb('#ffc27a')[:3]; li.shadow_soft_size = 0.05
        li.use_soft_falloff = True; lo = bpy.data.objects.new('in', li); lo.visible_glossy = False; lo.visible_camera = False; lo.location = off + Vector((0, 0.0, zmin + 0.45)); bpy.context.collection.objects.link(lo)
for n in ('cell', 'door'):
    src[n].hide_render = True
    for ch in src[n].children: ch.hide_render = True
src['door'].hide_set(True)

# ---- room: polished concrete floor, a plinth with an LED strip tucked under, a dark wall above and a ceiling with track spots
BANK_W = COLS * W
def cube(name, size, loc, m):
    bpy.ops.mesh.primitive_cube_add(location=loc); o = bpy.context.object; o.name = name
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2); o.data.materials.append(m); return o

concrete = bpy.data.materials.new('concrete'); concrete.use_nodes = True
nt = concrete.node_tree; b = nt.nodes['Principled BSDF']
tc = nt.nodes.new('ShaderNodeTexCoord')
n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 3.0; n1.inputs['Detail'].default_value = 8; n1.inputs['Roughness'].default_value = 0.6
n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 40.0; n2.inputs['Detail'].default_value = 4
ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = srgb('#5e5a53'); ramp.color_ramp.elements[1].color = srgb('#8d887e')
rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.12; rr.inputs['To Max'].default_value = 0.42
bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.04
nt.links.new(tc.outputs['Object'], n1.inputs['Vector']); nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])
nt.links.new(n1.outputs['Fac'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
nt.links.new(n1.outputs['Fac'], rr.inputs['Value']); nt.links.new(rr.outputs['Result'], b.inputs['Roughness'])
nt.links.new(n2.outputs['Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
b.inputs['Coat Weight'].default_value = 0.35; b.inputs['Coat Roughness'].default_value = 0.15

wall = mat('wall', '#14171d' if PAINT == 'blue' else '#3a1c20', 0.85)
ceil = mat('ceiling', '#d9d6d0', 0.9)
plinth = mat('plinth', '#1b1d22', 0.6)
led_blue = mat('led', '#ffffff', 0.5, emit='#8fc3ff' if PAINT == 'blue' else '#fff1d8', strength=420)
led_warm = mat('led_warm', '#ffffff', 0.5, emit='#ffd9a8', strength=45)
track = mat('track', '#202226', 0.4, 0.8)

cube('floor', (14, 10, 0.02), (0, -3.5, -0.01), concrete)
cube('wall', (14, 0.05, 5), (0, 0.55, 2.5), wall)
cube('ceiling', (14, 10, 0.05), (0, -3.5, 2.9), ceil)
cube('side_wall', (0.05, 10, 5), (-3.2, -3.5, 2.5), wall)
cube('plinth', (BANK_W, 0.42, BASE - 0.03), (0, 0.27, (BASE - 0.03) / 2 + 0.03), plinth)   # set back so the LED hides under the lockers' lip
lb = cube('led_bank', (BANK_W - 0.02, 0.012, 0.008), (0, 0.1, 0.02), led_blue); lb.visible_camera = False
cove = cube('led_cove', (BANK_W, 0.012, 0.008), (0, 0.3, BASE + ROWS * H + 0.04), led_warm); cove.visible_camera = False   # on top of the cap, washing up the wall
cube('cap', (BANK_W + 0.04, 0.78, 0.03), (0, 0.11, BASE + ROWS * H + 0.015), plinth)

# the bench: timber slats on black steel, an LED glow under the seat
bench = src['bench']; bench.location = (0.2, -1.15, bench.location.z); bpy.context.view_layer.update()
bb = [bench.matrix_world @ Vector(c) for c in bench.bound_box]; bc = sum(bb, Vector()) / 8
bpy.data.materials['wood'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb('#c79a62')
bpy.data.materials['wood'].node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55
lbe = cube('led_bench', (bench.dimensions.x * 0.9, 0.01, 0.006), (bc.x, bc.y, max(v.z for v in bb) - 0.06), led_warm); lbe.visible_camera = False

# Lit like the stadium hero renders (v2/blender/render_hero.py, which the user loved): a few big deliberate lights, not one per locker.
# key: a big soft panel high and front-left; rim: a hard strip from the right, grazing along the doors so every edge and vent catches a line;
# a faint warm fill; the rest of the room falls to dark. The practicals (LED under the bank, today's locker, fairy lights) do the colour.
def area(name, loc, target, energy, size, color, sy=None, shape='RECTANGLE'):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.color = color; d.shape = shape; d.size = size; d.size_y = sy or size
    o = bpy.data.objects.new(name, d); bpy.context.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
HERO = place(TODAY) + Vector((0, -0.25, zmin + 0.24))
# one real source: a long ceiling batten over where you'd stand, running along the bank. It lights the doors and is what the brass
# reflects, so the plate under it shines most and the plates along the row fade with the doors (the user: "the lighting has no logic").
BAT = Vector((HERO.x - 0.1, -1.3, 2.6))
k = area('key', BAT, HERO + Vector((0, 0, -0.05)), 16, 0.5, (1.0, 0.92, 0.82), shape='DISK')   # one downlight on today's locker: it and its plate are brightest, the rest fall away
k.data.spread = math.radians(70)
cube('can', (0.14, 0.14, 0.1), BAT + Vector((0, 0, 0.07)), track)
area('rim', HERO + Vector((2.6, -0.35, 0.7)), HERO + Vector((-0.6, 0, -0.1)), 140, 0.25, (0.78, 0.87, 1.0), 2.2)
area('fill', HERO + Vector((0.8, -3.0, -0.2)), HERO, 6, 2.5, (1.0, 0.9, 0.8), shape='DISK')
# fairy lights draped along the cap
TOPZ = BASE + ROWS * H + 0.035
cols = ['#ff5a5a', '#ffd36b', '#6bff9a', '#6bb8ff', '#ff8ae6']
for i in range(34):
    x = -BANK_W / 2 + i * BANK_W / 33
    sag = 0.05 * math.sin(math.pi * ((i % 6) / 5))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.011, location=(x, -0.285, TOPZ - sag))
    bpy.context.object.data.materials.append(mat(f'bulb{i}', '#ffffff', emit=cols[i % 5], strength=8)); bpy.context.object.visible_glossy = False

# ---- camera: low, three-quarter, along the bank; shallow depth of field on today's locker
cam = bpy.data.cameras.new('cam'); cam.lens = 85
co = bpy.data.objects.new('cam', cam); bpy.context.collection.objects.link(co); bpy.context.scene.camera = co
focus = HERO + Vector((0, 0.15, 0))   # the chest
co.location = HERO + Vector((1.9, -4.6, -0.25))
co.rotation_euler = (focus - co.location).to_track_quat('-Z', 'Y').to_euler()
cam.dof.use_dof = True; cam.dof.focus_distance = (focus - co.location).length; cam.dof.aperture_fstop = 2.0

sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
        try:
            prefs.compute_device_type = t; prefs.get_devices()
            if any(d.type == t for d in prefs.devices):
                for d in prefs.devices: d.use = True
                sc.cycles.device = 'GPU'; print('GPU', t); break
        except Exception: pass
except Exception: pass
sc.render.resolution_x, sc.render.resolution_y = (640, 360) if SAMPLES < 40 else (1280, 720); sc.cycles.max_bounces = 8
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = 0.0
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.02
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('DONE', OUT)
