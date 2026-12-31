"""Run with python tests/test_hierarchy.py. Optionally check exported batches as well."""
import json
import sys
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src.hierarchy.mapping import audit, build_tables, query_edges
from src.hierarchy.fit_humap import read_input


class HierarchyTests(unittest.TestCase):
    def setUp(self):
        self.ids = ["z", "y", "x", "w"]
        self.rows = [[3, 2, 1, 0], [1, 3, 0], [1, 0]]
        self.xy = [np.zeros((len(a), 2)) for a in self.rows]
        self.edges = {1: [[2, 1, 2], [0, 1], [3]], 2: [[0, 1], [1, 2]]}

    def test_edges_and_original_rows(self):
        levels, branches = build_tables(self.ids, self.rows, self.xy, self.edges)
        self.assertEqual([p.get("id") for p in levels[:4]], ["w", "x", "y", "z"])
        self.assertEqual(branches[-2]["member_ids"], ["y", "x", "w"])
        self.assertEqual(branches[-1]["member_ids"], ["w", "x", "z"])
        self.assertEqual(sum("B1" in b["child_ids"] for b in branches), 2)
        self.assertEqual(len(audit(self.ids, self.rows, self.edges, branches)), 3)

    def test_group_queries(self):
        for n in [3, 4, 5, 15, 16, 17, 40, 105, 200, 527, 1000]:
            with self.subTest(parents=n):
                expected = [[i, n+i] for i in range(n)]
                expected[1].append(2*n)
                expected[-1].append(2*n)
                def query(group):
                    return sorted({i for j in group for i in expected[j]})
                self.assertEqual(query_edges(n, 2*n+1, query), expected)

    def test_bad_indices_and_coordinates_fail(self):
        for bad in [-1, 4, 1.5]:
            with self.assertRaises(ValueError):
                build_tables(self.ids, self.rows, self.xy, {**self.edges, 2: [[0, bad], [1, 2]]})
        self.xy[1][0, 0] = np.nan
        with self.assertRaises(ValueError):
            build_tables(self.ids, self.rows, self.xy, self.edges)

    def test_orphan_and_duplicates_fail(self):
        with self.assertRaises(ValueError):
            build_tables(self.ids, self.rows, self.xy, {**self.edges, 2: [[0], [2]]})
        with self.assertRaises(ValueError):
            build_tables(["z"]*4, self.rows, self.xy, self.edges)
        with self.assertRaises(ValueError):
            query_edges(3, 5, lambda group: [1])

    def test_available_runs(self):
        def read(p):
            return json.loads(p.read_text(encoding="utf-8"))
        runs = list((ROOT / "results").glob("*/*/*/humap-run.json"))
        if not runs:
            self.skipTest("No local HUMAP runs")
        for path in runs:
            out, meta = path.parent, read(path)
            mode, dataset = out.parts[-3:-1]
            with self.subTest(run=str(out)):
                _, ids, _ = read_input(ROOT / "data" / mode / dataset / "input.npz")
                points = read(out / "levels.json")
                branches = read(out / "hierarchy.json")
                self.assertEqual(len(set(p["node_id"] for p in points)), len(points))
                self.assertEqual(set(ids), {p["id"] for p in points if p["level"] == 0})
                self.assertEqual(len(points), sum(meta["level_sizes"]))
                self.assertEqual(len(meta["checks"]), 3)
                members = {p["node_id"]: {p["id"]} for p in points if p["level"] == 0}
                by_level = {p["node_id"]: p["level"] for p in points}
                for b in sorted(branches, key=lambda b: b["level"]):
                    k = b["node_id"]
                    self.assertTrue(all(by_level[c] == b["level"]-1 for c in b["child_ids"]))
                    union = set().union(*(members[c] for c in b["child_ids"]))
                    self.assertEqual(len(union), len(b["member_ids"]))
                    self.assertEqual(union, set(b["member_ids"]))
                    self.assertIn(meta["representative_ids"][k], union)
                    members[k] = union
                for check in meta["checks"]:
                    self.assertEqual(members[check["node_id"]], set(check["member_ids"]))
                print(mode, dataset, len(ids), len(branches), "representatives verified")


if __name__ == "__main__":
    unittest.main(verbosity=2)
