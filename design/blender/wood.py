"""Bakes the designer's wood and light in Blender (no manual steps).

Run from the repo root:
    blender -b --factory-startup --python design/blender/wood.py -- frontend/img

Writes to the folder given after "--":
  wood-grain.jpg   grain mask, 1024x1024, tileable. 0 = the material's colour, 1 = its edge colour.
                   One mask serves every material in the catalog: viewer3d.js mixes colour and edge with it.
  wood-normal.jpg  tangent-space normal map of the grain's relief (pores and late-wood rings), 512x512.
  wood-rough.jpg   roughness, 512x512: rings and pores are a little rougher than the smooth early wood.
  studio-env.jpg   equirectangular studio (soft boxes in a warm room), 1024x512, for reflections and fill light.
  floor-shadow.png soft contact shadow under a 240x60 cm footprint, 512x256, alpha only.

One tile covers 60 x 60 cm, grain running along V. Every pattern is sampled on a torus (4D noise of
cos/sin of U and V), so the tile repeats without seams. Same inputs give the same pixels.
"""
import math
import os
import sys

import bpy

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "frontend/img")
os.makedirs(OUT, exist_ok=True)
TAU = 2 * math.pi


def reset(engine="CYCLES"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = engine
    s.cycles.device = "CPU"
    s.view_settings.view_transform = "Standard"  # keep colours as designed, no filmic tone curve
    return s


class Nodes:
    """Small helper for building node math without the boilerplate."""

    def __init__(self, tree):
        self.t, self.n, self.l = tree, tree.nodes, tree.links

    def node(self, kind, **props):
        n = self.n.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.l.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]

    def noise(self, u_r, v_r, scale, detail, rough=0.55, uv=None):
        """Tileable noise: (u, v) mapped to a torus with radius u_r across the grain and v_r along it."""
        su, cu = self.math("SINE", uv[0]), self.math("COSINE", uv[0])
        sv, cv = self.math("SINE", uv[1]), self.math("COSINE", uv[1])
        xyz = self.node("ShaderNodeCombineXYZ")
        self.link(self.math("MULTIPLY", cu, u_r), xyz.inputs[0])
        self.link(self.math("MULTIPLY", su, u_r), xyz.inputs[1])
        self.link(self.math("MULTIPLY", cv, v_r), xyz.inputs[2])
        n = self.node("ShaderNodeTexNoise", noise_dimensions="4D")
        self.link(xyz.outputs[0], n.inputs["Vector"])
        self.link(self.math("MULTIPLY", sv, v_r), n.inputs["W"])
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        return n.outputs["Fac"]


def grain_material():
    """Returns (material, nodes, grain mask socket, roughness socket, height socket)."""
    mat = bpy.data.materials.new("grain")
    mat.use_nodes = True
    N = Nodes(mat.node_tree)
    N.n.clear()
    tc = N.node("ShaderNodeTexCoord")
    sep = N.node("ShaderNodeSeparateXYZ")
    N.link(tc.outputs["UV"], sep.inputs[0])
    uv = (N.math("MULTIPLY", sep.outputs[0], TAU), N.math("MULTIPLY", sep.outputs[1], TAU))

    # Growth rings: a sawtooth across the board, bent by slow noise. 18 rings per tile (whole number: tiles).
    bend = N.noise(1.0, 0.3, 1.0, 1.5, 0.4, uv=uv)
    t = N.math("FRACT", N.math("ADD", N.math("MULTIPLY", sep.outputs[0], 18.0), N.math("MULTIPLY", bend, 2.2)))
    late = N.math("MULTIPLY", N.math("POWER", t, 9.0), 0.55)        # thin dark late-wood edge of each ring
    soft = N.math("MULTIPLY", N.math("POWER", t, 2.0), 0.18)        # gentle shading across the ring
    # Fibres: long thin streaks along the grain; pores: fine flecks.
    fib = N.noise(14.0, 1.3, 2.0, 8, 0.6, uv=uv)
    fib = N.math("MULTIPLY", N.math("SUBTRACT", fib, 0.45), 1.2, clamp=True)
    pores = N.noise(60.0, 6.0, 3.0, 2, 0.5, uv=uv)
    pores = N.math("MULTIPLY", N.math("SUBTRACT", pores, 0.62), 4.0, clamp=True)
    # Slow colour variation between boards so a large door is not flat.
    drift = N.math("MULTIPLY", N.noise(0.6, 0.25, 1.0, 2, uv=uv), 0.18)

    mask = N.math("ADD", N.math("ADD", late, soft), N.math("MULTIPLY", fib, 0.22))
    mask = N.math("ADD", N.math("ADD", mask, N.math("MULTIPLY", pores, 0.18)), drift)
    mask = N.math("MULTIPLY", N.math("SUBTRACT", mask, 0.06), 1.0, clamp=True)
    rough = N.math("ADD", 0.5, N.math("MULTIPLY", N.math("ADD", late, pores), 0.3), clamp=True)
    height = N.math("SUBTRACT", 1.0, N.math("ADD", N.math("ADD", late, pores), N.math("MULTIPLY", fib, 0.4)))  # pores, rings and fibres sit lower
    return mat, N, mask, rough, height


