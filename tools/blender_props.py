"""Build destination props: hanging tag board, lantern signpost.

Run: blender -b --factory-startup -P tools/blender_props.py
Output: assets_raw/generated/props.glb
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
from blender_common import (  # noqa: E402
    RAW,
    export_glb,
    join_objects,
    make_material,
    new_mesh_object,
    primitive_cube,
    primitive_cylinder,
    primitive_torus,
    reset_scene,
    select_only,
    triangle_count,
    add_tube,
)


def build_hanging_tag(frame, board, ring_mat):
    # Origin at the hook point so the tag swings from its chain.
    top = 0.60
    back = primitive_cube("tag_back", (0, 0, -0.04), (0.70, 0.05, 0.74), material=frame, bevel=0.07, bevel_segments=3)
    front = primitive_cube("tag_front", (0, -0.045, -0.04), (0.62, 0.035, 0.66), material=board, bevel=0.055, bevel_segments=3)
    ring = primitive_torus("tag_ring", (0, 0, top), 0.062, 0.016, rotation=(math.pi / 2, 0, 0), major_segments=24, minor_segments=6, material=frame)
    # small hanger bar
    bar = primitive_cylinder("tag_bar", (0, 0, top - 0.085), 0.022, 0.16, rotation=(0, math.pi / 2, 0), vertices=10, material=frame)
    obj = join_objects([back, front, ring, bar], "HangingTag")
    bpy.context.scene.cursor.location = (0, 0, top)
    select_only([obj])
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


def build_lantern_post(post_mat, metal_mat, glow_mat):
    parts = []
    # post
    parts.append(primitive_cylinder("post", (0, 0, 1.72), 0.105, 3.44, vertices=14, material=post_mat))
    parts.append(primitive_cylinder("post_foot", (0, 0, 0.12), 0.19, 0.24, vertices=14, material=post_mat))
    # cross arm and brace
    parts.append(primitive_cylinder("arm", (-0.30, 0, 3.05), 0.055, 1.50, rotation=(0, math.pi / 2, 0), vertices=12, material=post_mat))
    parts.append(primitive_cylinder("brace", (-0.22, 0, 2.78), 0.038, 0.68, rotation=(0, math.radians(52), 0), vertices=10, material=post_mat))
    # hanging hook
    parts.append(primitive_cylinder("hook", (-0.92, 0, 2.86), 0.022, 0.30, vertices=8, material=metal_mat))

    # lantern cage centred around x=-0.92, z=2.38
    lx, lz = -0.92, 2.38
    # glowing panes: one slim box (all six faces glow)
    parts.append(primitive_cube("lantern_glow", (lx, 0, lz), (0.24, 0.24, 0.36), material=glow_mat, bevel=0.025, bevel_segments=1))
    # dark frame posts
    for dx in (-0.135, 0.135):
        for dy in (-0.135, 0.135):
            parts.append(primitive_cylinder(f"lantern_post_{dx}_{dy}", (lx + dx, dy, lz), 0.022, 0.42, vertices=8, material=metal_mat))
    # top and bottom caps
    parts.append(primitive_cube("lantern_top", (lx, 0, lz + 0.22), (0.36, 0.36, 0.05), material=metal_mat, bevel=0.02, bevel_segments=1))
    parts.append(primitive_cube("lantern_roof", (lx, 0, lz + 0.30), (0.24, 0.24, 0.14), material=metal_mat, bevel=0.03, bevel_segments=1))
    parts.append(primitive_cube("lantern_bottom", (lx, 0, lz - 0.22), (0.34, 0.34, 0.05), material=metal_mat, bevel=0.02, bevel_segments=1))
    parts.append(primitive_cylinder("lantern_finial", (lx, 0, lz + 0.41), 0.035, 0.12, vertices=8, material=metal_mat))

    # carved arrow sign low on the post
    sign = primitive_cube("sign", (0.32, -0.08, 1.72), (0.66, 0.07, 0.34), material=post_mat, bevel=0.035, bevel_segments=2)
    parts.append(sign)
    # sign arrow tip made from a small wedge prism
    verts = [(0.65, -0.12, 1.55), (0.65, -0.12, 1.89), (0.86, -0.12, 1.72), (0.65, -0.04, 1.55), (0.65, -0.04, 1.89), (0.86, -0.04, 1.72)]
    faces = [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)]
    parts.append(new_mesh_object("sign_tip", verts, faces, material=post_mat))

    obj = join_objects(parts, "LanternPost")
    bpy.context.scene.cursor.location = (0, 0, 0)
    select_only([obj])
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    return obj


def main() -> None:
    reset_scene()
    frame = make_material("TagFrame", (0.42, 0.31, 0.15), roughness=0.32, metallic=0.85)
    board = make_material("TagBoard", (0.93, 0.88, 0.76), roughness=0.42, metallic=0.08)
    post = make_material("WoodPost", (0.24, 0.15, 0.08), roughness=0.8, metallic=0.0)
    metal = make_material("LanternMetal", (0.08, 0.09, 0.08), roughness=0.45, metallic=0.65)
    glow = make_material("LanternGlow", (1.0, 0.72, 0.34), roughness=0.4, emission=(1.0, 0.62, 0.24), emission_strength=5.0)

    tag = build_hanging_tag(frame, board, frame)
    post_obj = build_lantern_post(post, metal, glow)
    for obj in (tag, post_obj):
        print(f"{obj.name}: {triangle_count(obj)} triangles")
    export_glb([tag, post_obj], RAW / "props.glb")


if __name__ == "__main__":
    main()
