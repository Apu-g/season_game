"""Build ground cover (grass, fern, wildflowers), boulders and low-poly mountains.

Run: blender -b --factory-startup -P tools/blender_groundcover.py
Outputs:
  assets_raw/generated/groundcover.glb  (GrassTuft, Fern, Wildflowers, RockA, RockB, RockC)
  assets_raw/generated/mountains.glb    (MountainA, MountainB, MountainC)
"""
from __future__ import annotations

import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from blender_common import (  # noqa: E402
    RAW,
    add_card,
    export_glb,
    make_material,
    new_mesh_object,
    reset_scene,
    select_only,
    triangle_count,
)


def card_object(name, verts, faces, uvs, mat, smooth=False):
    return new_mesh_object(name, verts, faces, material=mat, uvs=uvs, smooth=smooth)


def build_grass(mat):
    rng = random.Random(31)
    verts, faces, uvs = [], [], []
    for k in range(5):
        ang = k * math.pi / 5 + rng.uniform(-0.15, 0.15)
        n = Vector((math.cos(ang), math.sin(ang), 0.12)).normalized()
        w = rng.uniform(0.82, 1.05)
        h = rng.uniform(0.75, 1.02)
        add_card(verts, faces, uvs, Vector((rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08), h * 0.48)), n, w, h, 4, roll=rng.uniform(-0.12, 0.12), bend=h * 0.06)
    return card_object("GrassTuft", verts, faces, uvs, mat)


def build_fern(mat):
    rng = random.Random(47)
    verts, faces, uvs = [], [], []
    count = 9
    for k in range(count):
        ang = math.tau * k / count + rng.uniform(-0.18, 0.18)
        radial = Vector((math.cos(ang), math.sin(ang), 0.0))
        tangent = Vector((-math.sin(ang), math.cos(ang), 0.0))
        tilt = rng.uniform(0.52, 0.98)
        h = rng.uniform(0.95, 1.35)
        w = rng.uniform(0.52, 0.68)
        center = radial * (h * 0.5 * math.sin(tilt) + 0.03) + Vector((0, 0, h * 0.5 * math.cos(tilt) + 0.035))
        # the atlas frond runs bottom->top, so positive roll leans the tip outward
        add_card(verts, faces, uvs, center, tangent, w, h, 7, roll=tilt, bend=h * 0.05)
    return card_object("Fern", verts, faces, uvs, mat)


def build_flowers(mat):
    rng = random.Random(53)
    verts, faces, uvs = [], [], []
    for k in range(4):
        ang = k * math.pi / 4 + rng.uniform(-0.2, 0.2)
        n = Vector((math.cos(ang), math.sin(ang), 0.08)).normalized()
        h = rng.uniform(0.42, 0.60)
        w = rng.uniform(0.40, 0.55)
        add_card(verts, faces, uvs, Vector((rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), h * 0.48)), n, w, h, 5, roll=rng.uniform(-0.15, 0.15), bend=0.02)
    return card_object("Wildflowers", verts, faces, uvs, mat)


def grid_noise(x, y, z, seed):
    return (
        math.sin(x * 3.1 + seed) * math.cos(y * 2.7 - seed * 0.7) * 0.5
        + math.sin(z * 4.3 + y * 1.9 + seed * 1.3) * 0.28
        + math.cos(x * 7.1 - z * 5.2 + seed) * 0.12
    )


def build_rock(name, subdiv, scale, seed, mat):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    for v in obj.data.vertices:
        p = v.co.copy()
        n = grid_noise(p.x * 1.2, p.y * 1.2, p.z * 1.2, seed)
        n2 = grid_noise(p.x * 2.7 + 3, p.y * 2.7, p.z * 2.7, seed * 2.1)
        k = 1.0 + 0.24 * n + 0.10 * n2
        p.x *= scale[0] * k
        p.y *= scale[1] * k
        p.z *= scale[2] * k
        if p.z < -scale[2] * 0.35:
            p.z = -scale[2] * 0.35 + (p.z + scale[2] * 0.35) * 0.18
        v.co = p
    obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    select_only([obj])
    bpy.ops.object.shade_smooth()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    # shift so the lowest point sits at z=0
    min_z = min(v.co.z for v in obj.data.vertices)
    for v in obj.data.vertices:
        v.co.z -= min_z
    obj.data.update()
    return obj


