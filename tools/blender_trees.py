"""Generate all season trees and evergreen firs as GLBs.

Run: blender -b --factory-startup -P tools/blender_trees.py
Outputs: assets_raw/generated/trees/<name>.glb and <name>_lod1.glb

Branches are tapered tube meshes with bark UVs. Foliage is alpha-card geometry
with atlas UVs: Three.js swaps the `Leaf_*` material for an alpha-tested
MeshStandardMaterial tinted by the active season config.
"""
from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
from mathutils import Quaternion, Vector  # noqa: E402
from blender_common import (  # noqa: E402
    RAW,
    add_card,
    add_tube,
    export_glb,
    make_material,
    new_mesh_object,
    rand_unit,
    reset_scene,
    triangle_count,
)

OUT_DIR = RAW / "trees"

LEAF_COLORS = {
    "maple_red": (0.94, 0.27, 0.10),
    "maple_orange": (0.98, 0.48, 0.10),
    "maple_gold": (1.0, 0.70, 0.14),
    "blossom_pink": (1.0, 0.58, 0.72),
    "blossom_white": (1.0, 0.84, 0.88),
    "fresh_green": (0.44, 0.72, 0.22),
    "summer_green": (0.20, 0.48, 0.14),
    "summer_deep": (0.12, 0.36, 0.12),
    "fir_needle": (0.13, 0.30, 0.20),
    "pine_needle": (0.16, 0.34, 0.16),
}

