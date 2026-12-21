#!/usr/bin/env python3
"""Deterministic RGBA icon generator for ClipChord (no third-party dependencies).

Renders a matte-obsidian hardware switchboard badge with a 3x3 tactile keycap
grid, warm amber active keycap LED, and vermilion secret accent dot, then emits
the PNG, ICO, and ICNS assets expected by Tauri v2 (`generate_context!()`).
"""

from __future__ import annotations

import math
import os
import struct
import zlib

OUT_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "src-tauri",
    "icons",
)


def rounded_rect_sdf(px: float, py: float, cx: float, cy: float, hw: float, hh: float, r: float) -> float:
    dx = abs(px - cx) - (hw - r)
    dy = abs(py - cy) - (hh - r)
    return math.hypot(max(dx, 0.0), max(dy, 0.0)) + min(max(dx, dy), 0.0) - r


def mix(c1: tuple[float, float, float, float], c2: tuple[float, float, float, float], t: float) -> tuple[float, float, float, float]:
    t = max(0.0, min(1.0, t))
    return (
        c1[0] + (c2[0] - c1[0]) * t,
        c1[1] + (c2[1] - c1[1]) * t,
        c1[2] + (c2[2] - c1[2]) * t,
        c1[3] + (c2[3] - c1[3]) * t,
    )


