"""Builds frontend/models/room.glb: the bedroom that stands behind the wardrobe in assembly.html.

Run:  blender --background --factory-startup --python tools/wardrobe-model/build_room.py
Metres. The wall is at y = 0, the room is towards -Y, and the wardrobe stands around x = 0.
The page finds the materials "sky" and "shade" by name, to switch between day and evening, and the
nodes "side_back", "side_left", "side_right" and "side_front", to fade each wall when it is in the way.
"""
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parents[2] / "frontend" / "models" / "room.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = np.random.default_rng(4)


def srgb(h):
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def material(name, color, rough=.8, metal=0.0, glow=0.0, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*srgb(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if glow:
        b.inputs["Emission Color"].default_value = (*srgb(color), 1)
        b.inputs["Emission Strength"].default_value = glow
    if image:
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        m.node_tree.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    return m


def planks(size=1024, rows=12):
    """Floorboards running along U. One tile is 2.4 m."""
    px = np.ones((size, size, 4), dtype=np.float32)
    base = np.array([.69, .60, .50])
    u = np.arange(size) / size
    h = size / rows
    for r in range(rows):
        lo, hi = int(r * h), int((r + 1) * h)
        seam = rng.random()
        tone = np.where((u - seam) % 1 < .5, rng.uniform(-.05, .05), rng.uniform(-.05, .05))
        v = np.arange(hi - lo)[:, None] / h
        wave = sum(np.sin(2 * np.pi * (k * v + .15 * np.sin(2 * np.pi * u)[None] + rng.random())) for k in (2, 5, 9, 14)) * .009
        row = base * (1 + (tone[None] + wave)[..., None])
        row[0:2] *= .72
        for s in (seam, (seam + .5) % 1):
            row[:, int(s * size) % size] *= .75
        px[lo:hi, :, :3] = row
    img = bpy.data.images.new("floor", size, size)
    img.pixels.foreach_set(np.clip(px, 0, 1).ravel())
    img.pack()
    return img


wall = material("wall", "#d9d2c5", .95)
floor = material("floor", "#b09a80", .6, image=planks())
white = material("white_paint", "#f1eee8", .6)
linen = material("linen", "#ece6db", .95)
throw = material("throw", "#2f5d50", .95)
fabric = material("headboard", "#a99a86", .95)
wood = material("dark_oak", "#8a6440", .6)
rug = material("rug", "#cbbfae", 1)
curtain = material("curtain", "#e6dfd2", .95)
brass = material("room_brass", "#c9a052", .3, 1)
mirror = material("mirror", "#dfe6e8", .04, 1)
sky = material("sky", "#dcebf5", 1, glow=1)
shade = material("shade", "#f3e3c3", .9, glow=.35)
pot = material("pot", "#b5694a", .85)
leaf = material("leaf", "#4d7350", .7)
art = material("art", "#c8955a", .9)


def finish(obj, name, mat, bevel=0, soft=0):
    obj.name = name
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments = bevel, 4 if soft else 2
    obj.data.shade_smooth()
    obj.modifiers.new("normals", "WEIGHTED_NORMAL").keep_sharp = True
    return obj


def box(name, mat, x, y, z, bevel=.004, soft=0):
    """x, y and z are (from, to) pairs."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=[sum(p) / 2 for p in (x, y, z)])
    o = bpy.context.object
    o.scale = [p[1] - p[0] for p in (x, y, z)]
    return finish(o, name, mat, bevel, soft)


def cylinder(name, mat, at, r1, r2, h):
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=r1, radius2=r2, depth=h, location=(at[0], at[1], at[2] + h / 2))
    return finish(bpy.context.object, name, mat, .003)


def cushion(name, mat, at, size, tilt=0, wrinkle=.012, power=.35):
    """A soft, slightly uneven block: pillows and bedding."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=at)
    o = bpy.context.object
    for v in o.data.vertices:
        c = np.sign(v.co) * np.abs(v.co) ** np.array([power, power, .75])
        c *= np.array(size) / 2
        c[2] += wrinkle * math.sin(c[0] * 9 + c[1] * 4) * math.cos(c[1] * 7 - c[0] * 3)
        v.co = c
    o.rotation_euler.x = tilt
    return finish(o, name, mat)


# Shell: a complete room, like a doll's house. Each wall and what hangs on it is one group.
X0, X1, Y0, H = -4.4, 4.6, -5.4, 2.85
box("floor", floor, (X0 - .1, X1 + .1), (Y0 - .1, .1), (-.14, 0), 0)
ground = bpy.context.object
for poly in ground.data.polygons:
    for li in poly.loop_indices:
        p = ground.data.vertices[ground.data.loops[li].vertex_index].co + ground.location
        ground.data.uv_layers[0].data[li].uv = ((p.x + p.z) / 2.4, (p.y + p.z) / 2.4)


def group(name, before):
    """Puts everything made since `before` under one node."""
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    for o in set(bpy.data.objects) - before - {root}:
        o.parent = root


before = set(bpy.data.objects)
box("wall_back", wall, (X0 - .1, X1 + .1), (.001, .1), (0, H), 0)
box("baseboard", white, (X0, X1), (-.015, 0), (0, .11))

# Window with curtains, left of the wardrobe
wx, wz = (-3.55, -2.2), (.95, 2.45)
box("sky", sky, wx, (-.006, -.002), wz, 0)
for i, (a, b) in enumerate([((wx[0] - .07, wx[0]), (wz[0] - .07, wz[1] + .07)), ((wx[1], wx[1] + .07), (wz[0] - .07, wz[1] + .07)),
                            (wx, (wz[1], wz[1] + .07)), (wx, (wz[0] - .07, wz[0])),
                            ((-2.9, -2.85), wz), (wx, (1.98, 2.02))]):
    box(f"window_{i}", white, a, (-.05, 0), b)
box("sill", white, (wx[0] - .12, wx[1] + .12), (-.14, 0), (wz[0] - .1, wz[0] - .07))
for name, x0 in (("curtain_l", -3.95), ("curtain_r", -2.3)):
    n = 90
    xs = np.linspace(0, .5, n)
    ys = -.12 + .032 * np.sin(xs * 2 * np.pi / .083)
    verts = [(x0 + x, y, z) for z in (.02, 2.68) for x, y in zip(xs, ys)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)])
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    mesh.materials.append(curtain)
    mesh.shade_smooth()
