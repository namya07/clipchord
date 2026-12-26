#!/usr/bin/env python3
"""Build scrollbar-free showcase PNGs, animated demo GIF, and 1280x640 social preview."""

from __future__ import annotations

import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

DEFAULT_INPUT_DIR = Path(
    "/home/antigravity/.gemini/jetski/brain/3f943f0198bb9dbf56d7a40e31a7c81a/browser_sandbox/screenshots"
)
REPO_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = REPO_ROOT / "docs" / "assets"
ICON_PATH = REPO_ROOT / "src-tauri" / "icons" / "128x128.png"

FRAMES = {
    "compact": "step_2_shot_1_frame_1_compact.png",
    "switchboard_raw": "step_4_shot_1_frame_2_switchboard_raw.png",
    "switchboard_ts": "step_6_shot_1_frame_3_switchboard_ts.png",
    "switchboard_zod": "step_8_shot_1_frame_4_switchboard_zod.png",
    "palette": "step_10_shot_1_frame_5_palette.png",
    "strict_mask": "step_14_shot_1_frame_6_strict_mask.png",
    "light": "step_16_shot_1_frame_7_light.png",
}

MAX_GIF_BYTES = int(1.5 * 1024 * 1024)


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in candidates:
        p = Path(path)
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default()


def crop_compact(img: Image.Image) -> Image.Image:
    # No vertical scrollbar in compact mode; pill centered at x=640.
    return img.crop((180, 0, 1100, 570)).convert("RGB")


def crop_expanded(img: Image.Image, label: str) -> Image.Image:
    # Expanded mode has a 15px scrollbar (x=1265..1280); island centered at x=632.5.
    # Verify heading row stays safely below y=550.
    if label != "light":
        for y in range(548, 590):
            row_max = max(max(img.getpixel((x, y))[:3]) for x in range(460, 810))
            if row_max > 120:
                if y <= 550:
                    raise ValueError(f"Heading text detected too high in {label} at y={y}")
                break
    else:
        for y in range(548, 590):
            row_min = min(min(img.getpixel((x, y))[:3]) for x in range(460, 810))
            if row_min < 80:
                if y <= 550:
                    raise ValueError(f"Heading text detected too high in {label} at y={y}")
                break

    body = img.crop((172, 0, 1092, 550)).convert("RGB")
    # Rows 0..12 are pure background (island top border begins at y=16).
    top_strip = img.crop((172, 0, 1092, 12)).convert("RGB").resize((920, 20), Image.Resampling.BILINEAR)
    canvas = Image.new("RGB", (920, 570))
    canvas.paste(top_strip, (0, 0))
    canvas.paste(body, (0, 20))
    return canvas


def build_demo_gif(cropped: dict[str, Image.Image], out_path: Path) -> None:
    sequence = [
        ("compact", 1600),
        ("switchboard_raw", 1800),
        ("switchboard_ts", 1900),
        ("switchboard_zod", 1800),
        ("palette", 1800),
        ("strict_mask", 1900),
        ("light", 2000),
    ]

    for width, colors in [(760, 192), (760, 128), (720, 128), (680, 96)]:
        height = round(570 * width / 920)
        scaled = {
            k: v.resize((width, height), Image.Resampling.LANCZOS) for k, v in cropped.items()
        }

        frames: list[Image.Image] = []
        durations: list[int] = []
        for idx, (key, dwell_ms) in enumerate(sequence):
            cur = scaled[key]
            nxt = scaled[sequence[(idx + 1) % len(sequence)][0]]

            frames.append(cur)
            durations.append(dwell_ms)

            # 2-frame smooth alpha crossfade into next state
            for alpha in (0.33, 0.67):
                blended = Image.blend(cur, nxt, alpha)
                frames.append(blended)
                durations.append(80)

        # Build a shared adaptive palette for smaller, cleaner GIF output
        sample = Image.new("RGB", (width, height * len(sequence)))
        for idx, (key, _) in enumerate(sequence):
            sample.paste(scaled[key], (0, idx * height))
        palette_img = sample.quantize(colors=colors, method=Image.Quantize.MEDIANCUT)

        quantized = [
            f.quantize(palette=palette_img, dither=Image.Dither.FLOYDSTEINBERG) for f in frames
        ]
        quantized[0].save(
            out_path,
            format="GIF",
            save_all=True,
            append_images=quantized[1:],
            duration=durations,
            loop=0,
            optimize=True,
        )
        size = out_path.stat().st_size
        print(
            f"GIF attempt width={width} colors={colors}: {size:,} bytes ({size / 1024:.1f} KB)"
        )
        if size <= MAX_GIF_BYTES:
            return

    print(f"WARNING: GIF exceeded target {MAX_GIF_BYTES} bytes ({out_path.stat().st_size:,})")


