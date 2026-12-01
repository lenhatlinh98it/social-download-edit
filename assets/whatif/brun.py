"""Runs one Blender shot of a WhatIf story (inside Blender):
    blender -b --factory-startup -P brun.py -- <shot.py> <out_dir> <frames> <cards.json> <scale> [only frames, e.g. 1,40]
The shot script's names: everything in bkit, plus FRAMES, FPS, CARDS. The scene is set up before it runs; ink lines
are added after unless the script set them. Frames are written as out_dir/f_0001.png ..."""
import json
import os
import sys

argv = sys.argv[sys.argv.index("--") + 1:]
shot, out, frames, cards, scale = argv[0], argv[1], int(argv[2]), argv[3], float(argv[4])
only = [int(x) for x in argv[5].split(",")] if len(argv) > 5 and argv[5] else None
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bkit  # noqa: E402
import bpy  # noqa: E402

bkit.CARDS.update(json.load(open(cards, encoding="utf-8")))
scn = bkit.setup(frames, 30, scale)
env = {k: v for k, v in vars(bkit).items() if not k.startswith("__")}
env.update(FRAMES=frames, FPS=30, CARDS=bkit.CARDS, __name__="whatif_shot")
exec(compile(open(shot, encoding="utf-8").read(), shot, "exec"), env)
if not scn.render.use_freestyle:
    bkit.ink()
if scn.camera is None:
    raise SystemExit("the shot made no camera (call camera())")
os.makedirs(out, exist_ok=True)
scn.render.filepath = os.path.join(out, "f_")
if only:
    for f in only:
        scn.frame_set(f)
        scn.render.filepath = os.path.join(out, f"f_{f:04d}.png")
        bpy.ops.render.render(write_still=True)
else:
    bpy.ops.render.render(animation=True)
print("WHATIF_DONE")
