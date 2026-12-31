const assert = require('node:assert/strict')
const path = require('node:path')
const {buildSync} = require('esbuild')
const {outputFiles} = buildSync({
  entryPoints: [path.join(__dirname,'../src/views/hierarchy.ts')],
  bundle:true, format:'cjs', platform:'node', write:false,
})
const lib = {exports:{}}
new Function('module',outputFiles[0].text)(lib)
const {indexHierarchy,selection,back,drill,expandBrush,composition} = lib.exports
const fixture = name => require('../public/fixture/'+name+'.json')
const samples = fixture('samples')
const index = indexHierarchy({samples,levels:fixture('levels'),hierarchy:fixture('hierarchy')})
const initial = {history:[],state:{mode:'fixture',dataset:'fixture',run:'fixture',level:2,path:[],
  selectedIds:null, focusId:null, hoverId:null, activeClass:null, k:15, method:'humap',
  colorMode:'label',viewports:{humap:{x:0,y:2,scale:2},umap:{x:4,y:2,scale:3}}}}
const show = n=>selection(index,n.state)
const enter = (n,id)=>drill(n,index,index.branches.get(id))
const a = enter(initial,'A0')
const b = enter(a,'B0')
assert.deepEqual([initial,a,b,back(b),back(back(b))].map(n=>show(n).active.size), [96,64,16,64,96])
assert.deepEqual(show(a).projection.filter(p=>p.highlighted).map(p=>p.point.node_id), ['B0','B1','B2','B3'])
assert.deepEqual(show(b).projection.filter(p=>p.highlighted).map(p=>p.point.id),index.branches.get('B0').member_ids)
assert.equal(a.state.viewports.humap,undefined)
assert.deepEqual(a.state.viewports.umap,initial.state.viewports.umap)
assert.deepEqual(back(b),a)
assert.deepEqual(back(a),initial)
assert.equal(enter(a,'B4'),a)
assert.equal(expandBrush(index,['B0','B1','B1']).length,32)
assert.equal(composition(['M001','M001'],index)[0].n,1)
const filtered = {state:{...a.state,activeClass:'Shirt',selectedIds:['M001','M036','M078'],
  focusId:'M001',viewports:{humap:{scale:4,x:2,y:3}}},history:a.history}
assert.deepEqual([...show(filtered).active],['M001'])
assert.deepEqual([...show(filtered).brushed],['M001','M036'])
assert.deepEqual(back(enter(filtered,'B0')),filtered)
assert.equal(show(enter(filtered,'B1')).active.size,0)
assert.equal(show({state:{...a.state,selectedIds:[]}}).active.size,0)
assert.equal(show({state:{...a.state,selectedIds:null}}).active.size,64)
const dag=indexHierarchy({samples:samples.slice(0,2),levels:[
  {node_id:'X',level:1},{node_id:'Y',level:1},{node_id:'u',id:'M000',level:0},{node_id:'v',id:'M001',level:0}],
  hierarchy:[{node_id:'X',level:1,child_ids:['u','v'],member_ids:['M000','M001']},
    {node_id:'Y',level:1,child_ids:['u'],member_ids:['M000']}]})
assert.deepEqual(dag.parents.get('u'),['X','Y'])
assert.deepEqual(expandBrush(dag,['X','Y']),['M000','M001'])
console.log('PASS 96 → 64 → 16 → 64 → 96, layers, filtering, focus, viewports, DAG')


const {compareBranch}=lib.exports
assert.equal(compareBranch(index,'A0',{}).missing,null)
assert.equal(compareBranch(index,'B0',{}),null)
const mixed=indexHierarchy({samples:[{id:'a',label:'Coat'},{id:'b',label:'Pullover'}],
  levels:[{node_id:'P',level:2},{node_id:'X',level:1},{node_id:'Y',level:1},
    {node_id:'a',id:'a',level:0},{node_id:'b',id:'b',level:0}],
  hierarchy:[{node_id:'P',level:2,child_ids:['X','Y'],member_ids:['a','b']},
    {node_id:'X',level:1,child_ids:['a','b'],member_ids:['a','b']},
    {node_id:'Y',level:1,child_ids:['a'],member_ids:['a']}]})
const report=compareBranch(mixed,'P',{X:'a',Y:'a',P:'a'})
assert.equal(report.shared,1)
assert.equal(report.whole.total,2)
assert.equal(report.missing[0].label,'Pullover')
assert.equal(report.children[0].parts[1].fraction,0.5)
assert.equal(report.children[1].parts[0].fraction,1)
console.log('PASS branch comparison, missing representatives, shared samples')