# name, season, kind, seed, height, trunk_r, trunk_h, limbs, depth, leaf_count, leaf_size(min,max), leaf_quad, leaf_color, spread, limb_ratio, child_len, upsweep, roots, children
BROADLEAF_SPECS = [
    # ------------------------------------------------------------ autumn
    dict(name="maple_a", season="autumn", kind="broadleaf", seed=101, height=10.8, trunk_r=0.42, trunk_h=2.6, limbs=5, depth=3, leaf_count=1500, leaf_size=(0.38, 0.66), quad=0, color="maple_red", spread=1.0, limb_ratio=0.64, limb_len=0.62, child_len=(0.62, 0.78), upsweep=0.28, roots=4, children=(2, 3)),
    dict(name="maple_b", season="autumn", kind="broadleaf", seed=202, height=12.4, trunk_r=0.52, trunk_h=2.9, limbs=6, depth=3, leaf_count=1750, leaf_size=(0.40, 0.70), quad=0, color="maple_orange", spread=1.08, limb_ratio=0.66, limb_len=0.60, child_len=(0.62, 0.80), upsweep=0.30, roots=4, children=(2, 3)),
    dict(name="maple_c", season="autumn", kind="broadleaf", seed=303, height=8.8, trunk_r=0.34, trunk_h=2.2, limbs=5, depth=3, leaf_count=1150, leaf_size=(0.36, 0.62), quad=0, color="maple_gold", spread=0.95, limb_ratio=0.62, limb_len=0.58, child_len=(0.62, 0.78), upsweep=0.26, roots=3, children=(2, 3)),
    dict(name="hero_maple", season="autumn", kind="broadleaf", seed=909, hero=True, height=14.6, trunk_r=0.92, trunk_h=3.5, limbs=7, depth=4, leaf_count=14000, leaf_size=(0.52, 0.88), quad=0, color="maple_red", spread=1.08, limb_ratio=0.68, limb_len=0.58, child_len=(0.62, 0.78), upsweep=0.32, roots=8, children=(2, 3)),
    # ------------------------------------------------------------ spring
    dict(name="blossom_a", season="spring", kind="broadleaf", seed=404, height=7.8, trunk_r=0.34, trunk_h=1.9, limbs=6, depth=3, leaf_count=1500, leaf_size=(0.36, 0.62), quad=2, color="blossom_pink", spread=1.22, limb_ratio=0.64, limb_len=0.58, child_len=(0.62, 0.80), upsweep=0.24, roots=3, children=(2, 3)),
    dict(name="blossom_b", season="spring", kind="broadleaf", seed=505, height=8.8, trunk_r=0.38, trunk_h=2.1, limbs=6, depth=3, leaf_count=1700, leaf_size=(0.38, 0.66), quad=2, color="blossom_white", spread=1.24, limb_ratio=0.66, limb_len=0.58, child_len=(0.62, 0.80), upsweep=0.25, roots=3, children=(2, 3)),
    dict(name="fresh_a", season="spring", kind="broadleaf", seed=606, height=10.2, trunk_r=0.36, trunk_h=2.4, limbs=5, depth=3, leaf_count=1400, leaf_size=(0.36, 0.62), quad=1, color="fresh_green", spread=0.92, limb_ratio=0.60, limb_len=0.60, child_len=(0.62, 0.78), upsweep=0.30, roots=3, children=(2, 3)),
    dict(name="hero_cherry", season="spring", kind="broadleaf", seed=919, hero=True, height=11.8, trunk_r=0.82, trunk_h=2.8, limbs=8, depth=4, leaf_count=14000, leaf_size=(0.48, 0.82), quad=2, color="blossom_pink", spread=1.34, limb_ratio=0.66, limb_len=0.56, child_len=(0.62, 0.78), upsweep=0.26, roots=8, children=(2, 3)),
    # ------------------------------------------------------------ summer
    dict(name="oak_a", season="summer", kind="broadleaf", seed=707, height=12.6, trunk_r=0.56, trunk_h=2.8, limbs=6, depth=3, leaf_count=2000, leaf_size=(0.42, 0.72), quad=1, color="summer_green", spread=1.12, limb_ratio=0.66, limb_len=0.60, child_len=(0.62, 0.80), upsweep=0.30, roots=4, children=(2, 3)),
    dict(name="oak_b", season="summer", kind="broadleaf", seed=808, height=11.0, trunk_r=0.48, trunk_h=2.6, limbs=5, depth=3, leaf_count=1700, leaf_size=(0.42, 0.70), quad=1, color="summer_deep", spread=1.05, limb_ratio=0.64, limb_len=0.60, child_len=(0.62, 0.80), upsweep=0.28, roots=4, children=(2, 3)),
    dict(name="hero_oak", season="summer", kind="broadleaf", seed=929, hero=True, height=15.0, trunk_r=1.0, trunk_h=3.4, limbs=7, depth=4, leaf_count=18000, leaf_size=(0.54, 0.92), quad=1, color="summer_green", spread=1.16, limb_ratio=0.68, limb_len=0.58, child_len=(0.62, 0.80), upsweep=0.32, roots=8, children=(2, 3)),
    # ------------------------------------------------------------ winter bare
    dict(name="bare_a", season="winter", kind="bare", seed=1003, height=9.6, trunk_r=0.36, trunk_h=2.6, limbs=5, depth=4, leaf_count=0, leaf_size=(0.0, 0.0), quad=1, color="summer_deep", spread=1.05, limb_ratio=0.62, limb_len=0.60, child_len=(0.64, 0.80), upsweep=0.32, roots=4, children=(2, 2)),
    dict(name="bare_b", season="winter", kind="bare", seed=1004, height=8.4, trunk_r=0.32, trunk_h=2.2, limbs=5, depth=4, leaf_count=0, leaf_size=(0.0, 0.0), quad=1, color="summer_deep", spread=1.10, limb_ratio=0.62, limb_len=0.58, child_len=(0.64, 0.80), upsweep=0.30, roots=3, children=(2, 2)),
    dict(name="hero_winter", season="winter", kind="bare", seed=939, hero=True, height=13.6, trunk_r=0.88, trunk_h=3.4, limbs=8, depth=5, leaf_count=0, leaf_size=(0.0, 0.0), quad=1, color="summer_deep", spread=1.12, limb_ratio=0.68, limb_len=0.56, child_len=(0.64, 0.80), upsweep=0.33, roots=8, children=(2, 2)),
]

