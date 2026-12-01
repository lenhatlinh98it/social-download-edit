"""The WhatIf Blender kit: what every 3D shot of a story uses (run inside Blender by whatif.py, `blender -b -P`).

A story's Blender shot is a Python script body that builds a scene with these helpers, keys the camera (and anything
moving) over frames 1..FRAMES, and stops; the runner renders it. The look matches the 2D drawings: flat cel shading
(three tones), warm ink lines (Freestyle), distance fog, a gradient sky, motion blur. People are the 2D cut-out
drawings on cards that turn to the camera (CARDS["name"] is a PNG made from cast.js).

Names available to the shot script: bpy, math, random, FRAMES, FPS, CARDS, and every function below.
"""
import math
import os
import random

import bpy

INK_HEX = "#1b1013"
_mats = {}
STATE = {"fog": "#d9804c", "fog_near": 40.0, "fog_far": 300.0}
CARDS = {}          # person name -> PNG path (set by the runner)


def lin(hexs):
    h = hexs.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def setup(frames, fps=30, scale=0.5, blur=True):
    """An empty Eevee scene, 9:16; `scale` renders smaller and faster (the frames are scaled up after)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE_NEXT"
    scn.render.resolution_x, scn.render.resolution_y = 1080, 1920
    scn.render.resolution_percentage = int(scale * 100)
    scn.render.fps = fps
    scn.frame_start, scn.frame_end = 1, frames
    scn.view_settings.view_transform = "Standard"
    scn.render.use_motion_blur = blur
    scn.render.motion_blur_shutter = 0.5
    scn.render.image_settings.file_format = "PNG"
    _mats.clear()
    return scn


def fog(color="#d9804c", near=40, far=300):
    """Things fade to this colour with distance (set before making materials)."""
    STATE.update(fog=color, fog_near=near, fog_far=far)


def toon(hexs, glow=0.0):
    """Flat cel material: light in three steps times the colour, faded to the fog by distance. glow > 0: lit."""
    key = (hexs, glow, STATE["fog"])
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new("toon_" + hexs)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    N, L = nt.nodes.new, nt.links.new
    out, em = N("ShaderNodeOutputMaterial"), N("ShaderNodeEmission")
    mul = N("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"
    mul.inputs[0].default_value = 1.0
    mul.inputs[7].default_value = (*lin(hexs), 1)
    if glow:
        mul.inputs[6].default_value = (1 + glow, 1 + glow, 1 + glow, 1)
    else:
        dif, s2r, ramp = N("ShaderNodeBsdfDiffuse"), N("ShaderNodeShaderToRGB"), N("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        el = ramp.color_ramp.elements
        el[0].position, el[0].color = 0.0, (0.42, 0.42, 0.42, 1)
        el[1].position, el[1].color = 0.18, (0.72, 0.72, 0.72, 1)
        el.new(0.45).color = (1, 1, 1, 1)
        L(dif.outputs[0], s2r.inputs[0]); L(s2r.outputs[0], ramp.inputs[0]); L(ramp.outputs[0], mul.inputs[6])
    cam, mr = N("ShaderNodeCameraData"), N("ShaderNodeMapRange")
    mr.inputs[1].default_value, mr.inputs[2].default_value = STATE["fog_near"], STATE["fog_far"]
    fg = N("ShaderNodeMix"); fg.data_type = "RGBA"
    fg.inputs[7].default_value = (*lin(STATE["fog"]), 1)
    L(cam.outputs["View Distance"], mr.inputs[0]); L(mr.outputs[0], fg.inputs[0])
    L(mul.outputs[2], fg.inputs[6]); L(fg.outputs[2], em.inputs[0]); L(em.outputs[0], out.inputs[0])
    _mats[key] = m
    return m


def _new(op, color, loc, scale, rot, parent, glow, **kw):
    op(location=loc, rotation=rot, **kw)
    o = bpy.context.active_object
    o.scale = scale
    o.data.materials.append(toon(color, glow))
    if parent:
        o.parent = parent
    return o


def box(color, loc, size=(1, 1, 1), rot=(0, 0, 0), parent=None, glow=0.0):
    """A box `size` metres wide/deep/high (x, y, z), centred at loc."""
    return _new(bpy.ops.mesh.primitive_cube_add, color, loc, tuple(s / 2 for s in size), rot, parent, glow)


def cyl(color, loc, r=1.0, h=1.0, rot=(0, 0, 0), parent=None, sides=16, glow=0.0):
    return _new(bpy.ops.mesh.primitive_cylinder_add, color, loc, (r, r, h / 2), rot, parent, glow, vertices=sides)


def ball(color, loc, r=1.0, parent=None, glow=0.0, smooth=2):
    return _new(bpy.ops.mesh.primitive_ico_sphere_add, color, loc, (r, r, r), (0, 0, 0), parent, glow, subdivisions=smooth)


def cone(color, loc, r=1.0, h=1.0, rot=(0, 0, 0), parent=None, sides=12):
    return _new(bpy.ops.mesh.primitive_cone_add, color, loc, (r, r, h / 2), rot, parent, 0.0, vertices=sides)


def ground(color="#7a7d82", size=600, loc=(0, 0, 0)):
    return _new(bpy.ops.mesh.primitive_plane_add, color, loc, (size, size, 1), (0, 0, 0), None, 0.0, size=1)


def group(name="g", loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    return o


def sky(bottom="#f6b766", top="#2a1838", mid=None, strength=1.0):
    """A sky: a gradient from the horizon colour up to the top colour (mid: optional colour in between)."""
    w = bpy.data.worlds.new("sky")
    bpy.context.scene.world = w
    w.use_nodes = True
    wn = w.node_tree
    for n in list(wn.nodes):
        wn.nodes.remove(n)
    tc, sep, r = wn.nodes.new("ShaderNodeTexCoord"), wn.nodes.new("ShaderNodeSeparateXYZ"), wn.nodes.new("ShaderNodeValToRGB")
    bg, wo = wn.nodes.new("ShaderNodeBackground"), wn.nodes.new("ShaderNodeOutputWorld")
    r.color_ramp.elements[0].position, r.color_ramp.elements[0].color = 0.0, (*lin(bottom), 1)
    r.color_ramp.elements[1].position, r.color_ramp.elements[1].color = 0.55, (*lin(top), 1)
    if mid:
        r.color_ramp.elements.new(0.2).color = (*lin(mid), 1)
    bg.inputs[1].default_value = strength
    wn.links.new(tc.outputs["Generated"], sep.inputs[0]); wn.links.new(sep.outputs[2], r.inputs[0])
    wn.links.new(r.outputs[0], bg.inputs[0]); wn.links.new(bg.outputs[0], wo.inputs[0])


def sun(energy=4.0, pitch=62, yaw=-150, color="#ffffff"):
    s = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    s.data.energy = energy
    s.data.color = lin(color)
    s.rotation_euler = (math.radians(pitch), 0, math.radians(yaw))
    bpy.context.scene.collection.objects.link(s)
    return s


def lamp(loc, color="#ffd98a", energy=800, radius=0.3):
    l = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
    l.data.energy, l.data.color, l.data.shadow_soft_size = energy, lin(color), radius
    l.location = loc
    bpy.context.scene.collection.objects.link(l)
    return l


def _noline():
    c = bpy.data.collections.get("NoLine")
    if not c:
        c = bpy.data.collections.new("NoLine")
        bpy.context.scene.collection.children.link(c)
    return c


def card(name, loc, height=1.8, parent=None, tint="#ffffff"):
    """A person: the 2D drawing CARDS[name] on a card `height` metres tall, feet at loc, always facing the camera."""
    path = CARDS[name]
    img = bpy.data.images.load(path)
    m = bpy.data.materials.new("card_" + name)
    m.use_nodes = True
    hn = m.node_tree
    for n in list(hn.nodes):
        hn.nodes.remove(n)
    it, em, tr = hn.nodes.new("ShaderNodeTexImage"), hn.nodes.new("ShaderNodeEmission"), hn.nodes.new("ShaderNodeBsdfTransparent")
    mix, out, ti = hn.nodes.new("ShaderNodeMixShader"), hn.nodes.new("ShaderNodeOutputMaterial"), hn.nodes.new("ShaderNodeMix")
    it.image = img
    ti.data_type, ti.blend_type = "RGBA", "MULTIPLY"
    ti.inputs[0].default_value = 1.0
    ti.inputs[7].default_value = (*lin(tint), 1)
    hn.links.new(it.outputs["Color"], ti.inputs[6]); hn.links.new(ti.outputs[2], em.inputs[0])
    hn.links.new(it.outputs["Alpha"], mix.inputs[0]); hn.links.new(tr.outputs[0], mix.inputs[1])
    hn.links.new(em.outputs[0], mix.inputs[2]); hn.links.new(mix.outputs[0], out.inputs[0])
    if hasattr(m, "surface_render_method"):
        m.surface_render_method = "DITHERED"
    w = height * img.size[0] / max(img.size[1], 1)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0))
    o = bpy.context.active_object
    o.scale = (w, height, 1)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(m)
    o.location = (loc[0], loc[1], loc[2] + height / 2)
    if parent:
        o.parent = parent
    for c in list(o.users_collection):
        c.objects.unlink(o)
    _noline().objects.link(o)
    o["is_card"] = True
    o["h"] = height        # the card is a flat plane (no z size): keep its height for placing it by the feet
    return o


def camera(lens=28):
    """The camera and the point it looks at; key both with key(cam, f, loc) / key(target, f, loc)."""
    scn = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scn.collection.objects.link(cam)
    scn.camera = cam
    cam.data.lens = lens
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 36
    cam.data.clip_end = 2000
    tgt = group("target")
    tc = cam.constraints.new("TRACK_TO")
    tc.target, tc.track_axis, tc.up_axis = tgt, "TRACK_NEGATIVE_Z", "UP_Y"
    for o in bpy.context.scene.objects:      # every person card turns to the camera
        if o.get("is_card"):
            cc = o.constraints.new("TRACK_TO")
            cc.target, cc.track_axis, cc.up_axis = cam, "TRACK_Z", "UP_Y"
    return cam, tgt


def key(o, f, loc=None, rot=None):
    if loc is not None:
        o.location = loc
        o.keyframe_insert("location", frame=f)
    if rot is not None:
        o.rotation_euler = rot
        o.keyframe_insert("rotation_euler", frame=f)


def shake(t, amp=0.08):
    """Handheld wobble at time t (seconds): an (x, z) offset."""
    return (amp * (math.sin(t * 31) + 0.6 * math.sin(t * 57 + 1)), amp * 0.8 * math.sin(t * 43 + 2))


def ink(thickness=2.6):
    """Warm ink outlines on every edge and silhouette (people cards excluded)."""
    scn = bpy.context.scene
    scn.render.use_freestyle = True
    scn.render.line_thickness_mode = "ABSOLUTE"
    scn.render.line_thickness = thickness
    fs = scn.view_layers[0].freestyle_settings
    ls = fs.linesets[0] if len(fs.linesets) else fs.linesets.new("ink")
    ls.select_by_collection = True
    ls.collection = _noline()
    ls.collection_negation = "EXCLUSIVE"
    ls.select_silhouette = ls.select_border = ls.select_crease = True
    if ls.linestyle is None:
        ls.linestyle = bpy.data.linestyles.new("ink")
    ls.linestyle.color = lin(INK_HEX)
    ls.linestyle.thickness = thickness


# ---------- ready-made builders (all return a group to move/key; +x is "forward") ----------
def mesas(n=40, spread=(30, 90), length=(-60, 400), seed=7, colors=("#a54f2b", "#93432a", "#b45f35", "#86402a")):
    """Red-rock mesas both sides of the x axis (a canyon)."""
    random.seed(seed)
    for i in range(n):
        side = 1 if i % 2 else -1
        x = length[0] + i * (length[1] - length[0]) / n + random.uniform(-3, 3)
        y = side * random.uniform(*spread)
        h, r = random.uniform(18, 55), random.uniform(8, 18)
        o = cyl(colors[i % len(colors)], (x, y, h / 2), r=r, h=h, sides=random.randint(5, 8))
        o.rotation_euler[2] = random.uniform(0, 3)
        cyl("#c8743f", (x, y, h + 0.8), r=r * .8, h=1.8, sides=6)


def dunes(n=30, seed=3, color="#d9a66a"):
    random.seed(seed)
    for i in range(n):
        b = ball(color, (random.uniform(-200, 400), random.choice([-1, 1]) * random.uniform(25, 160), -6), r=random.uniform(10, 26), smooth=2)
        b.scale = (b.scale[0] * 2.2, b.scale[1], b.scale[2] * 0.45)


def ice_field(n=24, seed=5):
    random.seed(seed)
    for i in range(n):
        c = cone("#dbe6f0", (random.uniform(-100, 300), random.choice([-1, 1]) * random.uniform(30, 150), 0), r=random.uniform(6, 20), h=random.uniform(8, 30), sides=6)
        c.location.z = c.scale.z


def ocean(color="#1f7fb0", size=800):
    return ground(color, size)


def rails(length=(-60, 500)):
    for x in range(int(length[0]), int(length[1]), 2):
        box("#4a3125", (x, 0, 0.1), (0.7, 4.2, 0.2))
    for y in (-0.72, 0.72):
        box("#8f8a86", ((length[0] + length[1]) / 2, y, 0.25), (length[1] - length[0], 0.14, 0.16))


def train(cars=3, colors=("#6b2b22", "#3b4f3e")):
    """A steam train on the rails along +x: locomotive at x 0, cars behind (negative x). Smoke puffs included."""
    t = group("train")
    T = dict(parent=t)
    cyl("#2f4a3a", (-3.6, 0, 2.6), r=1.25, h=7.6, rot=(0, math.pi / 2, 0), **T)
    cyl("#c9a24a", (-1.4, 0, 2.6), r=1.27, h=0.4, rot=(0, math.pi / 2, 0), **T)
    cyl("#2a2a2c", (-1.8, 0, 4.4), r=0.5, h=2.0, **T)
    box("#7a2a22", (-8.6, 0, 3.1), (3.4, 3.6, 3.8), **T)
    box("#3a2a24", (-8.6, 0, 5.15), (3.9, 4.0, 0.4), **T)
    box("#2a2a2c", (-5.0, 0, 1.2), (9.6, 3.2, 1.0), **T)
    cone("#2a2a2c", (0.6, 0, 1.0), r=1.4, h=1.6, rot=(0, math.pi / 2, 0), sides=4, **T)
    cyl("#ffe9a8", (-0.1, 0, 3.6), r=0.45, h=0.6, rot=(0, math.pi / 2, 0), glow=3, **T)
    for x in (-1.5, -4.0, -6.5):
        for y in (-1.3, 1.3):
            cyl("#3a2b27", (x, y, 1.0), r=1.0, h=0.4, rot=(math.pi / 2, 0, 0), **T)
    for k in range(cars):
        cx = -16 - k * 11.4
        box(colors[k % len(colors)], (cx, 0, 2.7), (10.4, 3.6, 3.6), **T)
        box("#3a2a24", (cx, 0, 4.6), (10.8, 4.0, 0.4), **T)
        for wx in (-3.6, -1.2, 1.2, 3.6):
            box("#f0c66e", (cx + wx, -1.82, 3.1), (1.2, 0.08, 1.0), glow=1.5, **T)
        for dx in (-3.4, 3.4):
            for y in (-1.3, 1.3):
                cyl("#3a2b27", (cx + dx, y, .9), r=0.9, h=0.4, rot=(math.pi / 2, 0, 0), **T)
    for i in range(14):
        s = .45 + i * .1
        ball("#f4ebe1" if i < 5 else "#e0cbbd", (-1.8 - i * 1.9, 1.2 + i * .35, 5.6 + i * .5), r=s, **T)
    return t


def car(color="#2a2a30", old=True):
    """A car along +x, wheels on the ground (old: a 1920s sedan)."""
    c = group("car")
    C = dict(parent=c)
    box(color, (0, 0, 0.9), (4.6, 1.9, 0.9), **C)
    box(color, (-0.3, 0, 1.75) if old else (-0.2, 0, 1.55), (2.4, 1.8, 0.95 if old else 0.7), **C)
    box("#9fc4d8", (0.95, 0, 1.75 if old else 1.55), (0.1, 1.6, 0.7 if old else 0.5), **C)
    for x in (-1.5, 1.5):
        for y in (-0.95, 0.95):
            cyl("#1d1d22", (x, y, 0.45), r=0.45, h=0.3, rot=(math.pi / 2, 0, 0), **C)
    for y in (-0.6, 0.6):
        ball("#ffe9a8", (2.32, y, 1.0), r=0.16, glow=5, **C)
    return c


def sailing_ship(sail="#f2ead4", flag=True):
    """A two-masted sailing ship along +x, the hull's waterline at z 0."""
    s = group("ship")
    S = dict(parent=s)
    hull = box("#6a3f22", (0, 0, 0.6), (16, 4.4, 2.6), **S)
    box("#c9a24a", (0, 0, 1.95), (16.2, 4.6, 0.2), **S)
    box("#6a3f22", (7.6, 0, 1.6), (2.4, 4.0, 1.2), **S)
    for i in range(6):
        cyl("#1d1a1a", (-6 + i * 2.4, -2.25, 1.0), r=0.25, h=0.3, rot=(math.pi / 2, 0, 0), **S)
    for mx, h in ((-3, 12), (3.5, 14)):
        cyl("#5a3a22", (mx, 0, 2 + h / 2), r=0.22, h=h, **S)
        box(sail, (mx, 0, 2 + h * 0.62), (0.15, 6.0, h * 0.55), **S)
    if flag:
        box("#1d1a1a", (3.5, 0.9, 16.4), (0.05, 1.8, 1.1), **S)
    return s