def build_mountain(name, radius, height, seed, mat):
    rng = random.Random(seed)
    segs = 40
    rings = 8
    peak = Vector((rng.uniform(-0.18, 0.18) * radius, rng.uniform(-0.18, 0.18) * radius, height))
    verts = [peak]
    uvs = [(0.5, 0.9)]
    faces = []
    phases = [rng.uniform(0, math.tau) for _ in range(3)]
    for i in range(1, rings + 1):
        t = i / rings
        ring_r = radius * t
        base_z = -1.5 + (height + 1.5) * (1.0 - t) ** 1.22
        for s in range(segs):
            ang = math.tau * s / segs
            ridge = 1.0 + 0.16 * math.cos(5 * ang + phases[0]) * (0.35 + 0.65 * t) + 0.07 * math.sin(9 * ang + phases[1] + i * 0.8) + 0.055 * math.sin(17 * ang + phases[2])
            rr = ring_r * ridge * (1.0 + 0.04 * math.sin(i * 2.3 + s))
            x = peak.x * (1.0 - t) + math.cos(ang) * rr
            y = peak.y * (1.0 - t) + math.sin(ang) * rr
            z = base_z + (0.07 * height if i < rings else 0.0) * math.sin(7 * ang + phases[1]) * (1.0 - 0.5 * t)
            if i == rings:
                z = -1.5
            verts.append(Vector((x, y, z)))
            uvs.append((x / (radius * 2.0) + 0.5, max(0.0, min(1.0, (z + 1.5) / (height + 1.5)))))
    # peak fan
    for s in range(segs):
        faces.append((0, 1 + s, 1 + (s + 1) % segs))
    for i in range(1, rings):
        row0 = 1 + (i - 1) * segs
        row1 = 1 + i * segs
        for s in range(segs):
            a = row0 + s
            b = row0 + (s + 1) % segs
            c = row1 + (s + 1) % segs
            d = row1 + s
            faces.append((a, d, c, b))
    obj = new_mesh_object(name, verts, faces, material=mat, uvs=uvs, smooth=False)
    return obj


def main() -> None:
    reset_scene()
    grass_mat = make_material("Leaf_Grass", (0.34, 0.58, 0.18), roughness=0.85)
    fern_mat = make_material("Leaf_Fern", (0.18, 0.42, 0.13), roughness=0.85)
    flower_mat = make_material("Leaf_Flower", (1.0, 0.86, 0.45), roughness=0.8)
    rock_mat = make_material("Rock", (0.42, 0.40, 0.36), roughness=0.92, metallic=0.0)

    grass = build_grass(grass_mat)
    fern = build_fern(fern_mat)
    flowers = build_flowers(flower_mat)
    rock_a = build_rock("RockA", 3, (1.15, 0.9, 0.78), 3.1, rock_mat)
    rock_b = build_rock("RockB", 2, (0.72, 0.62, 0.48), 7.4, rock_mat)
    rock_c = build_rock("RockC", 2, (0.46, 0.40, 0.32), 11.8, rock_mat)
    objects = [grass, fern, flowers, rock_a, rock_b, rock_c]
    for o in objects:
        print(f"{o.name}: {triangle_count(o)} tris")
    export_glb(objects, RAW / "groundcover.glb")

    reset_scene()
    mtn_mat = make_material("Mountain", (0.36, 0.38, 0.42), roughness=0.95, metallic=0.0)
    mountains = [
        build_mountain("MountainA", 78.0, 52.0, 2.2, mtn_mat),
        build_mountain("MountainB", 96.0, 38.0, 5.7, mtn_mat),
        build_mountain("MountainC", 64.0, 28.0, 9.3, mtn_mat),
    ]
    for o in mountains:
        print(f"{o.name}: {triangle_count(o)} tris")
    export_glb(mountains, RAW / "mountains.glb")
    print("GROUNDCOVER_DONE")


if __name__ == "__main__":
    main()
