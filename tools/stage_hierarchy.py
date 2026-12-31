"""Validate aligned run files and stage only presentation assets for ui-core."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import shutil
import struct
import zlib

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "web/public/real"


def read(path):
    return json.loads(path.read_bytes())


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False), encoding="utf-8")


def png(gray):
    """Encode the original 28x28 uint8 matrix with no rescaling."""
    def chunk(key, data):
        return struct.pack(">I", len(data)) + key + data + struct.pack(">I", zlib.crc32(key + data))
    assert gray.shape == (28, 28) and gray.dtype == np.uint8
    header = struct.pack(">2I5B", 28, 28, 8, 0, 0, 0, 0)
    scanlines = b"".join(b"\0" + row.tobytes() for row in gray)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(scanlines)) + chunk(b"IEND", b"")


def stage(batch, local_baselines):
    if not re.fullmatch(r"(pilot|main)/(fashion|mnist|pbmc)/[A-Za-z0-9_-]+", batch):
        raise ValueError("Expected mode/dataset/run, e.g. pilot/fashion/r1")
    mode, dataset, run = batch.split("/")
    source = ROOT / "data" / mode / dataset
    result = ROOT / "results" / batch
    target = PUBLIC / batch
    manifest = read(source / "manifest.json")
    samples = read(source / "samples.json")
    meta = read(result / "humap-run.json")
    ids = {s["id"] for s in samples}
    n = len(samples)
    if (manifest.get("synthetic") or manifest["dataset"] != dataset or manifest["n"] != n
            or len(ids) != n or not all(re.fullmatch(r"[\w.-]+", i) for i in ids)):
        raise ValueError("Invalid samples or manifest")
    inp = source / "input.npz"
    if inp.exists():
        if meta["input_sha256"] != hashlib.sha256(inp.read_bytes()).hexdigest():
            raise ValueError("HUMAP run used another input.npz")
        with np.load(inp, allow_pickle=False) as a:
            if {s["id"]: (s["row"], s["label"]) for s in samples} != {
                    key: (i, label) for i, (key, label) in enumerate(zip(a["ids"].tolist(), a["labels"].tolist()))}:
                raise ValueError("Samples and input disagree")
    def check_points(rows):
        if len(rows) != n or {r["id"] for r in rows} != ids or not all(
                np.isfinite([r["x"], r["y"]]).all() for r in rows):
            raise ValueError("Point IDs or coordinates are invalid")
    levels = read(result / "levels.json")
    check_points([p for p in levels if p["level"] == 0])
    members = {p["node_id"]: {p["id"]} for p in levels if p["level"] == 0}
    depth = {p["node_id"]: p["level"] for p in levels}
    for b in sorted(read(result / "hierarchy.json"), key=lambda b: b["level"]):
        union = set().union(*(members[c] for c in b["child_ids"]))
        if (union != set(b["member_ids"]) or len(union) != len(b["member_ids"])
                or any(depth[c] != b["level"]-1 for c in b["child_ids"])
                or meta["representative_ids"][b["node_id"]] not in union):
            raise ValueError("Invalid edge or coverage for " + b["node_id"])
        members[b["node_id"]] = union
    names = ["samples", "levels", "hierarchy", "tsne", "umap", "humap-run"]
    for method in ["humap", "tsne", "umap"]:
        if method != "humap":
            check_points(read(result / (method + ".json")))
        quality = read(result / ("quality-" + method + ".json"))
        if len(quality) != n*3 or {(q["id"], q["k"]) for q in quality if q["method"] == method} != {
                (i, k) for i in ids for k in (5, 15, 30)}:
            raise ValueError("Incomplete quality table for " + method)
        neighbors = read(result / ("neighbors-" + method + ".json"))
        if {r["id"] for r in neighbors} != ids or any(
                r["neighbor_id"] not in ids or r["id"] == r["neighbor_id"] or r["method"] != method for r in neighbors):
            raise ValueError("Invalid neighbor table for " + method)
        del neighbors
        names.extend(["neighbors-" + method, "quality-" + method])
    target.mkdir(parents=True, exist_ok=True)
    for name in names:
        parent = source if name == "samples" else result
        shutil.copyfile(parent / (name + ".json"), target / (name + ".json"))
    if dataset != "pbmc":
        images = {}
        raw = None
        for s in samples:
            file = s["id"] + ".png"
            if (source / "images" / file).is_file():
                content = (source / "images" / file).read_bytes()
            else:
                if raw is None:
                    with np.load(inp, allow_pickle=False) as a:
                        raw = a["images"]
                content = png(raw[s["row"]])
            images[s["id"]] = base64.b64encode(content).decode("ascii")
        write(target / "thumbnails.json", images)
        manifest["thumbnails"] = "thumbnails.json"
    for filename in ("summary.csv", "baseline-params.json"):
        if (result / filename).is_file():
            shutil.copyfile(result / filename, target / filename)
    manifest.update(synthetic=False, input_sha256=meta["input_sha256"],
                    baseline_source="本地联调基线" if local_baselines else "组内交接基线")
    write(target / "evidence-provenance.json", {
        "methods": ["humap", "umap", "tsne"], "batch": batch, "thumbnails": manifest.get("thumbnails"),
        "baseline_source": manifest["baseline_source"], "input_sha256": meta["input_sha256"]
    })
    write(target / "representatives.json", meta["representative_ids"])
    manifest["representatives"] = "representatives.json"
    write(target / "manifest.json", manifest)
    print(batch, n, "samples verified")
    return dict(mode=mode, dataset=dataset, run=run)


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("batches", nargs="*", default=["pilot/fashion/r1"])
    args.add_argument("--local-baselines", action="append", default=[], metavar="BATCH")
    opt = args.parse_args()
    entries = [stage(b, b in opt.local_baselines) for b in opt.batches]
    write(PUBLIC / "humap-batches.json", entries)