def city_blocks(n=50, seed=4, near=25, far=140, lit=0.4):
    """Dark towers around the origin with lit windows (a night skyline)."""
    random.seed(seed)
    for i in range(n):
        a = random.uniform(0, math.tau)
        d = random.uniform(near, far)
        x, y = math.cos(a) * d, math.sin(a) * d
        h = random.uniform(15, 70)
        box("#1d2030", (x, y, h / 2), (random.uniform(8, 16), random.uniform(8, 16), h))
        for k in range(int(h / 9)):
            if random.random() < lit:
                box("#ffcf7a", (x + random.uniform(-3, 3), y + random.uniform(-3, 3), k * 9 + 4), (1.2, 1.2, 1.6), glow=2.5)


def big_top(loc=(0, 30, 0), r=18):
    """A striped circus tent."""
    g = group("bigtop", loc)
    for i in range(16):
        a = i / 16 * math.tau
        box("#c62828" if i % 2 else "#f4efe2", (math.cos(a) * r, math.sin(a) * r, 5), (r * 0.42, 0.3, 10), rot=(0, 0, a + math.pi / 2), parent=g)
    cone("#c62828", (0, 0, 10 + r * 0.35), r=r * 1.05, h=r * 0.7, sides=16, parent=g)
    return g


def flipbook(names, loc, height=1.8, parent=None):
    """Several drawings of one person at the same spot (e.g. two running poses); show(book, f, i) picks the one seen."""
    return [card(n, loc, height, parent=parent) for n in names]


def show(book, f, i):
    """Key which drawing of a flipbook is visible at frame f (the others hide)."""
    for k, o in enumerate(book):
        o.hide_render = k != i
        o.keyframe_insert("hide_render", frame=f)
        for fc in (o.animation_data.action.fcurves if o.animation_data and o.animation_data.action and hasattr(o.animation_data.action, "fcurves") else []):
            for kp in fc.keyframe_points:
                kp.interpolation = "CONSTANT"


def move_book(book, f, loc):
    """Key a flipbook (or a single card in a list) so its feet are at loc."""
    for o in book:
        key(o, f, (loc[0], loc[1], loc[2] + o["h"] / 2))