def blend_over(dst: tuple[float, float, float, float], src: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    sa = src[3]
    da = dst[3]
    oa = sa + da * (1.0 - sa)
    if oa <= 1e-6:
        return (0.0, 0.0, 0.0, 0.0)
    return (
        (src[0] * sa + dst[0] * da * (1.0 - sa)) / oa,
        (src[1] * sa + dst[1] * da * (1.0 - sa)) / oa,
        (src[2] * sa + dst[2] * da * (1.0 - sa)) / oa,
        oa,
    )


def coverage(dist: float, aa: float) -> float:
    return max(0.0, min(1.0, 0.5 - dist / aa))


def render_icon(size: int) -> bytes:
    """Return raw RGBA pixel bytes (top-to-bottom) for a square icon."""
    aa = max(1.0, size * 0.014)
    buf = bytearray(size * size * 4)

    # Color palette matching ClipChord Matte Obsidian hardware theme
    chassis_top = (30.0, 30.0, 27.0, 1.0)
    chassis_bot = (14.0, 14.0, 13.0, 1.0)
    bezel = (66.0, 64.0, 58.0, 0.65)
    cap_idle = (38.0, 38.0, 35.0, 1.0)
    cap_active = (229.0, 149.0, 50.0, 1.0)     # amber LED key
    cap_sage = (78.0, 159.0, 118.0, 1.0)       # zipper/transform sage key
    cap_secret = (224.0, 83.0, 60.0, 1.0)      # vermilion secret key
    led_bone = (243.0, 239.0, 230.0, 0.92)

    cx = cy = (size - 1) * 0.5
    pad = size * 0.06
    half = size * 0.5 - pad
    radius = size * 0.23

    # 3x3 keycap grid geometry inside the chassis
    grid_span = size * 0.58
    cell_gap = size * 0.055
    cell_size = (grid_span - 2.0 * cell_gap) / 3.0
    cell_half = cell_size * 0.5
    cell_r = cell_size * 0.24
    start = cx - grid_span * 0.5 + cell_half

    centers = []
    for row in range(3):
        for col in range(3):
            centers.append((row, col, start + col * (cell_size + cell_gap), start + row * (cell_size + cell_gap)))

    for y in range(size):
        py = float(y)
        grad_t = py / max(1.0, float(size - 1))
        base_chassis = mix(chassis_top, chassis_bot, grad_t)
        for x in range(size):
            px = float(x)
            col = (0.0, 0.0, 0.0, 0.0)

            # Outer rounded squircle chassis
            d_outer = rounded_rect_sdf(px, py, cx, cy, half, half, radius)
            a_outer = coverage(d_outer, aa)
            if a_outer <= 0.0:
                continue

            col = blend_over(col, (base_chassis[0], base_chassis[1], base_chassis[2], a_outer))

            # Subtle inner milled rim highlight
            rim_band = 1.0 - max(0.0, min(1.0, abs(d_outer + size * 0.014) / (size * 0.016)))
            if rim_band > 0.0:
                top_bias = max(0.15, 1.0 - grad_t * 0.9)
                col = blend_over(col, (bezel[0], bezel[1], bezel[2], bezel[3] * rim_band * top_bias * a_outer))

            # 3x3 tactile keycaps
            for row, cidx, kx, ky in centers:
                d_cap = rounded_rect_sdf(px, py, kx, ky, cell_half, cell_half, cell_r)
                a_cap = coverage(d_cap, aa)
                if a_cap > 0.0:
                    if (row, cidx) == (0, 0):
                        fill = cap_active
                    elif (row, cidx) == (0, 2):
                        fill = cap_secret
                    elif (row, cidx) == (2, 1):
                        fill = cap_sage
                    else:
                        shade = 1.0 - ((py - (ky - cell_half)) / max(1.0, cell_size)) * 0.14
                        fill = (cap_idle[0] * shade, cap_idle[1] * shade, cap_idle[2] * shade, 1.0)
                    col = blend_over(col, (fill[0], fill[1], fill[2], a_cap))

                    # Subtle top legend dot inside active amber keycap
                    if (row, cidx) == (0, 0) and size >= 32:
                        d_dot = math.hypot(px - kx, py - ky) - cell_size * 0.17
                        a_dot = coverage(d_dot, aa)
                        if a_dot > 0.0:
                            col = blend_over(col, (led_bone[0], led_bone[1], led_bone[2], led_bone[3] * a_dot))
                elif (row, cidx) in ((0, 0), (0, 2)) and d_cap < size * 0.08:
                    # Subtle hardware LED bloom around active & secret caps
                    glow = math.exp(-(d_cap / (size * 0.042)) ** 2) * 0.22
                    gc = cap_active if (row, cidx) == (0, 0) else cap_secret
                    col = blend_over(col, (gc[0], gc[1], gc[2], glow * a_outer))

            idx = (y * size + x) * 4
            buf[idx] = max(0, min(255, int(round(col[0]))))
            buf[idx + 1] = max(0, min(255, int(round(col[1]))))
            buf[idx + 2] = max(0, min(255, int(round(col[2]))))
            buf[idx + 3] = max(0, min(255, int(round(col[3] * 255.0))))
    return bytes(buf)


def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def encode_png(size: int, rgba: bytes) -> bytes:
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    rows = []
    stride = size * 4
    for y in range(size):
        rows.append(b"\x00" + rgba[y * stride : (y + 1) * stride])
    idat = zlib.compress(b"".join(rows), level=9)
    return b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", ihdr) + png_chunk(b"IDAT", idat) + png_chunk(b"IEND", b"")


def encode_ico(png_32: bytes, png_256: bytes) -> bytes:
    # ICONDIR: reserved(0), type(1=ICO), count(2)
    header = struct.pack("<HHH", 0, 1, 2)
    offset = 6 + 16 * 2
    e1 = struct.pack("<BBBBHHII", 32, 32, 0, 0, 1, 32, len(png_32), offset)
    offset += len(png_32)
    e2 = struct.pack("<BBBBHHII", 0, 0, 0, 0, 1, 32, len(png_256), offset)
    return header + e1 + e2 + png_32 + png_256


def encode_icns(png_256: bytes, png_512: bytes) -> bytes:
    # ICNS wrapping PNG chunks: ic08 (256x256 PNG) and ic09 (512x512 PNG)
    chunks = (
        b"ic08" + struct.pack(">I", len(png_256) + 8) + png_256
        + b"ic09" + struct.pack(">I", len(png_512) + 8) + png_512
    )
    return b"icns" + struct.pack(">I", len(chunks) + 8) + chunks


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    rendered = {}
    for sz in (32, 128, 256, 512):
        rendered[sz] = encode_png(sz, render_icon(sz))

    outputs = {
        "32x32.png": rendered[32],
        "128x128.png": rendered[128],
        "128x128@2x.png": rendered[256],
        "icon.png": rendered[512],
        "icon.ico": encode_ico(rendered[32], rendered[256]),
        "icon.icns": encode_icns(rendered[256], rendered[512]),
    }
    for name, payload in outputs.items():
        path = os.path.join(OUT_DIR, name)
        with open(path, "wb") as fh:
            fh.write(payload)
        print(f"wrote {path} ({len(payload)} bytes)")


if __name__ == "__main__":
    main()