def bake_wood():
    s = reset()
    s.cycles.samples = 4
    bpy.ops.mesh.primitive_plane_add(size=1)
    plane = bpy.context.active_object
    mat, N, mask, rough, height = grain_material()
    plane.data.materials.append(mat)
    out = N.node("ShaderNodeOutputMaterial")
    emit = N.node("ShaderNodeEmission")
    N.link(emit.outputs[0], out.inputs["Surface"])
    bsdf = N.node("ShaderNodeBsdfPrincipled")
    bump = N.node("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 1.0
    bump.inputs["Distance"].default_value = 0.0015
    N.link(height, bump.inputs["Height"])
    N.link(bump.outputs[0], bsdf.inputs["Normal"])
    img_node = N.node("ShaderNodeTexImage")
    N.n.active = img_node

    def bake(name, size, kind, source=None):
        img = bpy.data.images.new(name, size, size, alpha=False)
        img.colorspace_settings.name = "Non-Color"  # data, not colour: store the values as they are
        img_node.image = img
        if kind == "EMIT":
            N.link(source, emit.inputs["Color"])
            N.link(emit.outputs[0], out.inputs["Surface"])
        else:
            N.link(bsdf.outputs[0], out.inputs["Surface"])
        bpy.ops.object.bake(type=kind, normal_space="TANGENT", margin=0, use_clear=True)
        path = os.path.join(OUT, name)
        img.filepath_raw = path
        img.file_format = "JPEG"
        s.render.image_settings.quality = 88
        img.save(filepath=path, quality=88)
        print("wrote", path)

    bake("wood-grain.jpg", 1024, "EMIT", mask)
    bake("wood-rough.jpg", 512, "EMIT", rough)
    bake("wood-normal.jpg", 512, "NORMAL")


def emissive(name, size, loc, rot, strength, color=(1, 0.97, 0.92)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name, o.scale = name, (*size, 1)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    e = m.node_tree.nodes.new("ShaderNodeEmission")
    e.inputs["Color"].default_value = (*color, 1)
    e.inputs["Strength"].default_value = strength
    m.node_tree.links.new(e.outputs[0], m.node_tree.nodes["Material Output"].inputs["Surface"])
    o.data.materials.append(m)
    return o


def diffuse(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = 0.9
    return m


def render(s, path, w, h, fmt="JPEG"):
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    for k in dir(s.render):  # no date, time or sample count written into the image
        if k.startswith("use_stamp"):
            setattr(s.render, k, False)
    s.render.image_settings.file_format = fmt
    if fmt == "JPEG":
        s.render.image_settings.quality = 90
    else:
        s.render.image_settings.color_mode = "RGBA"
        s.render.image_settings.compression = 100
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("wrote", path)


def studio_env():
    """A warm room 8 x 8 x 3.5 m with a big soft box above the front, a side key and a dim fill."""
    s = reset()
    s.cycles.samples = 96
    s.cycles.use_denoising = True
    s.world = bpy.data.worlds.new("w")
    s.world.color = (0.02, 0.02, 0.02)
    # sRGB #efe9e1 and #cfc5b8 as linear values: the stage background and a warmer floor.
    wall, floor = diffuse("wall", (0.86, 0.81, 0.75)), diffuse("floor", (0.61, 0.55, 0.48))
    for loc, rot, size, m in [((0, 0, 0), (0, 0, 0), (8, 8), floor), ((0, 0, 3.5), (math.pi, 0, 0), (8, 8), wall),
                              ((0, 4, 1.75), (math.pi / 2, 0, 0), (8, 3.5), wall), ((0, -4, 1.75), (-math.pi / 2, 0, 0), (8, 3.5), wall),
                              ((4, 0, 1.75), (0, -math.pi / 2, 0), (3.5, 8), wall), ((-4, 0, 1.75), (0, math.pi / 2, 0), (3.5, 8), wall)]:
        bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
        o = bpy.context.active_object
        o.scale = (*size, 1)
        o.data.materials.append(m)
    # Three.js equirect: +Z of three = -Y here is "front". The soft boxes face the wardrobe from the front.
    emissive("top", (3.0, 1.6), (0, -1.2, 3.45), (0, 0, 0), 6.0)                       # above, toward the front
    emissive("key", (1.4, 2.2), (-2.6, -2.4, 1.8), (math.radians(80), 0, math.radians(-45)), 9.0)
    emissive("fill", (1.2, 1.8), (2.8, -1.8, 1.6), (math.radians(80), 0, math.radians(55)), 3.0, (0.92, 0.95, 1.0))
    cam = bpy.data.cameras.new("pano")
    cam.type = "PANO"
    cam.panorama_type = "EQUIRECTANGULAR"
    o = bpy.data.objects.new("pano", cam)
    s.collection.objects.link(o)
    o.location, o.rotation_euler = (0, 0, 1.2), (math.pi / 2, 0, -math.pi / 2)
    s.camera = o
    render(s, os.path.join(OUT, "studio-env.jpg"), 1024, 512)


def floor_shadow():
    """Top-down soft shadow of a 2.4 x 0.6 m box under an overcast sky, on a shadow-catcher floor."""
    s = reset()
    s.cycles.samples = 256
    s.cycles.use_denoising = True
    s.render.film_transparent = True
    s.world = bpy.data.worlds.new("sky")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    bpy.ops.mesh.primitive_plane_add(size=10)
    bpy.context.active_object.is_shadow_catcher = True
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1.2))
    box = bpy.context.active_object
    box.scale = (2.4, 0.6, 2.4)
    box.visible_camera = False
    cam = bpy.data.cameras.new("top")
    cam.type, cam.ortho_scale = "ORTHO", 3.6  # 3.6 x 1.8 m: 1.5x the width, 3x the depth
    o = bpy.data.objects.new("top", cam)
    s.collection.objects.link(o)
    o.location = (0, 0, 5)
    s.camera = o
    render(s, os.path.join(OUT, "floor-shadow.png"), 512, 256, "PNG")


bake_wood()
studio_env()
floor_shadow()
