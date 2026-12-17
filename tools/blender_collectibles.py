"""Build the three collectible shapes: pink ring, gold octahedron, cyan crystal.

Run: blender -b --factory-startup -P tools/blender_collectibles.py
Output: assets_raw/generated/collectibles.glb
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from blender_common import (  # noqa: E402
    RAW,
    apply_modifier,
    export_glb,
    join_objects,
    make_material,
    new_mesh_object,
    primitive_torus,
    reset_scene,
    triangle_count,
)


def build_octahedron(material):
    s = 0.38
    verts = [(s, 0, 0), (-s, 0, 0), (0, s * 1.15, 0), (0, -s * 1.15, 0), (0, 0, s), (0, 0, -s)]
    faces = [
        (0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4),
        (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5),
    ]
    obj = new_mesh_object("Octahedron", verts, faces, material=material, smooth=False)
    apply_modifier(obj, "BEVEL", width=0.035, segments=1, limit_method="ANGLE", angle_limit=math.radians(20))
    return obj


def build_crystal(material):
    """An elongated hexagonal crystal with a small side shard."""
    all_verts = []
    all_faces = []

    def shard(base, rot_z, tilt, height, radius, sides=6):
        from mathutils import Euler

        rot = Euler((tilt, 0.12, rot_z)).to_matrix()
        ring_top_z = height * 0.22
        ring_bot_z = -height * 0.12
        top = Vector((0, 0, height * 0.58))
        bottom = Vector((0, 0, -height * 0.52))
        base_i = len(all_verts)
        for z in (ring_bot_z, ring_top_z):
            for k in range(sides):
                ang = 2 * math.pi * k / sides
                p = Vector((math.cos(ang) * radius, math.sin(ang) * radius, z))
                all_verts.append(Vector(base) + rot @ p)
        all_verts.append(Vector(base) + rot @ top)
        all_verts.append(Vector(base) + rot @ bottom)
        ti = base_i + sides * 2
        bi = ti + 1
        for k in range(sides):
            a = base_i + k
            b = base_i + (k + 1) % sides
            c = base_i + sides + (k + 1) % sides
            d = base_i + sides + k
            all_faces.append((a, b, c, d))
            all_faces.append((d, c, ti))
            all_faces.append((b, a, bi))

    shard((0, 0, 0.0), 0.0, 0.0, 1.1, 0.25, 6)
    shard((0.24, 0.03, -0.1), 0.5, 0.38, 0.62, 0.15, 6)
    shard((-0.22, -0.05, -0.12), 1.1, -0.42, 0.52, 0.13, 6)
    return new_mesh_object("Crystal", all_verts, all_faces, material=material, smooth=False)


def main() -> None:
    reset_scene()
    pink = make_material("RingPink", (1.0, 0.36, 0.66), roughness=0.25, metallic=0.1, emission=(1.0, 0.30, 0.62), emission_strength=3.5)
    gold = make_material("OctaGold", (1.0, 0.72, 0.20), roughness=0.2, metallic=0.85, emission=(1.0, 0.62, 0.12), emission_strength=1.7)
    cyan = make_material("CrystalCyan", (0.20, 0.90, 1.0), roughness=0.12, metallic=0.25, emission=(0.14, 0.82, 1.0), emission_strength=2.6)

    ring = primitive_torus("Ring", (0, 0, 0), 0.34, 0.065, rotation=(math.pi / 2, 0, 0), major_segments=48, minor_segments=12, material=pink)
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.context.view_layer.objects.active = ring
    ring.select_set(True)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")

    octa = build_octahedron(gold)
    crystal = build_crystal(cyan)
    for obj in (ring, octa, crystal):
        print(f"{obj.name}: {triangle_count(obj)} triangles")
    export_glb([ring, octa, crystal], RAW / "collectibles.glb")


if __name__ == "__main__":
    main()
