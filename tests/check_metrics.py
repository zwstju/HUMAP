from pathlib import Path
import numpy as np, json,csv
from sklearn.manifold import trustworthiness
root=Path(__file__).resolve().parents[1]
base=root/'web/public/fixture'
def get(s):return json.loads((base/(s+'.json')).read_text())
a=np.load(root/'mock-input.npz');X=a['X']
with open(base/'summary.csv') as f: summary=list(csv.DictReader(f))
assert len(get('hierarchy')[-2]['member_ids'])==64
for name in ['humap','umap','tsne']:
    rows=[x for x in get('levels') if x['level']==0] if name=='humap' else get(name)
    y=np.array([[p['x'],p['y']] for p in rows])
    assert [p['id'] for p in rows]==list(a['ids'])
    ns=get('neighbors-'+name)
    assert not any(p['id']==p['neighbor_id'] for p in ns)
    for k in [5,15,30]:
        t=next(p for p in summary if p['label']=='ALL' and p['method']==name and int(p['k'])==k)
        assert abs(float(t['trustworthiness'])-trustworthiness(X,y,n_neighbors=k))<1e-10
        assert abs(float(t['continuity'])-trustworthiness(y,X,n_neighbors=k))<1e-10
        for p in get('quality-'+name):
            if p['k']!=k:continue
            close=[u for u in ns if u['id']==p['id'] and max(u['rank_high'],u['rank_2d'])<=k]
            assert p['overlap_count']==len(close)
            if p['id']=='M007' and k==5:print(name,p)
print('PASS')
