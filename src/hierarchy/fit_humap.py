"""Fit the authors' HUMAP and export the full projections and adjacent mappings.

python src/hierarchy/fit_humap.py data/pilot/fashion/input.npz results/pilot/fashion/r1
"""
import argparse
import hashlib
import json
import os
import platform
import sys
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMBA_NUM_THREADS"):
    os.environ.setdefault(name, "1")

import numpy as np

if __package__:
    from .mapping import audit, build_tables, query_edges
else:
    from mapping import audit, build_tables, query_edges


def read_input(path):
    with np.load(path, allow_pickle=False) as data:
        x = np.ascontiguousarray(data["X"], dtype=np.float32)
        ids, labels = (data[k].astype(str).tolist() for k in ("ids", "labels"))
    if (x.ndim != 2 or x.shape[1] <= 2 or not np.isfinite(x).all()
            or len(ids) != len(x) or len(labels) != len(x)
            or not all(isinstance(i, str) and i.strip() for i in ids + labels)
            or len(ids) != len(set(ids))):
        raise ValueError("Check X (finite n × d, d > 2), unique ids and aligned labels")
    sample_path = path.with_name("samples.json")
    if sample_path.is_file():
        samples = json.loads(sample_path.read_text(encoding="utf-8"))
        if len(samples) != len(ids) or {s["id"]: (s["row"], s["label"]) for s in samples} != {
                key: (i, labels[i]) for i, key in enumerate(ids)}:
            raise ValueError("samples.json and input.npz disagree about IDs, rows or labels")
    return x, ids, labels


def fit(x, ratios, neighbors, min_dist, seed):
    import humap

    n = len(x)
    if not 1 <= len(ratios) <= 26 or not 0 < min_dist <= 1 or neighbors < 2:
        raise ValueError("Check ratios, min_dist in (0,1] and neighbors >= 2")
    for r in ratios:
        if not 0 < r < 1:
            raise ValueError("Each ratio must be in (0,1)")
        n = int(n * r)
        if n <= neighbors:
            raise ValueError(f"Layer size {n} must exceed n_neighbors={neighbors}")
    np.random.seed(seed)
    model = humap.HUMAP(levels=np.asarray(ratios), n_neighbors=neighbors,
                        min_dist=min_dist, init="Random", reproducible=True)
    model.fit(x)  # labels never enter the model
    model.set_focus_context(False)
    layers = range(len(ratios) + 1)
    originals = [np.array(model.original_indices(l), copy=True) for l in layers]
    # Save full-layer projections before any subset calls. A temporary subset layout
    # is not in the same frame as the full projection and must never replace it.
    coords = []
    for level in layers:
        coords.append(np.array(model.transform(level), copy=True))
        print(f"L{level}: {len(originals[level])} nodes", flush=True)
    edges = {}
    model.set_n_epochs(10)  # only the unused temporary subset layouts
    for level in range(1, len(originals)):
        def query(group):
            return model.transform(level, indices=group, class_based=False)[2]

        edges[level] = query_edges(len(originals[level]), len(originals[level-1]), query)
        # Independent check using different groups from the bit partitions.
        for offset in range(3):
            group = np.arange(offset, len(originals[level]), 3, dtype=np.int32)
            if len(group) and set(query(group)) != {i for j in group for i in edges[level][j]}:
                raise ValueError(f"L{level}: HUMAP cross-check failed")
    return originals, coords, edges


def export(input_npz, out, ratios, neighbors, min_dist, seed):
    x, ids, labels = read_input(input_npz)
    originals, coords, edges = fit(x, ratios, neighbors, min_dist, seed)
    levels, branches = build_tables(ids, originals, coords, edges)
    checks = audit(ids, originals, edges, branches)
    # Keep upper-level identity separate: only L0 has a sample 'id' in levels.json.
    source_ids = [ids[int(i)] for rows in originals for i in rows]
    representatives = {p["node_id"]: key for p, key in zip(levels, source_ids) if p["level"]}
    for c in checks:
        print(c["node_id"], "child_indices", c["child_indices"], "child_original_ids",
              c["child_original_ids"], "member_ids", c["member_ids"])
    if len(checks) < 3:
        raise ValueError("Need at least three representatives for the audit")
    meta = dict(
        method="humap", input_sha256=hashlib.sha256(input_npz.read_bytes()).hexdigest(),
        shape=list(x.shape), level_sizes=list(map(len, originals)), ratios=ratios,
        n_neighbors=neighbors, min_dist=min_dist, init="Random", reproducible=True,
        knn_algorithm="NNDescent", omp_num_threads=os.environ["OMP_NUM_THREADS"],
        numpy_seed=seed, native_seed="library default (no seed argument)",
        mapping="transform(level, indices=group, class_based=False)[2]; complementary groups + 3 cross-checks",
        subset_epochs=10, representative_ids=representatives, checks=checks,
        python=platform.python_version(), platform=platform.platform(),
        dependencies={k: version(k) for k in
                      ("humap", "numpy", "scipy", "scikit-learn", "pynndescent", "numba")},
        command=["python", *sys.argv],
    )
    out.mkdir(parents=True, exist_ok=True)
    files = {"levels.json": levels, "hierarchy.json": branches, "humap-run.json": meta}
    with TemporaryDirectory(dir=out) as tmp:
        for name, obj in files.items():
            (Path(tmp) / name).write_text(json.dumps(obj, ensure_ascii=False,
                                                     allow_nan=False, indent=1), encoding="utf-8")
        for name in files:
            (Path(tmp) / name).replace(out / name)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("input_npz", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--ratios", type=float, nargs="+", default=[0.2, 0.2])
    p.add_argument("--neighbors", type=int, default=15)
    p.add_argument("--min-dist", type=float, default=0.15)
    p.add_argument("--seed", type=int, default=42)
    export(**vars(p.parse_args()))
