"""Assemble local handoff data and exact neighbor tables; never invent absent methods.

Run from any directory. Real matrices, tables and reports remain git-ignored.
Reuses the team's rank implementation and exports the agreed top-30 union.
"""
import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src' / 'metrics'))
from metrics import ranks, scores  # noqa: E402


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def write(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), encoding='utf8')


def prepare(data_dir, result_dir, output):
    manifest = read(data_dir / 'manifest.json')
    if manifest.get('synthetic'):
        raise ValueError('This command is for real handoff data, not fixtures')
    samples = read(data_dir / 'samples.json')
    with np.load(data_dir / 'input.npz', allow_pickle=False) as source:
        order = np.argsort(source['ids'])
        ids = source['ids'][order].tolist()
        labels = source['labels'][order].tolist()
        features = source['X'][order]
        original_ids = source['ids'].tolist()
    if len(set(ids)) != len(ids) or len(ids) <= 60 or not np.isfinite(features).all():
        raise ValueError('Need unique IDs, finite features, and > 60 samples')
    by_id = {s['id']: s for s in samples}
    if len(by_id) != len(samples) or set(by_id) != set(ids):
        raise ValueError('samples.json and input.npz IDs differ')
    for i, id_ in enumerate(ids):
        sample = by_id[id_]
        if sample['label'] != labels[i] or original_ids[sample['row']] != id_:
            raise ValueError('Sample labels/rows do not match input.npz')
    output.mkdir(parents=True, exist_ok=True)
    summaries = []
    available = []
    for method in ['humap', 'umap', 'tsne']:
        filename = 'levels.json' if method == 'humap' else f'{method}.json'
        path = result_dir / filename
        if not path.exists():
            print(f'{method}: absent in handoff; not generated')
            continue
        points = read(path)
        if method == 'humap':
            points = [p for p in points if p['level'] == 0]
        lookup = {p['id']: [p['x'], p['y']] for p in points}
        if len(points) != len(ids) or set(lookup) != set(ids):
            raise ValueError(f'{method}: IDs differ')
        low = np.array([lookup[id_] for id_ in ids], dtype=float)
        if not np.isfinite(low).all():
            raise ValueError('Non-finite coordinates')
        neighbors, quality = [], []
        for start in range(0, len(ids), 128):
            end = min(start + 128, len(ids))
            hi, rh = ranks(features, start, end, 30)
            lo, rl = ranks(low, start, end, 30)
            for k in [5, 15, 30]:
                counts, trust, continuity = scores(rh, rl, k)
                for row, i in enumerate(range(start, end)):
                    quality.append(dict(id=ids[i], method=method, label=labels[i], k=k,
                        overlap_count=int(counts[row]), error=1-int(counts[row])/k,
                        trust=float(trust[row]), continuity=float(continuity[row])))
            for row, i in enumerate(range(start, end)):
                for j in np.union1d(hi[row], lo[row]):
                    neighbors.append(dict(id=ids[i], method=method, neighbor_id=ids[j],
                        rank_high=int(rh[row, j]), rank_2d=int(rl[row, j])))
        write(output / f'neighbors-{method}.json', neighbors)
        write(output / f'quality-{method}.json', quality)
        shutil.copy2(path, output / filename)
        available.append(method)
        for k in [5, 15, 30]:
            for label in [None] + sorted(set(labels)):
                selected = {id_ for id_ in ids if label is None or by_id[id_]['label'] == label}
                relations = [r for r in neighbors if r['id'] in selected and r['rank_2d'] <= k
                             and by_id[r['id']]['label'] != by_id[r['neighbor_id']]['label']]
                numerator = sum(r['rank_high'] <= k for r in relations)
                summaries.append(dict(method=method, k=k, label=label or 'ALL', n=len(selected),
                    numerator=numerator, denominator=len(relations),
                    ratio=numerator / len(relations) if relations else None))
        print(f'{method}: {len(ids)} samples; {len(neighbors)} directed neighbor rows')
    if not available:
        raise ValueError('No genuine projection files found')
    for name in ['samples.json', 'manifest.json']:
        shutil.copy2(data_dir / name, output / name)
    if (data_dir / 'images').exists():
        shutil.copytree(data_dir / 'images', output / 'images', dirs_exist_ok=True)
    for name in ['hierarchy.json', 'baseline-params.json']:
        if (result_dir / name).exists():
            shutil.copy2(result_dir / name, output / name)
    hashes = {str(p.relative_to(ROOT)) if p.is_relative_to(ROOT) else p.name:
              hashlib.sha256(p.read_bytes()).hexdigest()
              for p in [data_dir / 'input.npz', data_dir / 'samples.json', data_dir / 'manifest.json'] +
              [result_dir / ('levels.json' if m == 'humap' else f'{m}.json') for m in available]}
    write(output / 'evidence-summary.json', summaries)
    write(output / 'evidence-provenance.json', dict(methods=available, hashes=hashes,
        metric='Euclidean; self excluded; ID-stable ties; full bottom-level population',
        source=manifest, numpy=np.__version__))
    print('Local browser data:', output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, default=ROOT / 'data/pilot/fashion')
    parser.add_argument('--results', type=Path, default=ROOT / 'results/pilot/fashion/r1')
    parser.add_argument('--output', type=Path, default=ROOT / 'web/public/real/pilot/fashion/r1')
    args = parser.parse_args()
    prepare(args.data.resolve(), args.results.resolve(), args.output.resolve())