curtain.use_backface_culling = False
rod = cylinder("curtain_rod", brass, (0, 0, 0), .012, .012, 2.4)
rod.rotation_euler.y, rod.location = math.pi / 2, (-2.87, -.12, 2.7)

box("picture_frame", wood, (2.45, 3.45), (-.03, 0), (1.5, 2.15), .004)
box("picture_mat", white, (2.48, 3.42), (-.033, -.02), (1.53, 2.12), 0)
for i, (x, z, r) in enumerate(((2.8, 1.8, .16), (3.08, 1.86, .11))):
    o = cylinder(f"art_{i}", art if i == 0 else throw, (0, 0, 0), r, r, .004)
    o.rotation_euler.x, o.location = math.pi / 2, (x, -.036, z)
group("side_back", before)

# Left wall: a tall mirror. The bench below is on the floor, so it is not part of the group.
before = set(bpy.data.objects)
box("wall_left", wall, (X0 - .1, X0), (Y0, .001), (0, H), 0)
box("baseboard_left", white, (X0, X0 + .015), (Y0, 0), (0, .11))
box("mirror_frame", brass, (X0, X0 + .03), (-3.55, -2.65), (.35, 2.15), .01)
box("mirror", mirror, (X0 + .02, X0 + .034), (-3.52, -2.68), (.38, 2.12), 0)
group("side_left", before)
box("bench", wood, (X0 + .06, X0 + .5), (-2.35, -.95), (.36, .42), .008)
for i, (x, y) in enumerate(((.1, -2.28), (.46, -2.28), (.1, -1.02), (.46, -1.02))):
    cylinder(f"bench_leg_{i}", wood, (X0 + x, y, 0), .014, .022, .36)
cushion("bench_cushion", linen, (X0 + .28, -1.65, .46), (.42, 1.34, .12), 0, .003, .2)

# Right wall: two pictures
before = set(bpy.data.objects)
box("wall_right", wall, (X1, X1 + .1), (Y0, .001), (0, H), 0)
box("baseboard_right", white, (X1 - .015, X1), (Y0, 0), (0, .11))
for i, y in enumerate((-1.5, -2.5)):
    box(f"frame_{i}", wood, (X1 - .03, X1), (y - .36, y + .36), (1.2, 2.1), .004)
    box(f"mat_{i}", white, (X1 - .034, X1 - .02), (y - .33, y + .33), (1.23, 2.07), 0)
    box(f"print_{i}", throw if i else art, (X1 - .037, X1 - .03), (y - .17, y + .17), (1.42, 1.88), 0)
