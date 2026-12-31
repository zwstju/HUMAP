"""Q1. Describe an observed split without treating branch purity as spatial separation."""
import argparse
import json
from collections import Counter
from itertools import combinations
from math import dist
from pathlib import Path


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def compare(samples, result, parent, pair):
    labels = {s["id"]: s["label"] for s in samples}
    points = {p["node_id"]: p for p in read(result / "levels.json")}
    branches = {b["node_id"]: b for b in read(result / "hierarchy.json")}
    representatives = read(result / "humap-run.json")["representative_ids"]
    branch = branches[parent]
    fixed = set(branch["member_ids"])
    left, right = pair
    if left == right or not set(pair) <= {labels[i] for i in fixed}:
        raise ValueError("Choose two distinct classes present in the selected branch")

    def row(key):
        p = points[key]
        if p["level"]:
            ids = set(branches[key]["member_ids"])
            raw = representatives[key]
        else:
            ids = {p["id"]}
            raw = p["id"]
        counts = Counter(labels[i] for i in ids)
        return dict(node_id=key, level=p["level"], xy=[p["x"], p["y"]],
                    representative_id=raw, representative_label=labels[raw],
                    n=len(ids), counts=dict(sorted(counts.items())),
                    shares={k: v / len(ids) for k, v in sorted(counts.items())},
                    member_ids=sorted(ids))

    children = [row(key) for key in branch["child_ids"]]
    if fixed != {i for c in children for i in c["member_ids"]}:
        raise ValueError("The two levels do not cover the same IDs")
    reps = Counter(c["representative_label"] for c in children)
    mixed = [c for c in children if left in c["counts"] and right in c["counts"]]
    # Compare positions within one projection only. Exclude mixed nodes from
    # the geometric check, but count and report every excluded observation.
    pure = {k: [c for c in children if set(c["counts"]) == {k}] for k in pair}
    within = {k: max((dist(a["xy"], b["xy"]) for a, b in combinations(pure[k], 2)),
                     default=None) for k in pair}
    between = min((dist(a["xy"], b["xy"]) for a in pure[left] for b in pure[right]),
                  default=None)
    return dict(pair=pair, before=row(parent), after=children,
                representative_counts=dict(reps), missing_representatives=sorted(set(pair)-reps.keys()),
                mixed_nodes=[c["node_id"] for c in mixed],
                mixed_members=len({i for c in mixed for i in c["member_ids"]}),
                pure_nodes={k: [c["node_id"] for c in pure[k]] for k in pair},
                max_within=within, min_between=between)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sample_table", type=Path)
    parser.add_argument("result", type=Path)
    parser.add_argument("parent")
    parser.add_argument("labels", nargs=2)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    report = compare(read(args.sample_table), args.result, args.parent, args.labels)
    text = json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text, encoding="utf-8")
    else:
        print(text)
