"""Fit UMAP and t-SNE baselines on the same feature matrix and write ID-keyed 2-D coordinates.

Usage (from the repository root):
    python src/baseline/baseline.py data/pilot/fashion --out results/pilot/fashion/r1

Each output file (umap.json, tsne.json) is a JSON array of {"id", "x", "y"} in input.npz row order.
Labels are never used for fitting; only X is used. Parameters, seed and versions are written to
baseline-params.json in the same output directory.
"""
import argparse
import json
import platform
from datetime import datetime, timezone
from importlib.metadata import PackageNotFoundError, version
from pathlib import Path

import numpy as np

SEED = 42
UMAP_PARAMS = dict(n_components=2, n_neighbors=15, min_dist=0.1, metric='euclidean',
                   n_jobs=1, compatibility_layout=True)
TSNE_PARAMS = dict(n_components=2, perplexity=30.0, metric='euclidean', init='pca',
                   learning_rate='auto', max_iter=1000)


def read_input(npz_path):
    with np.load(npz_path, allow_pickle=False) as a:
        X = np.asarray(a['X'], dtype=np.float32)
        ids = [str(v) for v in a['ids'].tolist()]
    if X.ndim != 2 or len(ids) != len(X) or len(set(ids)) != len(ids):
        raise ValueError('X 应为二维矩阵且与唯一 ids 一一对应')
    if not np.isfinite(X).all():
        raise ValueError('X 含非有限值')
    return X, ids


def fit_umap(X, seed):
    import umap
    reducer = umap.UMAP(random_state=seed, transform_seed=seed, **UMAP_PARAMS)
    return np.asarray(reducer.fit_transform(X), dtype=float)


def fit_tsne(X, seed):
    from sklearn.manifold import TSNE
    kwargs = dict(TSNE_PARAMS, random_state=seed)
    try:
        tsne = TSNE(**kwargs)
    except TypeError:  # scikit-learn < 1.5 没有 max_iter
        kwargs.pop('max_iter')
        tsne = TSNE(**kwargs, n_iter=1000)
    return np.asarray(tsne.fit_transform(X), dtype=float)


def write_points(path, ids, xy):
    if xy.shape != (len(ids), 2) or not np.isfinite(xy).all():
        raise ValueError(f'{path.name} 坐标形状或数值异常')
    rows = [dict(id=i, x=float(x), y=float(y)) for i, (x, y) in zip(ids, xy)]
    path.write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding='utf8')


def pkg_version(name):
    try:
        return version(name)
    except PackageNotFoundError:
        return None


def default_out(input_dir, run):
    parts = Path(input_dir).resolve().parts
    if len(parts) >= 3 and parts[-3] == 'data':
        return Path('results') / parts[-2] / parts[-1] / run
    raise ValueError('无法从输入目录推断 results/<mode>/<dataset>，请显式给 --out')


def main():
    p = argparse.ArgumentParser()
    p.add_argument('input_dir', type=Path, help='如 data/pilot/fashion，内含 input.npz')
    p.add_argument('--out', type=Path, default=None, help='默认 results/<mode>/<dataset>/r1')
    p.add_argument('--run', default='r1', help='未给 --out 时使用的运行编号')
    p.add_argument('--seed', type=int, default=SEED)
    p.add_argument('--methods', default='umap,tsne', help='逗号分隔，可选 umap,tsne')
    args = p.parse_args()

    input_dir = args.input_dir
    npz_path = input_dir / 'input.npz'
    X, ids = read_input(npz_path)
    out = args.out or default_out(input_dir, args.run)
    out.mkdir(parents=True, exist_ok=True)

    methods = [m.strip() for m in args.methods.split(',') if m.strip()]
    fitters = {'umap': fit_umap, 'tsne': fit_tsne}
    unknown = [m for m in methods if m not in fitters]
    if unknown:
        raise SystemExit(f'未知方法: {unknown}')

    record = dict(
        input=str(npz_path).replace('\\', '/'), n=len(ids), dims=int(X.shape[1]),
        seed=args.seed,
        umap=dict(UMAP_PARAMS, random_state=args.seed, transform_seed=args.seed,
                  library='umap-learn'),
        tsne=dict(TSNE_PARAMS, random_state=args.seed, library='scikit-learn'),
        selected=methods,
        versions=dict(python=platform.python_version(), numpy=pkg_version('numpy'),
                      **{'umap-learn': pkg_version('umap-learn'),
                         'scikit-learn': pkg_version('scikit-learn')}),
        created_utc=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
    )

    for m in methods:
        xy = fitters[m](X, args.seed)
        write_points(out / f'{m}.json', ids, xy)
        print(f'{m}: {len(ids)} 个点 -> {out / (m + ".json")}')

    (out / 'baseline-params.json').write_text(
        json.dumps(record, ensure_ascii=False, indent=2), encoding='utf8')
    print(f'参数与版本 -> {out / "baseline-params.json"}')


if __name__ == '__main__':
    main()
