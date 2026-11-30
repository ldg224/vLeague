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
def node(nt, kind, **inp):
    n = nt.nodes.new(kind)
    for k, v in inp.items(): n.inputs[k].default_value = v
    return n
def mul(nt, a, b):          # colour a times colour b
    m = nt.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = 'MULTIPLY'; m.inputs[0].default_value = 1.0
    nt.links.new(a, m.inputs[6]); nt.links.new(b, m.inputs[7]); return m.outputs[2]
def wear(m, scuff=0.12, grime=0.55):
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    base = node(nt, 'ShaderNodeRGB'); base.outputs[0].default_value = tuple(b.inputs['Base Color'].default_value)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    # grime: ambient occlusion darkens the vents, seams and corners
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.04; ao.samples = 8
    aor = nt.nodes.new('ShaderNodeValToRGB'); aor.color_ramp.elements[0].color = (grime, grime, grime, 1); aor.color_ramp.elements[1].color = (1, 1, 1, 1)
    L(ao.outputs['AO'], aor.inputs['Fac'])
    # scuffs: long thin streaks, a touch lighter and rougher (worn paint)
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 14)
    L(tc.outputs['Object'], mp.inputs['Vector'])
    sn = node(nt, 'ShaderNodeTexNoise', Scale=22.0, Detail=12.0, Roughness=0.7)
    L(mp.outputs['Vector'], sn.inputs['Vector'])
    sr = nt.nodes.new('ShaderNodeValToRGB'); sr.color_ramp.elements[0].position = 0.62; sr.color_ramp.elements[1].position = 0.7
    L(sn.outputs['Fac'], sr.inputs['Fac'])
    lighten = nt.nodes.new('ShaderNodeMix'); lighten.data_type = 'RGBA'; lighten.blend_type = 'SCREEN'
    sm = nt.nodes.new('ShaderNodeMath'); sm.operation = 'MULTIPLY'; sm.inputs[1].default_value = scuff
    L(sr.outputs['Color'], sm.inputs[0]); L(sm.outputs[0], lighten.inputs[0])
    L(base.outputs[0], lighten.inputs[6]); lighten.inputs[7].default_value = (0.8, 0.8, 0.8, 1)
    # a slow, large mottle so no two doors are quite the same tone
    mo = node(nt, 'ShaderNodeTexNoise', Scale=1.6, Detail=3.0)
    L(tc.outputs['Object'], mo.inputs['Vector'])
    mor = nt.nodes.new('ShaderNodeValToRGB'); mor.color_ramp.elements[0].color = (0.9, 0.9, 0.9, 1); mor.color_ramp.elements[1].color = (1.06, 1.06, 1.06, 1)
    L(mo.outputs['Fac'], mor.inputs['Fac'])
    col = mul(nt, mul(nt, lighten.outputs[2], aor.outputs['Color']), mor.outputs['Color'])
    L(col, b.inputs['Base Color'])
    # sheen varies across the surface, and the scuffs are rougher
    rn = node(nt, 'ShaderNodeTexNoise', Scale=9.0, Detail=4.0)
    L(tc.outputs['Object'], rn.inputs['Vector'])
    rr = node(nt, 'ShaderNodeMapRange', **{'To Min': 0.45, 'To Max': 0.66}); L(rn.outputs['Fac'], rr.inputs['Value'])
    ra = nt.nodes.new('ShaderNodeMath'); ra.operation = 'ADD'; ra.use_clamp = True
    L(rr.outputs['Result'], ra.inputs[0]); sm2 = nt.nodes.new('ShaderNodeMath'); sm2.operation = 'MULTIPLY'; sm2.inputs[1].default_value = 0.25
    L(sr.outputs['Color'], sm2.inputs[0]); L(sm2.outputs[0], ra.inputs[1]); L(ra.outputs[0], b.inputs['Roughness'])
    # orange peel: the fine dimpling of powder coat, only seen in the highlights
    pe = node(nt, 'ShaderNodeTexNoise', Scale=900.0, Detail=1.0)
    L(tc.outputs['Object'], pe.inputs['Vector'])
    bu = node(nt, 'ShaderNodeBump', Strength=0.05, Distance=0.0005); L(pe.outputs['Fac'], bu.inputs['Height'])
    L(bu.outputs['Normal'], b.inputs['Normal'])
wear(paint)
inside = bpy.data.materials['locker_inside'].node_tree.nodes['Principled BSDF']
inside.inputs['Base Color'].default_value = srgb('#cfc6b6' if PAINT == 'cream' else '#183c78')
wear(bpy.data.materials['locker_inside'], scuff=0.06, grime=0.35)

