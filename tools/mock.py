"""Generate deterministic layout fixtures. No HUMAP/UMAP/t-SNE fits are performed."""
import sys,json
from pathlib import Path
import numpy as np
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'src/metrics'))
from metrics import compute
base=root/'web/public/fixture'
base.mkdir(exist_ok=True,parents=True)
def put(name,d):
    (base/(name+'.json')).write_text(json.dumps(d,indent=1,ensure_ascii=False),encoding='utf8')
def main():
    g=np.random.default_rng(42)
    labels=np.repeat(['Shirt','T-shirt/top','Sneaker'],32)
    ids=[f'M{i:03d}' for i in range(96)]
    X=g.normal(size=(96,8));X[:32,0]-=1;X[32:64,0]+=1;X[64:,1]+=5
    put('manifest',{'synthetic':True,'notice':'联调模拟数据，禁止用作实验结果','dims':8,'n':96})
    put('samples',[dict(id=i,source_id=i,label=y,row=j) for j,(i,y) in enumerate(zip(ids,labels))])
    np.savez(root/'mock-input.npz',X=X,ids=ids,labels=labels)
    for method in ['umap','tsne','humap']:
        xy=X[:,:2]+g.normal(0,.4,(96,2))
        rows=[dict(id=i,x=float(x),y=float(y)) for i,(x,y) in zip(ids,xy)]
        if method!='humap':put(method,rows)
    lev=[dict(r,level=0,node_id=r['id']) for r in rows]
    tree=[]
    def node(name,l,children,members):
        x,y=xy[[ids.index(i) for i in members]].mean(axis=0)
        tree.append(dict(node_id=name,level=l,child_ids=children,member_ids=members))
        lev.append(dict(node_id=name,level=l,x=float(x),y=float(y)))
    for j in range(6):
        m=ids[j*16:(j+1)*16]
        node('B'+str(j),1,m,m)
    node('A0',2,['B0','B1','B2','B3'],ids[:64]);node('A1',2,['B4','B5'],ids[64:])
    put('levels',lev);put('hierarchy',tree)
    compute(root/'mock-input.npz',base,base)
if __name__=='__main__':main()