# name, season, seed, height, base_radius, tiers, leaf_count, leaf_size, color, hero
FIR_SPECS = [
    dict(name="fir_a", season="winter", seed=1011, height=13.2, radius=2.8, tiers=12, leaf_count=1700, leaf_size=(0.44, 0.76), color="fir_needle"),
    dict(name="fir_b", season="winter", seed=1012, height=10.4, radius=2.3, tiers=10, leaf_count=1300, leaf_size=(0.42, 0.72), color="fir_needle"),
    dict(name="pine_a", season="summer", seed=1021, height=14.0, radius=2.4, tiers=10, leaf_count=1450, leaf_size=(0.50, 0.82), color="pine_needle"),
]


def bark_material():
    return make_material("Bark", (0.30, 0.21, 0.14), roughness=0.9, metallic=0.0)


def leaf_material(color_key: str):
    return make_material(f"Leaf_{color_key}", LEAF_COLORS[color_key], roughness=0.8, metallic=0.0)


def add_trunk_and_roots(bverts, bfaces, buvs, rng, height, trunk_r, trunk_h, roots, sides, hero=False):
    # slightly leaning trunk built from 4 tube sections
    lean = Vector((rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), 0.0)) * height
    pts = [Vector((0, 0, 0))]
    for i in range(1, 5):
        t = i / 4.0
        wobble = Vector((math.sin(t * 3.1 + rng.uniform(0, 2)) * 0.05, math.cos(t * 2.7 + rng.uniform(0, 2)) * 0.05, 0)) * height * 0.05
        pts.append(Vector((lean.x * t * t, lean.y * t * t, trunk_h * t)) + wobble * t)
    prev_r = trunk_r * 1.12
    for i in range(4):
        t1 = (i + 1) / 4.0
        next_r = trunk_r * max(0.34, 1.0 - 0.50 * t1)
        add_tube(bverts, bfaces, buvs, pts[i], pts[i + 1], prev_r, next_r, sides=sides, v0=i * 0.7, v1=(i + 1) * 0.7, u_tiles=1.6)
        prev_r = next_r
    # buttress roots hugging the ground
    for k in range(roots):
        ang = 2 * math.pi * k / max(1, roots) + rng.uniform(-0.3, 0.3)
        cos_a, sin_a = math.cos(ang), math.sin(ang)
        r_out = trunk_r * rng.uniform(1.7, 2.4) * (1.2 if hero else 1.0)
        start = Vector((cos_a * trunk_r * 0.45, sin_a * trunk_r * 0.45, min(0.5, trunk_h * 0.22)))
        mid = Vector((cos_a * r_out * 0.62 - sin_a * r_out * 0.18, sin_a * r_out * 0.62 + cos_a * r_out * 0.18, 0.16))
        end = Vector((cos_a * r_out, sin_a * r_out, -0.04))
        add_tube(bverts, bfaces, buvs, start, mid, trunk_r * 0.46, trunk_r * 0.25, sides=max(5, sides - 2), u_tiles=1.0)
        add_tube(bverts, bfaces, buvs, mid, end, trunk_r * 0.25, trunk_r * 0.06, sides=max(4, sides - 3), u_tiles=1.0)
    return pts[-1]


