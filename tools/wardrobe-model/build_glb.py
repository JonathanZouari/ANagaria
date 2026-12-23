"""Builds frontend/models/wardrobe.glb from the parts exported by Claude 3D Builds.

Run:  blender --background --factory-startup --python tools/wardrobe-model/build_glb.py
One clip holds the whole story. The page moves through it by scroll position, so the
frame numbers here must match CHAPTERS in frontend/js/assembly.js.
"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "frontend" / "models" / "wardrobe.glb"
END = 400
OPEN, PULL, APART, HOLD = (25, 75), (75, 110), (115, 190), 210

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24
scene.frame_start, scene.frame_end = 0, END


# ---------- materials ----------

def srgb(hex_color):
    c = np.array([int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def wood_image(name, base, dark, seed, size=512):
    """Straight oak grain along U, tiling in both directions."""
    rng = np.random.default_rng(seed)
    u, v = np.meshgrid(np.arange(size) / size, np.arange(size) / size)
    warp = sum(rng.uniform(.004, .012) * np.sin(2 * np.pi * (k * u + rng.random())) for k in (1, 2, 3))
    grain = np.zeros((size, size))
    for k in (5, 11, 23, 47, 90, 140):
        grain += rng.uniform(.5, 1) * np.sin(2 * np.pi * (k * (v + warp) + rng.random())) / k ** .35
    pores = np.repeat(rng.random((size, size // 32)), 32, axis=1) > .965
    t = np.clip((grain - grain.min()) / np.ptp(grain) * .55 + pores * .35, 0, 1)[..., None]
    hexes = [np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]) for h in (base, dark)]
    px = np.ones((size, size, 4), dtype=np.float32)
    px[..., :3] = hexes[0] * (1 - t) + hexes[1] * t
    img = bpy.data.images.new(name, size, size)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def material(name, color=None, image=None, rough=.6, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if image:
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        m.node_tree.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (*srgb(color), 1)
    return m


oak = material("oak", image=wood_image("oak", "#d9b07c", "#a9743f", 3), rough=.62)
back = material("oak_back", image=wood_image("oak_back", "#bf9463", "#8c6238", 5), rough=.7)
birch = material("birch", image=wood_image("birch", "#ecd9b4", "#d0b27f", 8), rough=.65)
paint = material("green_paint", "#2f5d50", rough=.5)
brass = material("brass", "#c9a052", rough=.28, metal=1)
steel = material("steel", "#c6c9cc", rough=.32, metal=1)
MATERIALS = {"board": oak, "drawer_front": oak, "back": back, "tray": birch, "door": paint,
             "handle": brass, "rail": steel, "runner": steel, "bracket": steel}


# ---------- parts ----------

def box_uv(mesh):
    """Projects from six sides at real scale (one tile = 0.8 m), with the grain along the longest side."""
    co = np.array([v.co for v in mesh.vertices])
    grain = int(np.argmax(np.ptp(co, axis=0)))
    uv = mesh.uv_layers.new(name="UVMap").data
    for poly in mesh.polygons:
        n = max(range(3), key=lambda i: abs(poly.normal[i]))
        axes = [i for i in range(3) if i != n]
        axes.sort(key=lambda i: i != grain)
        for li in poly.loop_indices:
            p = mesh.vertices[mesh.loops[li].vertex_index].co
            uv[li].uv = (p[axes[0]] / .8, p[axes[1]] / .8)


meshes = {}


def load(name, kind):
    if name in meshes:
        return meshes[name]
    bpy.ops.wm.stl_import(filepath=str(HERE / "parts" / f"{name}.stl"), global_scale=.001)
    obj = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(.5), verts=bm.verts, edges=bm.edges)
    bm.to_mesh(obj.data)
    bm.free()
    if kind in ("handle", "rail", "bracket"):
        obj.data.shade_smooth()
        obj.data.set_sharp_from_angle(angle=math.radians(35))
    box_uv(obj.data)
    obj.data.materials.clear()
    obj.data.materials.append(MATERIALS[kind])
    obj.data.name = name
    meshes[name] = obj.data
    bpy.data.objects.remove(obj)
    return meshes[name]


parts = json.loads((HERE / "placements.json").read_text(encoding="utf-8"))
at = {p["name"]: np.array(p["at"]) / 1000 for p in parts}
objects = {}
for p in parts:
    o = bpy.data.objects.new(p["name"], load(p["mesh"], p["kind"]))
    scene.collection.objects.link(o)
    objects[p["name"]] = o
for p in parts:
    if p["on"]:
        objects[p["name"]].parent = objects[p["on"]]


# ---------- the story ----------

def apart(p):
    """How far a part flies out, in metres. Front is -Y. Children move relative to their parent."""
    n, k, (x, _, z) = p["name"], p["kind"], at[p["name"]]
    side = math.copysign(1, x) if abs(x) > .01 else 0
    if k == "handle":
        return (0, -.28, 0)
    if k == "drawer_front":
        return (0, -.32, 0)
    if k == "door":
        return (side * (.55 if abs(x) > .5 else .25), -1.25, 0)
    if k == "tray":
        return (0, -.75 - .12 * (z / .2), 0)
    if k == "runner":
        return (side * .02, -.42, 0)
    if k == "rail":
        return (side * .3, -.55, .12)
    if k == "back":
        return (0, .75, 0)
    if k == "bracket":
        return (0, .1, .95)
    if n == "plinth":
        return (0, -.45, 0)
    if n == "top":
        return (0, 0, .6)
    if n == "bottom":
        return (0, 0, 0)
    if n.startswith("side"):
        return (side * .75, 0, 0)
    if n.startswith("divider"):
        return (side * .28, 0, .1)
    return (side * .42, -.3, .06)  # shelves


# When each kind comes back, in the order a carpenter would put it together.
def rejoin(p):
    n, k = p["name"], p["kind"]
    i = int(n[-1]) if n[-1].isdigit() else 0
    if n in ("bottom", "plinth"):
        return 212, 232
    if n.startswith("side"):
        return 224, 246
    if n.startswith("divider"):
        return 238, 258
    if k == "back":
        return 250, 268
    if n == "top":
        return 260, 280
    if n.startswith("shelf"):
        return 278 + i * 3, 298 + i * 3
    if k == "rail":
        return 300, 318
    if k == "runner":
        return 308, 324
    if k == "tray":
        return 318 + i * 5, 338 + i * 5
    if k == "drawer_front":
        return 330 + i * 5, 348 + i * 5
    if k == "door":
        return 350, 376
    if k == "handle":
        return 370, 386
    return 380, 394  # wall brackets


for p in parts:
    o, home = objects[p["name"]], at[p["name"]] - (at[p["on"]] if p["on"] else 0)
    away = home + np.array(apart(p))

    def key(frame, loc):
        o.location = loc
        o.keyframe_insert("location", frame=frame)

    key(0, home)
    if p["kind"] == "tray":
        i = int(p["name"][-1])
        pulled = home + np.array((0, -.12 - .1 * (3 - i), 0))
        key(PULL[0], home)
        key(PULL[1], pulled)
        key(APART[0], pulled)
    else:
        key(APART[0], home)
    key(APART[1], away)
    start, stop = rejoin(p)
    key(start, away)
    key(stop, home)
    key(END, home)
    if p["kind"] == "door":
        left = o.data.name == "door_1"
        for frame, deg in ((0, 0), (OPEN[0], 0), (OPEN[1], 88), (APART[0], 88), (APART[1], 0), (END, 0)):
            o.rotation_euler.z = math.radians(-deg if left else deg)
            o.keyframe_insert("rotation_euler", index=2, frame=frame)

OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_animation_mode="SCENE",
                          export_anim_scene_split_object=False, export_frame_step=2, export_image_format="JPEG",
                          export_jpeg_quality=80, export_optimize_animation_size=True, export_yup=True)
print("GLB", OUT.stat().st_size // 1024, "KB,", len(parts), "parts")

if "--preview" in sys.argv:  # stills for a quick look: -- --preview <folder>
    folder = Path(sys.argv[sys.argv.index("--preview") + 1])
    world = scene.world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.9, .87, .82, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (math.radians(50), math.radians(-15), math.radians(-30))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.location, cam.rotation_euler = (3.6, -7.2, 2.6), (math.radians(80), 0, math.radians(27))
    for o in (sun, cam):
        scene.collection.objects.link(o)
    scene.camera = cam
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x, scene.render.resolution_y = 640, 480
    for f in (0, 110, 200, 290):
        scene.frame_set(f)
        scene.render.filepath = str(folder / f"f{f}.png")
        bpy.ops.render.render(write_still=True)
