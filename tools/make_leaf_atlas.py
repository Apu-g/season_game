#!/usr/bin/env python3
"""Generate the CC0 leaf-card atlas used by every tree, shrub and ground cover.

Output: public/assets/common/leaf_atlas.png (1024x512 RGBA, 4 columns x 2 rows).
Row 0 (top): maple, oval leaf, blossom cluster, needle sprig.
Row 1: grass tuft, wildflowers, single leaf, fern frond.

The atlas is greyscale-white on purpose: the season config tints it per material.
Pure stdlib so it runs on a fresh clone without Pillow.
"""
from __future__ import annotations

import math
import random
import struct
import zlib
from pathlib import Path

W, H = 1024, 512
CELL = 256
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "assets" / "common" / "leaf_atlas.png"


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else hi if v > hi else v


def seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    denom = vx * vx + vy * vy
    t = clamp((wx * vx + wy * vy) / denom) if denom > 1e-9 else 0.0
    dx, dy = px - (ax + vx * t), py - (ay + vy * t)
    return math.hypot(dx, dy), t


# ---------------------------------------------------------------- shapes
def maple(x, y):
    r = math.hypot(x, y)
    th = math.atan2(y, x)
    lobe = abs(math.cos(2.5 * (th - math.pi / 2)))
    edge = 0.94 * (0.18 + 0.82 * lobe**2.4) * (1.0 + 0.035 * math.cos(th * 18.0))
    inside = r < edge
    # stem
    if not inside and -1.0 < y < -0.58 and abs(x + 0.05 * (y + 0.6)) < 0.03:
        inside = True
    shade = 0.78 + 0.18 * (1.0 - r)
    # veins follow the five lobes
    for k in range(-2, 3):
        ang = math.pi / 2 + k * (2 * math.pi / 5)
        d, t = seg_dist(x, y, 0, 0, math.cos(ang) * 0.48, math.sin(ang) * 0.48)
        if d < 0.022 + 0.016 * (1 - t):
            shade = 1.0
    return inside, shade


def oval(x, y, sx=0.5, sy=0.93):
    if abs(y) > sy:
        return False, 0.0
    half = sx * max(0.0, 1.0 - (y / sy) ** 2) ** 0.62
    half *= 1.0 + 0.08 * math.sin(y * 5.0 + 0.4)
    inside = abs(x) < half
    if not inside and -1.0 < y < -sy + 0.1 and abs(x) < 0.028:
        inside = True
    shade = 0.80 + 0.17 * (1.0 - min(1.0, abs(x) / max(half, 1e-4))) - 0.07 * (y + sy) / (2 * sy)
    if abs(x) < 0.022:
        shade = 1.0
    for yy in (-0.5, -0.1, 0.3, 0.62):
        if seg_dist(x, y, 0, yy, sx * 0.7 * (1 if yy < 0.2 else 0.5), yy + 0.26)[0] < 0.014:
            shade = 0.95
        if seg_dist(x, y, 0, yy, -sx * 0.7 * (1 if yy < 0.2 else 0.5), yy + 0.26)[0] < 0.014:
            shade = 0.95
    return inside, shade


BLOOMS = [(0.02, 0.36, 0.36, 0.2), (-0.38, -0.02, 0.33, 0.8), (0.35, -0.12, 0.34, 1.5), (-0.12, -0.5, 0.3, 2.4), (0.45, 0.55, 0.24, 0.6)]


def blossom(x, y):
    for cx, cy, rad, rot in BLOOMS:
        dx, dy = x - cx, y - cy
        r = math.hypot(dx, dy)
        if r > rad:
            continue
        th = math.atan2(dy, dx) - rot
        petal = rad * (0.34 + 0.66 * abs(math.cos(2.5 * th)) ** 0.72)
        if r < petal:
            shade = 0.80 + 0.2 * (r / rad)
            if r < rad * 0.15:
                shade = 0.58
            elif abs(math.sin(2.5 * th)) < 0.12 and r < petal * 0.8:
                shade = 0.70
            return True, shade
    return False, 0.0


NEEDLES = []
_rng = random.Random(11)
for _i in range(15):
    yy = -0.82 + _i * 0.117
    ln = 0.42 * (1.0 - 0.45 * abs(yy + 0.05)) + _rng.uniform(-0.04, 0.04)
    for side in (-1, 1):
        ang = math.radians(_rng.uniform(34, 52))
        NEEDLES.append((0.04 * side, yy, side * ln * math.sin(ang), yy + ln * math.cos(ang)))


def needle(x, y):
    inside = False
    shade = 0.0
    d, t = seg_dist(x, y, 0.0, -0.93, 0.015, 0.9)
    if d < 0.028:
        return True, 0.82
    for ax, ay, bx, by in NEEDLES:
        d, t = seg_dist(x, y, ax, ay, bx, by)
        w = 0.024 * (1.0 - 0.72 * t)
        if d < w:
            inside = True
            shade = max(shade, 0.74 + 0.24 * t)
    return inside, shade


def _bezier(p0, p1, p2, t):
    u = 1 - t
    return u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]


GRASS = []
_grng = random.Random(5)
for _i in range(20):
    x0 = _grng.uniform(-0.42, 0.42)
    height = _grng.uniform(0.55, 0.97)
    lean = _grng.uniform(-0.55, 0.55) + x0 * 0.6
    pts = [_bezier((x0 * 0.35, -0.97), (x0 * 0.7 + lean * 0.35, -0.97 + height * 0.55), (x0 + lean, -0.97 + height), k / 8) for k in range(9)]
    GRASS.append((pts, _grng.uniform(0.042, 0.068)))


