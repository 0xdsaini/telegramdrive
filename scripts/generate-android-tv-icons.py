#!/usr/bin/env python3
"""Raster TV banner + launcher icon from public/app-logo.svg (Gram Safe mark)."""
from __future__ import annotations

import re
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SVG_PATH = ROOT / "public" / "app-logo.svg"
OUT = ROOT / "android-tv" / "app" / "src" / "main" / "res"

BRAND = (0, 136, 204)
WHITE = (255, 255, 255)

BANNER_PX = (320, 180)
ICON_PX = 192

_PATH_RE = re.compile(
    r"([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)",
)


def _read_svg_paths() -> list[str]:
    text = SVG_PATH.read_text(encoding="utf-8")
    paths = re.findall(r'<path[^>]+d="([^"]+)"', text)
    if not paths:
        raise SystemExit(f"No <path d=...> in {SVG_PATH}")
    return paths


def _cubic_points(p0, p1, p2, p3, segments: int = 16):
    out = []
    for i in range(segments + 1):
        t = i / segments
        u = 1 - t
        x = (
            u**3 * p0[0]
            + 3 * u**2 * t * p1[0]
            + 3 * u * t**2 * p2[0]
            + t**3 * p3[0]
        )
        y = (
            u**3 * p0[1]
            + 3 * u**2 * t * p1[1]
            + 3 * u * t**2 * p2[1]
            + t**3 * p3[1]
        )
        out.append((x, y))
    return out


def _quad_points(p0, p1, p2, segments: int = 14):
    out = []
    for i in range(segments + 1):
        t = i / segments
        u = 1 - t
        x = u**2 * p0[0] + 2 * u * t * p1[0] + t**2 * p2[0]
        y = u**2 * p0[1] + 2 * u * t * p1[1] + t**2 * p2[1]
        out.append((x, y))
    return out


def path_to_polygon(d: str, curve_segments: int = 14) -> list[tuple[float, float]]:
    tokens = _PATH_RE.findall(d)
    i = 0
    cmd = "M"
    x, y = 0.0, 0.0
    start_x, start_y = 0.0, 0.0
    polygon: list[tuple[float, float]] = []

    def read_float() -> float:
        nonlocal i
        while i < len(tokens) and tokens[i][0] == "":
            val = float(tokens[i][1])
            i += 1
            return val
        raise ValueError(f"expected number at token {i}")

    def has_number() -> bool:
        return i < len(tokens) and tokens[i][0] == ""

    while i < len(tokens):
        if tokens[i][0]:
            cmd = tokens[i][0]
            i += 1
            if cmd == "Z" or cmd == "z":
                polygon.append((start_x, start_y))
                x, y = start_x, start_y
                continue

        relative = cmd.islower()
        upper = cmd.upper()

        if upper == "M":
            x = read_float()
            y = read_float()
            if relative and polygon:
                x += polygon[-1][0]
                y += polygon[-1][1]
            start_x, start_y = x, y
            polygon.append((x, y))
            continue

        if upper == "L":
            while has_number():
                nx = read_float()
                ny = read_float()
                if relative:
                    nx += x
                    ny += y
                polygon.append((nx, ny))
                x, y = nx, ny
            continue

        if upper == "H":
            while has_number():
                nx = read_float()
                if relative:
                    nx += x
                polygon.append((nx, y))
                x = nx
            continue

        if upper == "C":
            while has_number():
                x1 = read_float()
                y1 = read_float()
                x2 = read_float()
                y2 = read_float()
                x3 = read_float()
                y3 = read_float()
                if relative:
                    x1 += x
                    y1 += y
                    x2 += x
                    y2 += y
                    x3 += x
                    y3 += y
                pts = _cubic_points((x, y), (x1, y1), (x2, y2), (x3, y3), curve_segments)
                polygon.extend(pts[1:])
                x, y = x3, y3
            continue

        if upper == "Q":
            while has_number():
                x1 = read_float()
                y1 = read_float()
                x2 = read_float()
                y2 = read_float()
                if relative:
                    x1 += x
                    y1 += y
                    x2 += x
                    y2 += y
                pts = _quad_points((x, y), (x1, y1), (x2, y2), curve_segments)
                polygon.extend(pts[1:])
                x, y = x2, y2
            continue

        raise ValueError(f"unsupported path command {cmd}")

    return polygon


_LOGO_POLYS: list[list[tuple[float, float]]] | None = None


def get_logo_polys() -> list[list[tuple[float, float]]]:
    global _LOGO_POLYS
    if _LOGO_POLYS is None:
        _LOGO_POLYS = [path_to_polygon(d) for d in _read_svg_paths()]
    return _LOGO_POLYS


def _scale_polys(
    polys: list[list[tuple[float, float]]],
    canvas_w: int,
    canvas_h: int,
    inset_frac: float,
) -> list[list[tuple[float, float]]]:
    flat = [p for poly in polys for p in poly]
    xs = [p[0] for p in flat]
    ys = [p[1] for p in flat]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    gw = max_x - min_x
    gh = max_y - min_y
    inset = max(0.0, min(inset_frac, 0.12))
    usable_w = canvas_w * (1 - 2 * inset)
    usable_h = canvas_h * (1 - 2 * inset)
    scale = min(usable_w / gw, usable_h / gh)
    cx_svg = (min_x + max_x) / 2
    cy_svg = (min_y + max_y) / 2
    cx = canvas_w / 2
    cy = canvas_h / 2

    def xform(px: float, py: float) -> tuple[float, float]:
        return ((px - cx_svg) * scale + cx, (py - cy_svg) * scale + cy)

    return [[xform(px, py) for px, py in poly] for poly in polys]


def compose(canvas_w: int, canvas_h: int, inset_frac: float = 0.012) -> Image.Image:
    img = Image.new("RGB", (canvas_w, canvas_h), BRAND)
    draw = ImageDraw.Draw(img)
    for poly in _scale_polys(get_logo_polys(), canvas_w, canvas_h, inset_frac):
        draw.polygon(poly, fill=WHITE)
    return img


def _remove_legacy_pngs() -> None:
    nodpi = OUT / "drawable-nodpi"
    if not nodpi.exists():
        return
    for name in (
        "tv_banner.png",
        "ic_launcher_tile.png",
        "gram_safe_tv_banner.png",
        "gram_safe_tv_icon.png",
    ):
        path = nodpi / name
        if path.exists():
            path.unlink()
            print("removed legacy", path.relative_to(ROOT))
    for legacy in ("tv_banner.png", "ic_launcher_tile.png"):
        for folder in OUT.glob("drawable-*dpi"):
            path = folder / legacy
            if path.exists():
                path.unlink()


def main() -> None:
    nodpi = OUT / "drawable-nodpi"
    nodpi.mkdir(parents=True, exist_ok=True)
    _remove_legacy_pngs()

    targets = [
        (nodpi / "gs_tv_banner.png", compose(*BANNER_PX, 0.012)),
        (nodpi / "gs_tv_icon.png", compose(ICON_PX, ICON_PX, 0.012)),
    ]
    for path, im in targets:
        im.save(path, "PNG")
        print("wrote", path.relative_to(ROOT))


if __name__ == "__main__":
    main()