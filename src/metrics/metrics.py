"""Read the team's agreed JSONs. Exact ranks in bounded batches. No model training."""
import argparse,csv,json
from pathlib import Path
import numpy as np
from scipy.spatial.distance import cdist
ROOT=Path(__file__).resolve().parents[2]
def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))
def ranks(X,start,end,limit):
    d=cdist(X[start:end],X,metric='euclidean')
    d[np.arange(end-start),np.arange(start,end)]=np.inf
    order=d.argsort(axis=1,kind='stable')
    r=np.empty(order.shape,dtype=np.int32)
    r[np.arange(end-start)[:,None],order]=np.arange(1,len(X)+1)
    return order[:,:limit],r

def scores(rh,rl,k):
    # Penalize intrusions by high-dimensional rank; omissions by projected rank.
    n=rh.shape[1]
    a=((rl<=k)*np.maximum(0,rh-k)).sum(axis=1)
    b=((rh<=k)*np.maximum(0,rl-k)).sum(axis=1)
    norm=2/(k*(2*n-3*k-1))
    return np.sum((rl<=k)&(rh<=k),axis=1),1-a*norm,1-b*norm

def compute(inp,proj,out):
    cfg=read(ROOT/'configs/experiment.json')
    ks=cfg['evaluation_k']
    with np.load(inp,allow_pickle=False) as a:
        order=np.argsort(a['ids'])
        ids=a['ids'][order].tolist()
        X=a['X'][order]
        labels=a['labels'][order].tolist()
    n=len(ids)
    if len(set(ids))!=n or max(ks)*2>=n or not np.isfinite(X).all():
        raise ValueError('Check input IDs, finite features and k < n/2')
    out.mkdir(parents=True,exist_ok=True)
    summary=[]
    for method in cfg['method_names']:
        data=([x for x in read(proj/'levels.json') if x['level']==0]
              if method=='humap' else read(proj/(method+'.json')))
        coords={x['id']:[x['x'],x['y']] for x in data}
        if len(data)!=n or set(coords)!=set(ids):
            raise ValueError(method+' IDs do not match input.npz')
        low=np.array([coords[i] for i in ids],dtype=float)
        if not np.isfinite(low).all():raise ValueError('non-finite embedding')
        q=[];nb=[]
        for start in range(0,n,128):
            end=min(n,start+128)
            hi,rh=ranks(X,start,end,max(ks));lo,rl=ranks(low,start,end,max(ks))
            for k in ks:
                count,t,c=scores(rh,rl,k)
                for row,i in enumerate(range(start,end)):
                    q.append(dict(id=ids[i],method=method,label=labels[i],k=k,
                        overlap_count=int(count[row]),error=1-int(count[row])/k,
                        trust=float(t[row]),continuity=float(c[row])))
            for row,i in enumerate(range(start,end)):
                for j in np.union1d(hi[row],lo[row]):
                    nb.append(dict(id=ids[i],method=method,neighbor_id=ids[j],
                                   rank_high=int(rh[row,j]),rank_2d=int(rl[row,j])))
        # Split by method to keep loads small.
        for filename,obj in [('quality',q),('neighbors',nb)]:
            (out/f'{filename}-{method}.json').write_text(json.dumps(obj,separators=(',',':')),encoding='utf8')
        for k in ks:
            for label in ['ALL']+sorted(set(labels)):
                group=[p for p in q if p['k']==k and (p['label']==label or label=='ALL')]
                summary.append([method,k,label,len(group)]+[np.mean([p[f] for p in group]) for f in ['error','trust','continuity']])
        print(method,n,'samples processed')
    with (out/'summary.csv').open('w',encoding='utf8',newline='') as f:
        w=csv.writer(f);w.writerow(['method','k','label','n','mean_error','trustworthiness','continuity'])
        w.writerows(summary)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('input_npz',type=Path);p.add_argument('projection_dir',type=Path);p.add_argument('output_dir',type=Path)
    args=p.parse_args()
    compute(args.input_npz,args.projection_dir,args.output_dir)
