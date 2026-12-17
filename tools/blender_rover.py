"""Build the chrome rover: rolling seeded body + level side pods with teal rings.

Run: blender -b --factory-startup -P tools/blender_rover.py
Output: assets_raw/generated/rover.glb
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
    primitive_cylinder,
    primitive_torus,
    primitive_uv_sphere,
    reset_scene,
    select_only,
    triangle_count,
)

BODY_Z = 0.46
BODY_R = 0.44
POD_X = 0.70
POD_Z = 0.50


def main() -> None:
    reset_scene()

    chrome = make_material("Chrome", (0.78, 0.82, 0.86), roughness=0.12, metallic=1.0)
    seam = make_material("SeamDark", (0.035, 0.055, 0.06), roughness=0.35, metallic=0.85)
    pod_dark = make_material("PodDark", (0.06, 0.09, 0.10), roughness=0.28, metallic=0.9)
    teal = make_material("PodRingTeal", (0.30, 0.95, 0.80), roughness=0.25, metallic=0.2, emission=(0.25, 0.95, 0.78), emission_strength=4.0)
    hub = make_material("PodHub", (0.55, 0.60, 0.64), roughness=0.2, metallic=1.0)

    center = (0, 0, BODY_Z)
    # ---- rolling seeded body -------------------------------------------------
    sphere = primitive_uv_sphere("RoverBody", center, BODY_R, segments=36, ring_count=18, material=chrome)

    seam_rings = []
    # equator (XY plane)
    seam_rings.append(primitive_torus("seam_eq", center, BODY_R + 0.004, 0.009, rotation=(0, 0, 0), material=seam))
    # vertical meridian (YZ plane)
    seam_rings.append(primitive_torus("seam_mer1", center, BODY_R + 0.004, 0.009, rotation=(0, math.pi / 2, 0), material=seam))
    # diagonal tilted equator
    seam_rings.append(primitive_torus("seam_diag", center, BODY_R + 0.004, 0.008, rotation=(math.radians(38), 0, 0), material=seam))
    # upper and lower latitude seams
    z_top = 0.30
    seam_rings.append(primitive_torus("seam_top", (0, 0, BODY_Z + z_top), math.sqrt(BODY_R**2 - z_top**2) + 0.003, 0.007, material=seam))
    z_low = -0.24
    seam_rings.append(primitive_torus("seam_low", (0, 0, BODY_Z + z_low), math.sqrt(BODY_R**2 - z_low**2) + 0.003, 0.007, material=seam))
    # tiny bolts where the seam meets the equator (four around the belt)
    for k in range(4):
        ang = math.radians(45 + k * 90)
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=10,
            ring_count=6,
            radius=0.026,
            location=(math.cos(ang) * 0.405, math.sin(ang) * 0.405, BODY_Z),
        )
        bolt = bpy.context.active_object
        bolt.data.materials.append(seam)
        seam_rings.append(bolt)

    body = join_objects([sphere] + seam_rings, "RoverBody")
    print(f"RoverBody triangles: {triangle_count(body)}")

    # ---- side pods (stay level) ---------------------------------------------
    pod_parts = []
    for side in (-1, 1):
        x = side * POD_X
        # main drum, axis along X
        drum = primitive_cylinder(
            f"pod_drum_{side}", (x, 0, POD_Z), 0.185, 0.25, rotation=(0, math.pi / 2, 0), vertices=24, material=pod_dark
        )
        pod_parts.append(drum)
        # outer chrome hub
        pod_parts.append(
            primitive_cylinder(f"pod_hub_{side}", (x + side * 0.128, 0, POD_Z), 0.11, 0.03, rotation=(0, math.pi / 2, 0), vertices=24, material=hub)
        )
        # emissive teal ring, outer face (axis X)
        pod_parts.append(
            primitive_torus(f"pod_ring_{side}", (x + side * 0.135, 0, POD_Z), 0.19, 0.026, rotation=(0, math.pi / 2, 0), major_segments=40, minor_segments=8, material=teal)
        )
        # faint second ring on the inner edge
        pod_parts.append(
            primitive_torus(f"pod_ring_in_{side}", (x - side * 0.122, 0, POD_Z), 0.187, 0.015, rotation=(0, math.pi / 2, 0), major_segments=40, minor_segments=6, material=teal)
        )
        # short axle into the sphere
        pod_parts.append(
            primitive_cylinder(f"pod_axle_{side}", (side * 0.50, 0, POD_Z), 0.055, 0.32, rotation=(0, math.pi / 2, 0), vertices=16, material=pod_dark)
        )
        # collar between axle and drum
        pod_parts.append(
            primitive_cylinder(f"pod_collar_{side}", (side * 0.585, 0, POD_Z), 0.10, 0.05, rotation=(0, math.pi / 2, 0), vertices=20, material=hub)
        )

    pods = join_objects(pod_parts, "RoverPods")
    bpy.context.scene.cursor.location = (0, 0, 0)
    select_only([pods])
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    print(f"RoverPods triangles: {triangle_count(pods)}")

    export_glb([body, pods], RAW / "rover.glb")


if __name__ == "__main__":
    main()
