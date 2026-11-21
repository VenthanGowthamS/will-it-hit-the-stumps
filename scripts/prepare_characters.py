"""Copy the CC0 Quaternius character we use into static/assets/, web-sized.

    python3 scripts/prepare_characters.py "/path/to/Universal Base Characters[Standard].zip"

Get the zip (free, CC0) from https://quaternius.itch.io/universal-base-characters.
Takes the male base body (with eyebrows and eyes) and one hairstyle, shrinks
textures from 2048 px PNG to 1024 px JPEG (macOS `sips`), drops the roughness
map, and rewrites the glTF image references. Output stays well under 5 MB.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "static" / "assets" / "characters"
PACK = "Universal Base Characters[Standard]"
BODY_DIR = f"{PACK}/Base Characters/Godot - UE/"
HAIR_DIR = f"{PACK}/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/"

FILES = {
    BODY_DIR: ["Superhero_Male_FullBody.gltf", "Superhero_Male_FullBody.bin"],
    HAIR_DIR: ["Hair_SimpleParted.gltf", "Hair_SimpleParted.bin"],
}
TEXTURE_SIZE = 1024


def to_jpeg(src: Path, dst: Path, size: int) -> None:
    subprocess.run(
        ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "85", "-Z", str(size), str(src), "--out", str(dst)],
        check=True, capture_output=True,
    )


def rewrite(gltf_path: Path, src_dir: Path, drop_roughness: bool) -> list[str]:
    g = json.loads(gltf_path.read_text())
    if drop_roughness:
        for m in g["materials"]:
            pbr = m.get("pbrMetallicRoughness", {})
            if pbr.pop("metallicRoughnessTexture", None) is not None:
                pbr["roughnessFactor"] = 0.6
    used = {t["source"] for m in g["materials"] for t in _textures(m)}
    written = []
    for i, img in enumerate(g["images"]):
        if i not in used:
            continue
        uri = img["uri"]
        src = src_dir / uri
        if not src.exists():  # some glTFs point at "<name>_png.png" copies
            src = src_dir / uri.replace("_png.png", ".png")
        new = Path(uri).stem.replace("_png", "") + ".jpg"
        size = 256 if "Eye" in uri else TEXTURE_SIZE
        to_jpeg(src, OUT / new, size)
        img["uri"] = new
        img["mimeType"] = "image/jpeg"
        written.append(new)
    gltf_path.write_text(json.dumps(g, separators=(",", ":")))
    return written


def _textures(material: dict) -> list[dict]:
    pbr = material.get("pbrMetallicRoughness", {})
    out = [material.get("normalTexture"), pbr.get("baseColorTexture"), pbr.get("metallicRoughnessTexture")]
    return [{"source": t["index"]} for t in out if t]


def main(zip_path: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(zip_path) as z:
        tmp = Path(tmp)
        names = z.namelist()
        for folder in FILES:
            for n in names:
                if n.startswith(folder) and not n.endswith("/"):
                    z.extract(n, tmp)
        for folder, files in FILES.items():
            for f in files:
                shutil.copyfile(tmp / folder / f, OUT / f)
        for folder, files in FILES.items():
            gltf = OUT / files[0]
            print(gltf.name, "->", rewrite(gltf, tmp / folder, drop_roughness=True))
        license_txt = z.read(f"{PACK}/License_Standard.txt").decode()
        (OUT / "LICENSE-Quaternius.txt").write_text(license_txt)
    total = sum(p.stat().st_size for p in OUT.iterdir())
    print(f"wrote {OUT.relative_to(ROOT)}: {total / 1e6:.1f} MB")


if __name__ == "__main__":
    main(sys.argv[1])