def generate_broadleaf(spec: dict, lod: int, raw_dir: Path) -> None:
    rng = random.Random(spec["seed"] + lod * 7919)
    name = spec["name"] + ("_lod1" if lod else "")
    hero = bool(spec.get("hero"))
    depth_max = spec["depth"] - (1 if lod else 0)
    limbs = max(3, spec["limbs"] - (1 if lod and not hero else 0))
    leaf_count = int(round(spec["leaf_count"] * (0.16 if hero else 0.24))) if lod else int(round(spec["leaf_count"] * (0.95 if hero else 1.65)))
    leaf_lo, leaf_hi = spec["leaf_size"]
    size_mult = 0.85 if spec["season"] == "spring" else 1.3
    leaf_lo *= size_mult
    leaf_hi *= size_mult
    if lod:
        leaf_lo *= 1.45
        leaf_hi *= 1.50
    trunk_sides = 8 if lod == 0 else 5
    branch_sides = 6 if lod == 0 else 4
    child_sides = 5 if lod == 0 else 4

    bverts, bfaces, buvs = [], [], []
    lverts, lfaces, luvs = [], [], []
    top = add_trunk_and_roots(bverts, bfaces, buvs, rng, spec["height"], spec["trunk_r"], spec["trunk_h"], spec["roots"], trunk_sides, hero)

    limb_len = (spec["height"] - spec["trunk_h"]) * spec["limb_len"]
    tips = []

    def grow(start, direction, length, radius, depth):
        direction = direction.normalized()
        axis = direction.cross(rand_unit(rng))
        if axis.length < 1e-3:
            axis = direction.cross(Vector((0, 1, 0)))
        axis.normalize()
        bend = axis * length * rng.uniform(-0.09, 0.09) + Vector((rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), spec["upsweep"] * 0.18 * length))
        mid = start + direction * length * 0.5 + bend
        end = start + direction * length + bend * 1.65
        sides = branch_sides if depth <= 2 else child_sides
        add_tube(bverts, bfaces, buvs, start, mid, radius, radius * 0.74, sides=sides, v0=rng.uniform(0, 2), v1=rng.uniform(2.2, 3.4), u_tiles=1.0)
        add_tube(bverts, bfaces, buvs, mid, end, radius * 0.74, radius * 0.40, sides=sides, v0=rng.uniform(0, 2), v1=rng.uniform(2.2, 3.4), u_tiles=1.0)
        if depth >= depth_max:
            tips.append(end.copy())
            if depth >= 2:
                tips.append(mid.copy())
            return
        lo, hi = spec["children"]
        n_child = rng.randint(lo, hi + (1 if depth == 1 and hero and not lod else 0))
        for c in range(n_child):
            rot_axis = direction.cross(rand_unit(rng))
            if rot_axis.length < 1e-3:
                rot_axis = Vector((1, 0, 0))
            rot_axis.normalize()
            angle = math.radians(rng.uniform(24, 52) * (1.0 + 0.10 * depth))
            nd = Quaternion(rot_axis, angle) @ direction
            nd = nd + Vector((rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), spec["upsweep"] * rng.uniform(0.25, 0.75)))
            nd.normalize()
            child_start = end if (c == 0 or rng.random() < 0.72) else mid
            grow(child_start, nd, length * rng.uniform(*spec["child_len"]), radius * 0.62, depth + 1)

    for i in range(limbs):
        ang = 2 * math.pi * i / limbs + rng.uniform(-0.28, 0.28)
        tilt = spec["spread"] * rng.uniform(0.86, 1.14)
        d = Vector((math.cos(ang) * tilt, math.sin(ang) * tilt, rng.uniform(0.70, 1.0))).normalized()
        start = top - Vector((0, 0, rng.uniform(0.0, spec["trunk_h"] * 0.16)))
        grow(start, d, limb_len * rng.uniform(0.86, 1.12), spec["trunk_r"] * spec["limb_ratio"], 1)

    canopy_center = Vector((top.x, top.y, spec["trunk_h"] + (spec["height"] - spec["trunk_h"]) * 0.60))
    canopy_r = spec["height"] * 0.27 * spec["spread"]
    canopy_z = max(1.0, (spec["height"] - spec["trunk_h"]) * 0.34)
    cloud = 0.95 if not lod else 1.15

    for _ in range(leaf_count):
        if rng.random() < 0.74 and tips:
            center = tips[rng.randrange(len(tips))] + rand_unit(rng) * (rng.random() ** 0.6) * cloud
        else:
            v = rand_unit(rng)
            rr = rng.random() ** 0.45
            center = canopy_center + Vector((v.x * canopy_r * rr, v.y * canopy_r * rr, v.z * canopy_z * rr))
        n = center - canopy_center
        n.x *= 0.8
        n.z += canopy_z * 0.22
        n = n.normalized() + rand_unit(rng) * 0.62 + Vector((0, 0, 0.10))
        if n.length < 1e-3:
            n = Vector((0, 0, 1))
        n.normalize()
        size = rng.uniform(leaf_lo, leaf_hi)
        add_card(lverts, lfaces, luvs, center, n, size, size * rng.uniform(0.9, 1.12), spec["quad"], roll=rng.uniform(0, math.tau), bend=size * 0.10)

    bark = new_mesh_object(f"Bark_{name}", bverts, bfaces, material=bark_material(), uvs=buvs, smooth=True)
    objs = [bark]
    if leaf_count > 0:
        leaves = new_mesh_object(f"Leaves_{name}", lverts, lfaces, material=leaf_material(spec["color"]), uvs=luvs, smooth=False)
        objs.append(leaves)
    print(f"{name}: {sum(triangle_count(o) for o in objs)} tris (leaf cards {leaf_count})")
    export_glb(objs, raw_dir / f"{name}.glb")


