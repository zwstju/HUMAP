"""Convert HUMAP level-local indices to the team's bottom-sample ID contract."""
from collections import Counter
import numpy as np


def indices(raw, limit, where):
    a = np.asarray(raw)
    if (a.ndim != 1 or a.dtype.kind not in "iu" or not len(a)
            or a.min() < 0 or a.max() >= limit):
        raise ValueError(f"{where}: invalid or missing indices, expected 0..{limit-1}")
    return list(dict.fromkeys(a.tolist()))


def query_edges(n_parents, n_children, query):
    """Recover adjacency via membership in complementary groups of parents.

    HUMAP 0.2.8 re-embeds every query and can crash on tiny/edgeless subgraphs.
    In each bit partition a child appears on the sides containing its parent(s).
    A hit on both sides proves overlap. Resolve those children individually,
    with known non-parents as padding, instead of assigning a guessed parent.
    """
    parents = np.arange(n_parents, dtype=np.int32)
    bits = (n_parents - 1).bit_length()
    # XOR the highest bit with parity to balance the last group. Invertible
    # because the lowest bit stays intact.
    codes = parents ^ ((parents & 1) << (bits - 1)) if bits > 1 else parents
    owner = {int(code): j for j, code in enumerate(codes)}
    value, known = [0] * n_children, [0] * n_children
    for bit in range(bits):
        groups = [parents[((codes >> bit) & 1) == side] for side in (0, 1)]
        hits = [set(indices(query(g), n_children, "HUMAP subset")) for g in groups]
        if len(hits[0] | hits[1]) != n_children:
            raise ValueError("Missing child in complementary queries")
        for side in (0, 1):
            for child in hits[side] - hits[1 - side]:
                known[child] |= 1 << bit
                value[child] |= side << bit
    result = [[] for _ in parents]
    for child, mask in enumerate(known):
        if mask == (1 << bits) - 1:
            result[owner[value[child]]].append(child)
            continue
        possible = (codes & mask) == value[child]
        for j in parents[possible]:
            if child in query(np.append(parents[~possible], j)):
                result[j].append(child)
    return result


def build_tables(ids, originals, coordinates, edges):
    """edges[L][i] contains local row indices of L-1, never original row numbers."""
    top = len(originals) - 1
    if not 1 <= top <= 26 or len(ids) != len(set(ids)):
        raise ValueError("Expected unique sample IDs and 1..26 upper levels")
    sample_ids = set(ids)
    levels, branches, nodes, members = [], [], [], {}
    for level, raw in enumerate(originals):
        rows = indices(raw, len(ids), f"L{level} original_indices")
        if len(rows) != len(raw) or (level == 0 and len(rows) != len(ids)):
            raise ValueError(f"L{level}: repeated or missing original rows")
        xy = np.asarray(coordinates[level])
        if xy.shape != (len(rows), 2) or not np.isfinite(xy).all():
            raise ValueError(f"L{level}: need one finite (x,y) per node")
        if level and len(edges[level]) != len(rows):
            raise ValueError(f"L{level}: missing parent mappings")
        current = []
        for j, (row, (x, y)) in enumerate(zip(rows, xy)):
            key = ids[row] if not level else f"{chr(65 + top - level)}{j}"
            if key in members or (level and key in sample_ids):
                raise ValueError(f"Conflicting node ID {key}")
            point = dict(level=level, node_id=key, x=float(x), y=float(y))
            if level == 0:
                point["id"] = key
                members[key] = [key]
            else:
                local = indices(edges[level][j], len(nodes[-1]), key)
                children = [nodes[-1][k] for k in local]
                # Keep all incoming edges. Only the union of raw sample IDs is unique.
                members[key] = list(dict.fromkeys(i for c in children for i in members[c]))
                if ids[row] not in members[key]:
                    raise ValueError(f"{key}: landmark absent from its descendants")
                branches.append(dict(level=level, node_id=key, child_ids=children,
                                     member_ids=members[key]))
            levels.append(point)
            current.append(key)
        if level:
            refs = Counter(c for b in branches if b["level"] == level for c in b["child_ids"])
            if set(refs) != set(nodes[-1]):
                raise ValueError(f"L{level}: children without parents")
        nodes.append(current)
    return levels, branches


def audit(ids, originals, edges, branches):
    """Trace three nontrivial representatives back through each layer independently."""
    idx = {b["node_id"]: b for b in branches}
    top = len(originals) - 1
    checks = []
    for level in range(top, 0, -1):
        order = sorted(range(len(originals[level])), key=lambda j: -len(edges[level][j]))
        for j in order[:2 if level > 1 else 3]:
            node = f"{chr(65 + top - level)}{j}"
            rows = [j]
            for depth in range(level, 0, -1):
                rows = sorted({int(i) for k in rows for i in edges[depth][k]})
            bottom = [ids[originals[0][i]] for i in rows]
            if sorted(idx[node]["member_ids"]) != sorted(bottom):
                raise ValueError(f"{node}: sample membership mismatch")
            local = list(map(int, edges[level][j]))
            checks.append(dict(node_id=node, level=level, original_id=ids[originals[level][j]],
                               child_indices=local, child_ids=idx[node]["child_ids"],
                               child_original_ids=[ids[originals[level-1][i]] for i in local],
                               member_ids=bottom))
            if len(checks) == 3:
                return checks
    return checks
