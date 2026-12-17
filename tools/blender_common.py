"""Shared helpers for the headless Blender asset scripts (Blender 5.x, bpy)."""
from __future__ import annotations

import math
import os
import random
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets_raw" / "generated"


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lin(rgb):
    return tuple(srgb_to_linear(max(0.0, min(1.0, v))) for v in rgb)


def make_material(
    name: str,
    color,
    roughness: float = 0.7,
    metallic: float = 0.0,
    emission=None,
    emission_strength: float = 0.0,
):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                bsdf = node
                break
    bsdf.inputs["Base Color"].default_value = (*lin(color), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        e = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
        if e is not None:
            e.default_value = (*lin(emission), 1.0)
        s = bsdf.inputs.get("Emission Strength")
        if s is not None:
            s.default_value = emission_strength
    return mat


def new_mesh_object(name: str, verts, faces, material=None, uvs=None, smooth: bool = False, materials=None, face_materials=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.update(calc_edges=True)
    mats = materials if materials is not None else ([material] if material is not None else [])
    for mat in mats:
        mesh.materials.append(mat)
    if face_materials is not None:
        for poly, mat_index in zip(mesh.polygons, face_materials):
            poly.material_index = mat_index
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            uv = uvs[loop.vertex_index]
            layer.data[loop.index].uv = (uv[0], uv[1])
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def basis_for_axis(axis: Vector):
    a = axis.normalized()
    ref = Vector((0, 0, 1)) if abs(a.z) < 0.9 else Vector((1, 0, 0))
    u = a.cross(ref).normalized()
    v = a.cross(u).normalized()
    return u, v


def add_tube(verts, faces, uvs, p0, p1, r0, r1, sides=6, cap_start=False, cap_end=False, v0=0.0, v1=1.0, u_tiles=1.0):
    """Append a tapered tube between two points. Returns nothing; mutates lists."""
    p0, p1 = Vector(p0), Vector(p1)
    axis = p1 - p0
    if axis.length < 1e-6:
        return
    u, v = basis_for_axis(axis)
    base = len(verts)
    for ring, (center, radius, vv) in enumerate(((p0, r0, v0), (p1, r1, v1))):
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            pos = center + u * math.cos(ang) * radius + v * math.sin(ang) * radius
            verts.append(pos)
            uvs.append((u_tiles * k / sides, vv))
    for k in range(sides):
        a = base + k
        b = base + (k + 1) % sides
        c = base + sides + (k + 1) % sides
        d = base + sides + k
        faces.append((a, b, c, d))
    if cap_start:
        ci = len(verts)
        verts.append(p0)
        uvs.append((0.5, v0))
        for k in range(sides):
            faces.append((ci, base + (k + 1) % sides, base + k))
    if cap_end:
        ci = len(verts)
        verts.append(p1)
        uvs.append((0.5, v1))
        for k in range(sides):
            faces.append((ci, base + sides + k, base + sides + (k + 1) % sides))


def add_cone(verts, faces, uvs, base_center, tip, radius, sides=6, v0=0.0, v1=1.0):
    base_center, tip = Vector(base_center), Vector(tip)
    axis = tip - base_center
    if axis.length < 1e-6:
        return
    u, v = basis_for_axis(axis)
    base = len(verts)
    for k in range(sides):
        ang = 2 * math.pi * k / sides
        verts.append(base_center + u * math.cos(ang) * radius + v * math.sin(ang) * radius)
        uvs.append((k / sides, v0))
    for k in range(sides):
        verts.append(tip)
        uvs.append((0.5, v1))
    for k in range(sides):
        a = base + k
        b = base + (k + 1) % sides
        faces.append((a, b, base + sides + k))


QUAD_UV = {
    # index = atlas quadrant in row-major order (4 columns x 2 rows)
    0: ("maple", 0, 0),
    1: ("oval", 1, 0),
    2: ("blossom", 2, 0),
    3: ("needle", 3, 0),
    4: ("grass", 0, 1),
    5: ("wildflower", 1, 1),
    6: ("single", 2, 1),
    7: ("fern", 3, 1),
}


def add_card(verts, faces, uvs, center, normal, width, height, quadrant, roll=0.0, bend=0.0):
    """Append one alpha-card quad. quadrant: 0..7 in the 4x2 atlas."""
    _, col, row = QUAD_UV[quadrant]
    n = Vector(normal)
    if n.length < 1e-5:
        n = Vector((0, 0, 1))
    n.normalize()
    ref = Vector((0, 0, 1)) if abs(n.z) < 0.92 else Vector((1, 0, 0))
    right = n.cross(ref).normalized()
    up = right.cross(n).normalized()
    q = Quaternion(n, roll)
    right = q @ right
    up = q @ up
    c = Vector(center)
    hw, hh = width * 0.5, height * 0.5
    base = len(verts)
    # slight bend lifts the two top corners, giving leaf cards a non-flat silhouette
    lift = n * bend
    verts.extend(
        [
            c - right * hw - up * hh,
            c + right * hw - up * hh,
            c + right * hw + up * hh + lift,
            c - right * hw + up * hh + lift,
        ]
    )
    u0, u1 = col / 4.0, (col + 1) / 4.0
    v_top, v_bot = 1.0 - row / 2.0, 1.0 - (row + 1) / 2.0
    uvs.extend([(u0, v_bot), (u1, v_bot), (u1, v_top), (u0, v_top)])
    faces.append((base, base + 1, base + 2, base + 3))


def select_only(objs) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objs:
        obj.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]


def join_objects(objs, name):
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    select_only(objs)
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    return obj


def apply_modifier(obj, kind: str, **properties):
    select_only([obj])
    mod = obj.modifiers.new(kind.title(), kind)
    for key, value in properties.items():
        setattr(mod, key, value)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def shade_smooth(obj, angle_deg: float | None = None) -> None:
    for poly in obj.data.polygons:
        poly.use_smooth = True


def primitive_uv_sphere(name, location, radius, segments=32, ring_count=16, material=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=ring_count, radius=radius, location=location)
    obj = bpy.context.active_object
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def primitive_torus(name, location, major_radius, minor_radius, rotation=(0, 0, 0), major_segments=36, minor_segments=6, material=None):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_radius,
        minor_radius=minor_radius,
        major_segments=major_segments,
        minor_segments=minor_segments,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    return obj


def primitive_cylinder(name, location, radius, depth, rotation=(0, 0, 0), vertices=20, material=None, smooth=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    if smooth:
        bpy.ops.object.shade_smooth_by_angle() if hasattr(bpy.ops.object, "shade_smooth_by_angle") else bpy.ops.object.shade_smooth()
    return obj


def primitive_cube(name, location, scale, rotation=(0, 0, 0), material=None, bevel=0.0, bevel_segments=2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    select_only([obj])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material is not None:
        obj.data.materials.append(material)
    if bevel > 0:
        apply_modifier(obj, "BEVEL", width=bevel, segments=bevel_segments, limit_method="ANGLE", angle_limit=math.radians(40))
    return obj


def triangle_count(obj) -> int:
    return sum(max(1, len(poly.vertices) - 2) for poly in obj.data.polygons)


def export_glb(objs, filepath, apply=True) -> None:
    path = Path(filepath)
    path.parent.mkdir(parents=True, exist_ok=True)
    select_only(objs)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=apply,
        export_yup=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_materials="EXPORT",
    )
    tris = sum(triangle_count(o) for o in objs if o.type == "MESH")
    print(f"EXPORTED {path} | {len(objs)} objects | {tris} triangles | {path.stat().st_size / 1024:.1f} KB")


def rand_unit(rng: random.Random) -> Vector:
    while True:
        v = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
        if 0.05 < v.length <= 1.0:
            return v.normalized()
