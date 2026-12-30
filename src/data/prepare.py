"""Prepare one dataset per run. Fetch source data only on explicit invocation."""
import json, argparse, os
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
CFG = json.loads((ROOT/'configs/experiment.json').read_text(encoding='utf-8'))
URL = dict(fashion='https://keras.io/api/datasets/fashion_mnist/',mnist='https://keras.io/api/datasets/mnist/',pbmc='https://scanpy.scverse.org/en/stable/generated/scanpy.datasets.pbmc3k_processed.html')
NAMES = ['T-shirt/top','Trouser','Pullover','Dress','Coat','Sandal','Shirt','Sneaker','Bag','Ankle boot']

def image_data(name, x, y, count, seed):
    y=np.asarray(y).reshape(-1)
    if x.shape!=(len(y),28,28) or set(y.tolist())!=set(range(10)):
        raise ValueError('Expected 10 classes, 28 by 28')
    rng=np.random.default_rng(seed)
    # Shuffle each full class before slicing so pilot IDs are a subset of main.
    take=[]
    for i in range(10):
        pool=np.flatnonzero(y==i)
        if len(pool)<count: raise ValueError('Too few images')
        take.extend(rng.permutation(pool)[:count])
    idx=np.sort(take)
    images=x[idx]
    features=images.reshape(len(idx),784).astype('float32')/255.
    labels=[NAMES[int(y[j])] if name=='fashion' else str(y[j]) for j in idx]
    return features, [f'train-{j:05d}' for j in idx], labels, images

def pbmc_data(adata,npc):
    if adata.obsm['X_pca'].shape[1]<npc: raise ValueError('Too few PCs')
    if adata.obs['louvain'].isna().any(): raise ValueError('Missing reference annotation')
    return (np.asarray(adata.obsm['X_pca'][:,:npc],dtype='float32'),
            list(map(str,adata.obs_names)), list(map(str,adata.obs['louvain'])), None)

def save(out,name,features,source_ids,labels,images,metadata):
    ids=[name+'-'+s for s in source_ids]
    if not (len(ids)==len(set(ids))==len(features)==len(labels)) or not np.isfinite(features).all():
        raise ValueError('Invalid IDs, row counts or features')
    out.mkdir(parents=True,exist_ok=True)
    a=dict(X=features,ids=np.array(ids),labels=np.array(labels))
    if images is not None: a['images']=images
    np.savez_compressed(out/'input.npz',**a)
    rows=[dict(id=i,source_id=s,label=y,row=j) for j,(i,s,y) in enumerate(zip(ids,source_ids,labels))]
    meta=dict(dataset=name,url=URL[name],n=len(ids),dims=features.shape[1],**metadata)
    for file,obj in [('samples',rows),('manifest',meta)]:
        (out/(file+'.json')).write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf-8')
    print(out,meta)

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('dataset',choices=CFG['dataset_names'])
    arg.add_argument('--mode',choices=['pilot','main'],default='pilot')
    args=arg.parse_args()
    name=args.dataset
    mode='main' if name=='pbmc' else args.mode
    if name=='pbmc':
        import scanpy as sc
        from importlib.metadata import version
        a=sc.datasets.pbmc3k_processed()
        parts=pbmc_data(a,CFG['pbmc_pcs'])
        meta=dict(source='scanpy.datasets.pbmc3k_processed',version=version('scanpy'),
                  basis='X_pca',annotation='louvain reference',source_shape=list(map(int,a.shape)))
    else:
        os.environ.setdefault('KERAS_BACKEND','numpy')
        import keras
        ds=keras.datasets.mnist if name=='mnist' else keras.datasets.fashion_mnist
        (x,y),_=ds.load_data()
        count=CFG['per_class'][mode]
        parts=image_data(name,x,y,count,CFG['sampling_seed'])
        meta=dict(split='train',sample_seed=CFG['sampling_seed'],per_class=count,
                  version=keras.__version__,basis='pixels / 255',source_shape=list(map(int,x.shape)))
    save(ROOT/'data'/mode/name,name,*parts,meta)
if __name__=='__main__': main()