def grass(x, y):
    for pts, base_w in GRASS:
        for k in range(8):
            ax, ay = pts[k]
            bx, by = pts[k + 1]
            d, t = seg_dist(x, y, ax, ay, bx, by)
            w = base_w * (1.0 - 0.86 * (k + t) / 8.0)
            if d < w:
                return True, 0.74 + 0.26 * (k + t) / 8.0
    return False, 0.0


FLOWERS = [(-0.34, 0.52, 0.25, 0.2), (0.28, 0.68, 0.28, 0.9), (0.02, 0.16, 0.23, 1.7), (-0.48, -0.05, 0.2, 2.5), (0.45, 0.18, 0.22, 0.4), (0.12, -0.34, 0.2, 1.1)]


def wildflower(x, y):
    for cx, cy, rad, rot in FLOWERS:
        # stem
        if abs(x - cx * 0.35) < 0.022 and -0.98 < y < cy:
            return True, 0.72
        dx, dy = x - cx, y - cy
        r = math.hypot(dx, dy)
        if r < rad:
            th = math.atan2(dy, dx) - rot
            petal = rad * (0.38 + 0.62 * abs(math.cos(2.5 * th)) ** 0.65)
            if r < petal:
                return True, 0.60 if r < rad * 0.2 else 0.86 + 0.14 * (r / rad)
    # leaves
    for cx, cy, sx, sy in [(-0.22, -0.45, 0.15, 0.3), (0.2, -0.6, 0.14, 0.26), (-0.05, -0.15, 0.12, 0.25)]:
        dx, dy = (x - cx) / sx, (y - cy) / sy
        if dx * dx + dy * dy < 1.0:
            return True, 0.8
    return False, 0.0


def single_leaf(x, y):
    inside, shade = oval(x * 0.92, y * 0.9 + 0.03, 0.62, 0.86)
    if not inside and abs(x) < 0.025 and -1.0 < y < -0.76:
        return True, 0.75
    return inside, shade


def fern(x, y):
    # curved rachis
    spine = [(_rix := 0.07 * math.sin((yy + 0.95) * 2.6), yy) for yy in [-0.95 + 1.9 * k / 12 for k in range(13)]]
    for k in range(12):
        d, t = seg_dist(x, y, *spine[k], *spine[k + 1])
        if d < 0.026 * (1 - 0.7 * (k + t) / 12):
            return True, 0.82
    for k in range(1, 13):
        t = k / 13.0
        sx, sy = spine[k]
        length = (0.68 * (1.0 - t) ** 0.78 + 0.06) * (0.95 + 0.08 * math.sin(k * 2.1))
        for side in (-1, 1):
            angle = 0.34  # tilt toward the tip
            bx = sx + side * length * math.cos(angle)
            by = sy + length * math.sin(angle)
            d, u = seg_dist(x, y, sx, sy, bx, by)
            w = 0.06 * (1.0 - 0.84 * u) * (0.55 + 0.45 * (1 - t))
            if d < w:
                return True, 0.76 + 0.24 * u
    return False, 0.0


SHAPES = [
    [("maple", maple), ("oval", lambda x, y: oval(x, y, 0.52, 0.93)), ("blossom", blossom), ("needle", needle)],
    [("grass", grass), ("wildflower", wildflower), ("single", single_leaf), ("fern", fern)],
]


def main() -> None:
    rgba = bytearray(W * H * 4)
    # White rim so bilinear filtering near cell borders never pulls black.
    for i in range(0, W * H * 4, 4):
        rgba[i] = rgba[i + 1] = rgba[i + 2] = 235
        rgba[i + 3] = 0

    offsets = [(-0.25, -0.25), (0.25, -0.25), (-0.25, 0.25), (0.25, 0.25)]
    for row in range(2):
        for col in range(4):
            name, fn = SHAPES[row][col]
            ox, oy = col * CELL, row * CELL
            total = 0.0
            shade = 0.0
            for py in range(CELL):
                for px in range(CELL):
                    inside_c, shade_c = fn(((px + 0.5) / CELL) * 2 - 1, 1 - ((py + 0.5) / CELL) * 2)
                    hits = 0
                    for dx, dy in offsets:
                        ok, _ = fn(((px + 0.5 + dx) / CELL) * 2 - 1, 1 - ((py + 0.5 + dy) / CELL) * 2)
                        if ok:
                            hits += 1
                    alpha = hits / 4.0
                    if alpha <= 0:
                        continue
                    rng = random.Random((row * 4 + col) * 1000003 + px * 919 + py * 31)
                    grain = rng.uniform(-0.035, 0.035)
                    val = clamp((shade_c if inside_c else 0.9) + grain, 0.0, 1.0)
                    idx = ((oy + py) * W + (ox + px)) * 4
                    rgba[idx] = int(clamp(val * 0.96) * 255)
                    rgba[idx + 1] = int(clamp(val * 1.0) * 255)
                    rgba[idx + 2] = int(clamp(val * 0.93) * 255)
                    rgba[idx + 3] = int(alpha * 255)
                    total += alpha
                    shade += shade_c * alpha
            print(f"atlas {name}: coverage {total / (CELL * CELL):.2%}")

    raw = bytearray()
    for y in range(H):
        raw.append(0)
        raw.extend(rgba[y * W * 4:(y + 1) * W * 4])

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(png)
    print(f"wrote {OUT.relative_to(ROOT)} ({len(png) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
