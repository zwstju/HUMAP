"""Export the 28x28 grayscale images stored in input.npz as PNG files named by full sample ID.

Row i of `images` pairs with row i of `ids`; the output name is images/<id>.png.
Used for Fashion-MNIST and MNIST; PBMC has no images entry.
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image


def export(npz_path, out_dir):
    with np.load(npz_path, allow_pickle=False) as a:
        if 'images' not in a or 'ids' not in a:
            raise ValueError(f'{npz_path} 缺少 images 或 ids')
        images = np.asarray(a['images'])
        ids = [str(v) for v in a['ids'].tolist()]
    if images.ndim != 3 or images.shape[1:] != (28, 28):
        raise ValueError(f'images 应为 (n,28,28)，实际 {images.shape}')
    if len(images) != len(ids):
        raise ValueError('images 与 ids 行数不一致')
    if len(set(ids)) != len(ids):
        raise ValueError('ids 存在重复')
    if images.dtype != np.uint8:
        raise ValueError(f'images 应为 uint8，实际 {images.dtype}')
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for img, sid in zip(images, ids):
        Image.fromarray(img).save(out_dir / f'{sid}.png')
    return ids, images


def verify(out_dir, images, ids, count, seed):
    rng = np.random.default_rng(seed)
    picked = rng.choice(len(ids), size=min(count, len(ids)), replace=False)
    checked = []
    for i in sorted(picked.tolist()):
        saved = np.asarray(Image.open(Path(out_dir) / f'{ids[i]}.png'))
        if saved.shape != (28, 28) or not np.array_equal(saved, images[i]):
            raise AssertionError(f'回读不一致: {ids[i]}')
        checked.append(ids[i])
    return checked


def main():
    p = argparse.ArgumentParser()
    p.add_argument('npz', type=Path, help='data/<mode>/<dataset>/input.npz')
    p.add_argument('out_dir', type=Path, help='输出目录，例如 data/pilot/fashion/images')
    p.add_argument('--verify', type=int, default=3, help='随机抽回读核对的张数')
    p.add_argument('--seed', type=int, default=42)
    args = p.parse_args()
    ids, images = export(args.npz, args.out_dir)
    checked = verify(args.out_dir, images, ids, args.verify, args.seed)
    print(f'已导出 {len(ids)} 张 PNG 到 {args.out_dir}')
    print('回读核对一致:', ', '.join(checked))


if __name__ == '__main__':
    main()
