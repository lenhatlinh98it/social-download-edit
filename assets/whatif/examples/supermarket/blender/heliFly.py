# The rescue helicopter sweeps over the roof at night, slows above you, then flies on. Camera low behind the three.
fog("#16193a", 30, 260)
sky(bottom="#4a3a66", top="#0d1230", mid="#22285a", strength=1.6)
sun(2.2, 55, -120, "#b8c8ff")
lamp((0, -2, 3.5), "#ffd9a0", 900, 1.0)
random.seed(4)
ground("#5d5f63", 60)
for x in (-14, 14):
    box("#7a7d82", (x, 0, 0.5), (0.6, 28, 1.0))
box("#7a7d82", (0, 14, 0.5), (28, 0.6, 1.0))
box("#6e7278", (8, 6, 1.3), (3, 3, 2.6))
cyl("#7a5a3a", (-7, 8, 4.5), r=2.0, h=3.5)
cone("#4a3a2a", (-7, 8, 6.8), r=2.2, h=1.2)
for i in range(4):
    box("#3a2a20", (-8.4 + (i % 2) * 2.8, 6.6 + (i // 2) * 2.8, 1.4), (0.2, 0.2, 2.8))
# the city around: towers with lit windows, a fire glow far off
for i in range(60):
    a = random.uniform(0, math.tau)
    d = random.uniform(45, 140)
    x, y = math.cos(a) * d, abs(math.sin(a)) * d + 20
    h = random.uniform(15, 70)
    box("#1d2030", (x, y, h / 2 - 20), (random.uniform(8, 16), random.uniform(8, 16), h))
    for k in range(int(h / 9)):
        if random.random() < 0.5:
            box("#ffcf7a", (x + random.uniform(-3, 3), y - 4.2, k * 9 - 14), (1.2, 0.3, 1.6), glow=2.5)
for x in (-60, 50):
    ball("#ff7a30", (x, 120, -5), r=8, glow=3)
# the three of you, waving
card("you", (-1.15, 0.2, 0), 2.0)
card("jake", (0.0, 0.3, 0), 2.1)
card("mia", (1.15, 0.1, 0), 1.95)
# the helicopter
heli = group("heli")
body = ball("#c62828", (0, 0, 0), r=1.6, parent=heli); body.scale = (2.2, 1.3, 1.2)
ball("#9fd0e8", (2.0, 0, 0.3), r=1.0, parent=heli, glow=0.6).scale = (1.0, 1.1, 0.8)
box("#a51f1f", (-4.5, 0, 0.3), (6.0, 0.5, 0.5), parent=heli)
box("#a51f1f", (-7.4, 0, 1.0), (0.4, 0.2, 2.0), parent=heli)
for y in (-1.1, 1.1):
    box("#2a2c30", (0, y, -1.8), (4.2, 0.18, 0.18), parent=heli)
    box("#2a2c30", (-0.8, y, -1.4), (0.15, 0.15, 0.8), parent=heli)
    box("#2a2c30", (0.8, y, -1.4), (0.15, 0.15, 0.8), parent=heli)
mast = cyl("#2a2c30", (0, 0, 1.6), r=0.15, h=0.8, parent=heli)
rotor = group("rotor"); rotor.parent = heli; rotor.location = (0, 0, 2.05)
box("#1d1f24", (0, 0, 0), (11, 0.35, 0.08), parent=rotor)
box("#1d1f24", (0, 0, 0), (0.35, 11, 0.08), parent=rotor)
ball("#ffef9a", (1.5, 0, -1.4), r=0.35, parent=heli, glow=6)
beam = bpy.data.objects.new("beam", bpy.data.lights.new("beam", "SPOT"))
beam.data.energy, beam.data.spot_size, beam.data.color = 60000, math.radians(22), lin("#fff4d0")
beam.parent = heli; beam.location = (1.5, 0, -1.4); beam.rotation_euler = (math.radians(10), 0, 0)
bpy.context.scene.collection.objects.link(beam)
# camera low behind you, looking up as it passes
cam, tgt = camera(20)
for f in range(1, FRAMES + 1):
    t = (f - 1) / FPS
    u = t / max((FRAMES - 1) / FPS, 0.1)
    x = -45 + 90 * (u - 0.18 * math.sin(u * math.tau))       # slows down over the roof, then speeds on
    key(heli, f, (x, 16, 17 + 2 * math.sin(u * math.pi)), (math.radians(4 * math.sin(t * 2)), math.radians(-6), 0))
    key(rotor, f, rot=(0, 0, t * 40))
    sx, sz = shake(t, 0.05)
    key(cam, f, (0.0 + sx, -4.9, 1.35 + sz))
    key(tgt, f, (x * 0.05, 8, 4.6))
