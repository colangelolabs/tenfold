#!/usr/bin/env python3
"""Regenerates the app icons in public/ with the Python standard library only.

Usage: python3 scripts/make-icons.py

Writes icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png and
apple-touch-icon.png: a gold "10" on the theme colour. The maskable and
apple icons are full-bleed squares with the glyph inside the safe zone; the
others have rounded corners.
"""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public"
BACKGROUND = (0x14, 0x21, 0x3D)
GOLD = (0xFC, 0xA3, 0x11)

# Glyph geometry in units of the icon size, centred on the icon.
STEM = (-0.19, -0.11, -0.20, 0.20)  # x0, x1, y0, y1 of the "1" stem
FLAG = ((-0.11, -0.20), (-0.29, -0.09))  # slanted flag of the "1"
FLAG_HALF_WIDTH = 0.04
RING_CENTRE = (0.13, 0.0)
RING_RADII = (0.17, 0.20)
RING_THICKNESS = 0.075
ROUNDING = 0.18  # corner radius of the rounded icons


def segment_distance(px, py, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def in_glyph(x, y, scale):
    """True when the point (units of icon size, centred) lies on the "10"."""
    x, y = x / scale, y / scale
    x0, x1, y0, y1 = STEM
    if x0 <= x <= x1 and y0 <= y <= y1:
        return True
    if segment_distance(x, y, *FLAG) <= FLAG_HALF_WIDTH:
        return True
    ex, ey = (x - RING_CENTRE[0]) / RING_RADII[0], (y - RING_CENTRE[1]) / RING_RADII[1]
    ix = RING_RADII[0] - RING_THICKNESS
    iy = RING_RADII[1] - RING_THICKNESS
    inner = ((x - RING_CENTRE[0]) / ix) ** 2 + ((y - RING_CENTRE[1]) / iy) ** 2
    return ex * ex + ey * ey <= 1.0 and inner >= 1.0


def in_rounded_square(x, y):
    """True when the centred point lies inside the rounded-corner square."""
    ax, ay = abs(x), abs(y)
    inner = 0.5 - ROUNDING
    if ax <= inner or ay <= inner:
        return ax <= 0.5 and ay <= 0.5
    return math.hypot(ax - inner, ay - inner) <= ROUNDING


def render(size, scale, rounded, samples=3):
    """RGBA rows with `samples` x `samples` supersampling."""
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = a = 0.0
            for sy in range(samples):
                for sx in range(samples):
                    x = (px + (sx + 0.5) / samples) / size - 0.5
                    y = (py + (sy + 0.5) / samples) / size - 0.5
                    if rounded and not in_rounded_square(x, y):
                        continue
                    colour = GOLD if in_glyph(x, y, scale) else BACKGROUND
                    r, g, b, a = r + colour[0], g + colour[1], b + colour[2], a + 1
            if a:
                row += bytes((round(r / a), round(g / a), round(b / a), round(255 * a / samples**2)))
            else:
                row += bytes(4)
        rows.append(bytes(row))
    return rows


def write_png(path, rows):
    size = len(rows)

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    raw = b"".join(b"\x00" + row for row in rows)
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    )


def svg(scale):
    unit = 512 * scale

    def px(value, offset=256):
        return round(offset + value * unit, 1)

    x0, x1, y0, y1 = STEM
    ring = RING_CENTRE
    radii = RING_RADII
    mid = (radii[0] - RING_THICKNESS / 2, radii[1] - RING_THICKNESS / 2)
    flag_a, flag_b = FLAG
    hex_bg = "#%02x%02x%02x" % BACKGROUND
    hex_gold = "#%02x%02x%02x" % GOLD
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="{round(512 * ROUNDING)}" fill="{hex_bg}"/>
  <rect x="{px(x0)}" y="{px(y0)}" width="{round((x1 - x0) * unit, 1)}" height="{round((y1 - y0) * unit, 1)}" fill="{hex_gold}"/>
  <line x1="{px(flag_a[0])}" y1="{px(flag_a[1])}" x2="{px(flag_b[0])}" y2="{px(flag_b[1])}" stroke="{hex_gold}" stroke-width="{round(2 * FLAG_HALF_WIDTH * unit, 1)}" stroke-linecap="round"/>
  <ellipse cx="{px(ring[0])}" cy="{px(ring[1])}" rx="{round(mid[0] * unit, 1)}" ry="{round(mid[1] * unit, 1)}" fill="none" stroke="{hex_gold}" stroke-width="{round(RING_THICKNESS * unit, 1)}"/>
</svg>
"""


def main():
    OUT.mkdir(exist_ok=True)
    (OUT / "icon.svg").write_text(svg(1.25))
    write_png(OUT / "icon-192.png", render(192, 1.25, rounded=True))
    write_png(OUT / "icon-512.png", render(512, 1.25, rounded=True, samples=2))
    write_png(OUT / "icon-maskable-512.png", render(512, 1.0, rounded=False, samples=2))
    write_png(OUT / "apple-touch-icon.png", render(180, 1.1, rounded=False))


if __name__ == "__main__":
    main()