def draw_rounded_card(
    base: Image.Image,
    src_crop: Image.Image,
    dest_xy: tuple[int, int],
    target_size: tuple[int, int],
    radius: int = 26,
) -> None:
    resized = src_crop.resize(target_size, Image.Resampling.LANCZOS).convert("RGBA")
    tw, th = target_size
    dx, dy = dest_xy

    # Subtle ambient drop shadow
    shadow = Image.new("RGBA", (tw + 48, th + 48), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle((24, 28, tw + 24, th + 28), radius=radius, fill=(0, 0, 0, 145))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    base.alpha_composite(shadow, (dx - 24, dy - 24))

    mask = Image.new("L", (tw, th), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, tw - 1, th - 1), radius=radius, fill=255)

    card = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    card.paste(resized, (0, 0), mask)

    border = ImageDraw.Draw(card)
    border.rounded_rectangle((0, 0, tw - 1, th - 1), radius=radius, outline=(72, 74, 80, 170), width=1)
    base.alpha_composite(card, (dx, dy))


def build_social_preview(raw_switchboard: Image.Image, out_path: Path) -> None:
    w, h = 1280, 640
    canvas = Image.new("RGBA", (w, h), (11, 11, 13, 255))

    # Very subtle radial matte depth on background
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((560, -80, 1320, 680), fill=(229, 149, 50, 16))
    gd.ellipse((-120, 320, 520, 820), fill=(78, 159, 118, 14))
    glow = glow.filter(ImageFilter.GaussianBlur(60))
    canvas.alpha_composite(glow)

    draw = ImageDraw.Draw(canvas)
    # Outer 1px matte frame
    draw.rounded_rectangle((16, 16, w - 17, h - 17), radius=24, outline=(36, 36, 34, 255), width=1)

    bold_candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    ]
    reg_candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
    ]
    mono_candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf",
        "/usr/share/fonts/truetype/freefont/FreeMonoBold.ttf",
    ]

    f_title = load_font(bold_candidates, 62)
    f_sub = load_font(reg_candidates, 23)
    f_detail = load_font(reg_candidates, 18)
    f_pill = load_font(mono_candidates, 14)
    f_url = load_font(mono_candidates, 17)

    left_x = 64

    # App icon badge
    if ICON_PATH.exists():
        icon = Image.open(ICON_PATH).convert("RGBA").resize((76, 76), Image.Resampling.LANCZOS)
        icon_mask = Image.new("L", (76, 76), 0)
        ImageDraw.Draw(icon_mask).rounded_rectangle((0, 0, 75, 75), radius=18, fill=255)
        canvas.paste(icon, (left_x, 86), icon_mask)
        draw.rounded_rectangle(
            (left_x, 86, left_x + 76, 162), radius=18, outline=(62, 62, 58, 190), width=1
        )

    # Small eyebrow label
    draw.text((left_x, 194), "DEVELOPER CLIPBOARD SWITCHBOARD", font=f_pill, fill=(229, 149, 50, 255))

    # Main title
    draw.text((left_x, 222), "ClipChord", font=f_title, fill=(242, 241, 236, 255))

    # Two-line developer tagline (strictly clear of right card at x=632)
    subtitle_lines = [
        ("Dynamic Island clipboard switchboard", f_sub, 304, (218, 218, 212, 255)),
        ("for keyboard-first developers.", f_sub, 336, (218, 218, 212, 255)),
        ("9 labeled slots · FIFO tape · 10 code transforms", f_detail, 380, (146, 148, 152, 255)),
        ("TS / Zod / ENV / YAML · RAM-only auto-burn", f_detail, 406, (146, 148, 152, 255)),
    ]
    for text, font, y_pos, color in subtitle_lines:
        bbox = draw.textbbox((left_x, y_pos), text, font=font)
        if bbox[2] > 604:
            raise ValueError(f"Social preview text '{text}' ends at x={bbox[2]} (limit 604)")
        draw.text((left_x, y_pos), text, font=font, fill=color)

    # Hardware pill tags
    pills = [
        ("TAURI v2 + RUST", (229, 149, 50, 255), (42, 31, 18, 255), (104, 70, 26, 255)),
        ("100% OFFLINE", (78, 159, 118, 255), (19, 36, 28, 255), (45, 92, 68, 255)),
        ("WIN · MAC · LINUX", (196, 198, 204, 255), (27, 28, 32, 255), (56, 58, 64, 255)),
    ]
    px = left_x
    py = 456
    for text, fg, bg, border in pills:
        bbox = draw.textbbox((0, 0), text, font=f_pill)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        pw = tw + 26
        ph = 34
        draw.rounded_rectangle((px, py, px + pw, py + ph), radius=9, fill=bg, outline=border, width=1)
        draw.text((px + 13, py + (ph - th) // 2 - 1), text, font=f_pill, fill=fg)
        px += pw + 12

    # URL footer
    draw.ellipse((left_x, 540, left_x + 10, 550), fill=(78, 159, 118, 255))
    draw.text((left_x + 20, 534), "namya07.github.io/clipchord", font=f_url, fill=(176, 178, 182, 255))

    # Right-side crisp rounded Switchboard Dark island crop (exact island edges: x=330..935, y=16..534)
    island_crop = raw_switchboard.crop((330, 16, 935, 534))
    # Aspect ratio 605x518 -> scale to fit width=590 -> height=505, vertically centered y=68
    draw_rounded_card(canvas, island_crop, dest_xy=(632, 68), target_size=(584, 500), radius=26)

    canvas.convert("RGB").save(out_path, format="PNG", optimize=True)
    print(f"Saved {out_path} ({out_path.stat().st_size:,} bytes)")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input-dir", type=Path, default=DEFAULT_INPUT_DIR)
    args = parser.parse_args()

    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    raw: dict[str, Image.Image] = {}
    for key, filename in FRAMES.items():
        path = args.input_dir / filename
        if not path.exists():
            raise FileNotFoundError(f"Missing screenshot: {path}")
        raw[key] = Image.open(path).convert("RGB")

    cropped: dict[str, Image.Image] = {
        "compact": crop_compact(raw["compact"]),
        "switchboard_raw": crop_expanded(raw["switchboard_raw"], "switchboard_raw"),
        "switchboard_ts": crop_expanded(raw["switchboard_ts"], "switchboard_ts"),
        "switchboard_zod": crop_expanded(raw["switchboard_zod"], "switchboard_zod"),
        "palette": crop_expanded(raw["palette"], "palette"),
        "strict_mask": crop_expanded(raw["strict_mask"], "strict_mask"),
        "light": crop_expanded(raw["light"], "light"),
    }

    static_outputs = {
        "compact-island.png": cropped["compact"],
        "switchboard-dark.png": cropped["switchboard_raw"],
        "switchboard-light.png": cropped["light"],
        "command-palette.png": cropped["palette"],
    }
    for name, img in static_outputs.items():
        out = ASSETS_DIR / name
        img.save(out, format="PNG", optimize=True)
        print(f"Saved {out} {img.size} ({out.stat().st_size:,} bytes)")

    build_demo_gif(cropped, ASSETS_DIR / "clipchord-demo.gif")
    build_social_preview(raw["switchboard_raw"], ASSETS_DIR / "social-preview.png")


if __name__ == "__main__":
    main()