group("side_right", before)

# Front wall: the door
before = set(bpy.data.objects)
box("wall_front", wall, (X0 - .1, X1 + .1), (Y0 - .1, Y0), (0, H), 0)
box("baseboard_front", white, (X0, X1), (Y0, Y0 + .015), (0, .11))
box("door_trim", white, (-1.0, .1), (Y0, Y0 + .03), (0, 2.18), .004)
box("room_door", linen, (-.92, .02), (Y0 + .02, Y0 + .045), (.01, 2.1), .004)
for i, z in enumerate(((.2, .95), (1.1, 1.95))):
    box(f"door_panel_{i}", white, (-.78, -.12), (Y0 + .04, Y0 + .052), z, .006)
o = cylinder("knob", brass, (0, 0, 0), .028, .028, .05)
o.rotation_euler.x, o.location = math.pi / 2, (-.05, Y0 + .075, 1.02)
group("side_front", before)

# Bed, to the right
bx = (2.15, 3.75)
box("headboard", fabric, (bx[0] - .05, bx[1] + .05), (-.12, -.02), (.1, 1.15), .035, 1)
box("bed_frame", wood, bx, (-2.15, -.12), (.12, .3), .01)
for i, (x, y) in enumerate(((bx[0] + .1, -.3), (bx[1] - .1, -.3), (bx[0] + .1, -2.02), (bx[1] - .1, -2.02))):
    cylinder(f"bed_leg_{i}", wood, (x, y, 0), .02, .028, .12)
box("mattress", white, (bx[0] + .03, bx[1] - .03), (-2.12, -.13), (.3, .5), .05, 1)
cushion("duvet", linen, (2.95, -1.35, .5), (1.72, 1.62, .22), power=.22)
cushion("throw", throw, (2.95, -1.78, .53), (1.76, .55, .23), power=.2)
for i, (x, y, tilt) in enumerate(((2.55, -.35, .55), (3.35, -.35, .55), (2.62, -.52, .75))):
    cushion(f"pillow_{i}", throw if i == 2 else white, (x, y, .68), (.45, .42, .16) if i == 2 else (.68, .45, .18), tilt, .006, .5)

# Bedside table and lamp
box("nightstand", wood, (1.58, 1.98), (-.4, -.02), (.14, .5), .006)
box("nightstand_drawer", wood, (1.6, 1.96), (-.412, -.4), (.3, .48), .004)
for i, (x, y) in enumerate(((1.62, -.06), (1.94, -.06), (1.62, -.36), (1.94, -.36))):
    cylinder(f"stand_leg_{i}", wood, (x, y, 0), .012, .018, .14)
cylinder("lamp_base", brass, (1.78, -.2, .5), .07, .06, .02)
cylinder("lamp_stem", brass, (1.78, -.2, .52), .009, .009, .24)
cylinder("lamp_shade", shade, (1.78, -.2, .74), .14, .1, .2)

# Rug and plant
box("rug", rug, (-1.5, 1.7), (-3.7, -1.95), (0, .012), .005)
cylinder("pot", pot, (-1.72, -.35, 0), .13, .17, .3)
for i in range(13):
    a, up = i * 2.4, .55 + .55 * rng.random()
    reach = .13 + .17 * rng.random()
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, location=(-1.72 + reach * math.cos(a), -.38 + .8 * reach * math.sin(a), up))
    o = bpy.context.object
    o.scale = (.075, .012, .19)
    o.rotation_euler = (.3 * math.sin(a), .55 * math.cos(a), a + math.pi / 2)
    finish(o, f"leaf_{i}", leaf)
    stem = cylinder(f"stem_{i}", leaf, (0, 0, 0), .005, .004, 1)
    p0, p1 = np.array((-1.72, -.35, .28)), np.array(o.location)
    d = p1 - p0
    stem.data.transform(Matrix.Diagonal((1, 1, np.linalg.norm(d), 1)))
    stem.location = (p0 + p1) / 2
    stem.rotation_euler = Vector(d).to_track_quat("Z", "Y").to_euler()

bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_apply=True, export_image_format="JPEG",
                          export_jpeg_quality=82, export_yup=True)
print("GLB", OUT.stat().st_size // 1024, "KB")