def generate_fir(spec: dict, lod: int, raw_dir: Path) -> None:
    rng = random.Random(spec["seed"] + lod * 7919)
    name = spec["name"] + ("_lod1" if lod else "")
    height = spec["height"]
    base_r = spec["radius"]
    tiers = max(6, spec["tiers"] - (2 if lod else 0))
    leaf_count = int(round(spec["leaf_count"] * (0.26 if lod else 1.55)))
    leaf_lo, leaf_hi = spec["leaf_size"]
    leaf_lo *= 1.2
    leaf_hi *= 1.2
    if lod:
        leaf_lo *= 1.42
        leaf_hi *= 1.50
    sides = 7 if lod == 0 else 5

    bverts, bfaces, buvs = [], [], []
    lverts, lfaces, luvs = [], [], []

    # straight tapered trunk in 5 sections
    prev_r = 0.30 * (height / 13.0)
    pts = [Vector((0, 0, 0))]
    lean_x, lean_y = rng.uniform(-0.08, 0.08), rng.uniform(-0.08, 0.08)
    for i in range(1, 6):
        t = i / 5.0
        pts.append(Vector((lean_x * t * t, lean_y * t * t, height * t)))
    for i in range(5):
        t1 = (i + 1) / 5.0
        nr = 0.30 * (height / 13.0) * max(0.035, (1.0 - t1) ** 0.9)
        add_tube(bverts, bfaces, buvs, pts[i], pts[i + 1], prev_r, nr, sides=sides, v0=i * 0.8, v1=(i + 1) * 0.8, u_tiles=1.2)
        prev_r = nr

    branch_records = []
    tier_phase = rng.uniform(0, math.tau)
    for ti in range(tiers):
        t = ti / max(1, tiers - 1)
        z = 1.15 + (height - 1.4) * t * 0.95
        tier_r = base_r * (1.0 - t) ** 0.86 + 0.22
        count = max(3, int(round(7 * (1.0 - 0.42 * t))) - (1 if lod else 0))
        phase = tier_phase + ti * 0.7
        base = Vector((lean_x * t * t, lean_y * t * t, z))
        for j in range(count):
            ang = phase + math.tau * j / count + rng.uniform(-0.22, 0.22)
            cos_a, sin_a = math.cos(ang), math.sin(ang)
            droop = rng.uniform(-0.16, -0.02) * (1.0 - t) + 0.10 * t
            direction = Vector((cos_a, sin_a, droop)).normalized()
            length = tier_r * rng.uniform(0.88, 1.10)
            end = base + direction * length
            mid = base + direction * (length * 0.52) + Vector((0, 0, rng.uniform(-0.10, 0.06) + 0.05 * (1.0 - t)))
            rad0 = 0.060 * (height / 13.0) * (1.0 - 0.55 * t)
            rad1 = 0.030 * (height / 13.0) * (1.0 - 0.40 * t)
            r_tip = 0.012
            add_tube(bverts, bfaces, buvs, base, mid, rad0, rad1 * 0.8, sides=5 if lod == 0 else 4, v0=0, v1=1.0, u_tiles=1.0)
            add_tube(bverts, bfaces, buvs, mid, end, rad1 * 0.8, r_tip, sides=5 if lod == 0 else 4, v0=1.0, v1=2.0, u_tiles=1.0)
            branch_records.append((base, mid, end, t, length))
            # secondary twigs for fuller tiers
            if not lod or ti % 2 == 0:
                for st in (0.42, 0.74):
                    sp = mid.lerp(end, st)
                    s_ang = ang + rng.choice((-1, 1)) * rng.uniform(0.55, 0.95)
                    sd = Vector((math.cos(s_ang), math.sin(s_ang), droop * 0.5 - 0.08)).normalized()
                    se = sp + sd * length * rng.uniform(0.20, 0.30)
                    add_tube(bverts, bfaces, buvs, sp, se, rad1 * 0.45, 0.008, sides=4, v0=0.2, v1=0.8, u_tiles=0.8)
                    branch_records.append((sp, sp.lerp(se, 0.5), se, t + 0.05, length * 0.24))

    for _ in range(leaf_count):
        base, mid, end, t, length = branch_records[rng.randrange(len(branch_records))]
        u = rng.uniform(0.05, 1.08)
        if u < 0.55:
            p = mid.lerp(end, u / 0.55)
        else:
            p = base.lerp(mid, (u - 0.55) / 0.45)
        radial = Vector((end.x - base.x, end.y - base.y, 0.0))
        if radial.length < 1e-4:
            radial = Vector((1, 0, 0))
        radial.normalize()
        tangent = Vector((-radial.y, radial.x, 0.0))
        p = p + tangent * rng.uniform(-0.22, 0.22) + radial * rng.uniform(-0.08, 0.16) + Vector((0, 0, rng.uniform(-0.16, 0.10)))
        n = tangent * rng.uniform(-1.0, 1.0) * 0.75 + radial * rng.uniform(-0.5, 0.5) + Vector((0, 0, rng.uniform(-0.15, 0.45)))
        if n.length < 1e-3:
            n = tangent
        n.normalize()
        size = rng.uniform(leaf_lo, leaf_hi) * (0.92 + 0.22 * (1.0 - t))
        add_card(lverts, lfaces, luvs, p, n, size * 0.92, size * 1.12, 3, roll=rng.uniform(-0.85, 0.85), bend=size * 0.05)

    # leader sprig at the crown
    for k in range(5 if not lod else 3):
        ang = k * math.tau / (5 if not lod else 3)
        n = Vector((math.cos(ang), math.sin(ang), 0.1)).normalized()
        add_card(lverts, lfaces, luvs, Vector((lean_x, lean_y, height - 0.15 - k * 0.07)), n, 0.28, 0.85, 3, roll=rng.uniform(-0.4, 0.4))

    bark = new_mesh_object(f"Bark_{name}", bverts, bfaces, material=bark_material(), uvs=buvs, smooth=True)
    leaves = new_mesh_object(f"Leaves_{name}", lverts, lfaces, material=leaf_material(spec["color"]), uvs=luvs, smooth=False)
    print(f"{name}: {triangle_count(bark) + triangle_count(leaves)} tris (leaf cards {leaf_count})")
    export_glb([bark, leaves], raw_dir / f"{name}.glb")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    only = None
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        if "--only" in args:
            only = args[args.index("--only") + 1]
    for spec in BROADLEAF_SPECS:
        if only and spec["name"] != only:
            continue
        for lod in (0, 1):
            reset_scene()
            generate_broadleaf(spec, lod, OUT_DIR)
    for spec in FIR_SPECS:
        if only and spec["name"] != only:
            continue
        for lod in (0, 1):
            reset_scene()
            generate_fir(spec, lod, OUT_DIR)
    print("TREES_DONE")


if __name__ == "__main__":
    main()
