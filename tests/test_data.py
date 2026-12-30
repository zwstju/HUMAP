"""No network or Keras required. All test inputs are synthetic."""
import sys,tempfile,json
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'/'data'))
from prepare import image_data,save,pbmc_data
x=np.arange(100*784,dtype=np.uint8).reshape(100,28,28)
y=np.arange(100)%10
for name in ['fashion','mnist']:
    p=image_data(name,x,y,3,42)
    larger=image_data(name,x,y,7,42)
    assert set(p[1])<=set(larger[1])
    assert p[0].shape==(30,784) and p[0].min()>=0 and p[0].max()<=1
    assert all(p[2].count(i)==3 for i in set(p[2]))
    with tempfile.TemporaryDirectory() as t:
        out=Path(t)
        save(out,name,*p,dict(test=True))
        a=np.load(out/'input.npz')
        r=json.loads((out/'samples.json').read_text())
        assert all(a['ids'][i]==v['id'] and np.array_equal(a['images'][i],x[int(v['source_id'][6:])]) for i,v in enumerate(r))
class Labels(list):
    def isna(self):return np.zeros(len(self),dtype=bool)
class Sample:
    obs_names=['a','b']
    obsm={'X_pca':np.ones((2,40))}
    obs={'louvain':Labels(['x','y'])}
assert pbmc_data(Sample(),30)[0].shape==(2,30)
print('PASS: local synthetic tests')