# ---- the bank: cell + door (with its handle, hinges and plate) for each locker
cell, door = src['cell'], src['door']
zmin = min((cell.matrix_world @ Vector(c)).z for c in cell.bound_box)
open_days = {1, 2, 4, 5, 6, 7, 8, 10, 11}   # 3 and 9 were missed
TODAY = 12
plate_mat = bpy.data.materials['brass']
def wood(m, dark, light, scale=5.0):
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    tc = nt.nodes.new('ShaderNodeTexCoord')
    wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'Z'
    for k, v in (('Scale', scale), ('Distortion', 9.0), ('Detail', 6.0), ('Detail Scale', 1.5)): wv.inputs[k].default_value = v
    L(tc.outputs['Object'], wv.inputs['Vector'])
    fn = nt.nodes.new('ShaderNodeTexNoise'); fn.inputs['Scale'].default_value = 140.0; fn.inputs['Detail'].default_value = 3
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 18); L(tc.outputs['Object'], mp.inputs['Vector']); L(mp.outputs['Vector'], fn.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = srgb(dark); cr.color_ramp.elements[1].color = srgb(light)
    mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MULTIPLY_ADD'; mx.inputs[1].default_value = 0.8
    L(wv.outputs['Fac'], mx.inputs[0]); mf = nt.nodes.new('ShaderNodeMath'); mf.operation = 'MULTIPLY'; mf.inputs[1].default_value = 0.25
    L(fn.outputs['Fac'], mf.inputs[0]); L(mf.outputs[0], mx.inputs[2]); L(mx.outputs[0], cr.inputs['Fac'])
    L(cr.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.5; b.inputs['Coat Weight'].default_value = 0.3; b.inputs['Coat Roughness'].default_value = 0.25
    bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.06; L(mx.outputs[0], bu.inputs['Height']); L(bu.outputs['Normal'], b.inputs['Normal'])
wood(bpy.data.materials['chest_wood'], '#4a2610', '#7a4522', 3.0)
wood(bpy.data.materials['wood'], '#8a5a2b', '#d0a46c', 3.0)      # the bench slats too
def worn_metal(m, colour, rough=0.3):
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    b.inputs['Base Color'].default_value = srgb(colour); b.inputs['Metallic'].default_value = 1.0
    tc = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 60.0; n.inputs['Detail'].default_value = 8
    L(tc.outputs['Object'], n.inputs['Vector'])
    r = nt.nodes.new('ShaderNodeMapRange'); r.inputs['To Min'].default_value = rough - 0.12; r.inputs['To Max'].default_value = rough + 0.2
    L(n.outputs['Fac'], r.inputs['Value']); L(r.outputs['Result'], b.inputs['Roughness'])
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.02; ao.inputs['Color'].default_value = srgb(colour)
    L(ao.outputs['Color'], b.inputs['Base Color'])
worn_metal(bpy.data.materials['gold'], '#c9973a', 0.32)
bb_ = plate_mat.node_tree.nodes['Principled BSDF']; bb_.inputs['Base Color'].default_value = srgb('#d9b25a'); bb_.inputs['Metallic'].default_value = 0.85; bb_.inputs['Roughness'].default_value = 0.42   # satin brass
import os
BOLD = next((bpy.data.fonts.load(f) for f in ('C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/segoeuib.ttf') if os.path.exists(f)), None)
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
        d.data = d.data.copy(); d.data.materials[0] = gm; wear(gm, scuff=0.08)
    d.rotation_mode = 'XYZ'
    if day in open_days:
        d.rotation_euler.z = math.radians(random.choice((-125, -110, -95, -70, -50)) + random.uniform(-8, 8))
    if day == TODAY:
        d.rotation_euler.z = math.radians(-118)
        for n in ('chest', 'chest_lid', 'chest_bands', 'chest_lock'):
            o = src[n]; o.location = o.location + off + Vector((0, 0.12, zmin + 0.01))
        li = bpy.data.lights.new('in', 'POINT'); li.energy = 16; li.color = srgb('#ffb45e')[:3]; li.shadow_soft_size = 0.05
        li.use_soft_falloff = True; lo = bpy.data.objects.new('in', li); lo.visible_glossy = False; lo.visible_camera = False; lo.location = off + Vector((0, 0.0, zmin + 0.45)); bpy.context.collection.objects.link(lo)
        # the glow spilling out: a warm panel just inside the opening, facing out, lighting the door's inside face and the ledge below
        sp = bpy.data.lights.new('spill', 'AREA'); sp.energy = 5; sp.size = 0.36; sp.size_y = 0.4; sp.color = srgb('#ffb45e')[:3]
        so = bpy.data.objects.new('spill', sp); so.location = off + Vector((0, -0.05, zmin + 0.28)); so.rotation_euler = (math.radians(-90), 0, 0)
        so.visible_camera = False; so.visible_glossy = False; bpy.context.collection.objects.link(so)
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
led_blue = mat('led', '#ffffff', 0.5, emit='#5aa2ff' if PAINT == 'blue' else '#fff1d8', strength=38)
led_warm = mat('led_warm', '#ffffff', 0.5, emit='#ffd9a8', strength=45)
track = mat('track', '#202226', 0.4, 0.8)

cube('floor', (14, 10, 0.02), (0, -3.5, -0.01), concrete)
cube('wall', (14, 0.05, 5), (0, 0.55, 2.5), wall)
cube('ceiling', (14, 10, 0.05), (0, -3.5, 2.9), ceil)
cube('side_wall', (0.05, 10, 5), (-3.2, -3.5, 2.5), wall)
cube('plinth', (BANK_W, 0.42, BASE - 0.03), (0, 0.27, (BASE - 0.03) / 2 + 0.03), plinth)   # set back so the LED hides under the lockers' lip
lb = cube('led_bank', (BANK_W - 0.02, 0.012, 0.008), (0, 0.2, 0.025), led_blue); lb.visible_camera = False
cove = cube('led_cove', (BANK_W, 0.012, 0.008), (0, 0.3, BASE + ROWS * H + 0.04), led_warm); cove.visible_camera = False   # on top of the cap, washing up the wall
cube('cap', (BANK_W + 0.04, 0.78, 0.03), (0, 0.11, BASE + ROWS * H + 0.015), plinth)

# the bench: timber slats on black steel, an LED glow under the seat
bench = src['bench']; bench.location = (place(TODAY).x + 0.35, -1.75, bench.location.z); bpy.context.view_layer.update()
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
wire_pts = []
for i in range(34):
    x = -BANK_W / 2 + i * BANK_W / 33
    sag = 0.05 * math.sin(math.pi * ((i % 6) / 5))
    wire_pts.append((x, -0.285, TOPZ - sag + 0.014))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.011, location=(x, -0.285, TOPZ - sag))
    bpy.context.object.data.materials.append(mat(f'bulb{i}', '#ffffff', emit=cols[i % 5], strength=8)); bpy.context.object.visible_glossy = False

wc = bpy.data.curves.new('wire', 'CURVE'); wc.dimensions = '3D'; wc.bevel_depth = 0.0012
spl = wc.splines.new('NURBS'); spl.points.add(len(wire_pts) - 1); spl.use_endpoint_u = True; spl.order_u = 3
for pt, (x, y, z) in zip(spl.points, wire_pts): pt.co = (x, y, z, 1)
wo = bpy.data.objects.new('wire', wc); wc.materials.append(mat('wire_mat', '#151515', 0.5)); bpy.context.collection.objects.link(wo)

# ---- camera: low, three-quarter, along the bank; shallow depth of field on today's locker
cam = bpy.data.cameras.new('cam'); cam.lens = 50
co = bpy.data.objects.new('cam', cam); bpy.context.collection.objects.link(co); bpy.context.scene.camera = co
focus = HERO + Vector((0, 0.15, 0))   # the chest
aim = HERO + Vector((0.12, 0, -0.03))
co.location = HERO + Vector((1.5, -4.7, -0.12))
co.rotation_euler = (aim - co.location).to_track_quat('-Z', 'Y').to_euler()
cam.dof.use_dof = True; cam.dof.focus_distance = (focus - co.location).length; cam.dof.aperture_fstop = 1.4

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
# a soft glow round the brightest things (the bulbs, the glint on the brass), like a real lens
try:
    tree = bpy.data.node_groups.new('comp', 'CompositorNodeTree')
    rl = tree.nodes.new('CompositorNodeRLayers'); gl = tree.nodes.new('CompositorNodeGlare'); out = tree.nodes.new('NodeGroupOutput')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    for k, v in (('Type', 'Fog Glow'), ('Quality', 'High'), ('Threshold', 0.9), ('Strength', 0.6), ('Size', 0.6)):
        try: gl.inputs[k].default_value = v
        except Exception as e: print('glare input', k, e)
    tree.links.new(rl.outputs['Image'], gl.inputs['Image']); tree.links.new(gl.outputs['Image'], out.inputs[0])
    sc.compositing_node_group = tree; sc.render.use_compositing = True; print('GLARE on')
except Exception as e: print('GLARE failed', e)
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print('DONE', OUT)
