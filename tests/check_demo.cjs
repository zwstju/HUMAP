const html=require('fs').readFileSync('五人分工演示.html','utf8')
const src=html.split('<script>')[1].split('</script>')[0]
let box={},document={getElementById:id=>box[id]??={},querySelectorAll:()=>[]}
function click(area,str){
 let a=[...box[area].innerHTML.matchAll(/onclick="([^"]+)">([^<]*)/g)].find(t=>t[2].trim().startsWith(str))
 if(!a)throw Error(str)
 return a[1]
}
eval(src+`
function verify(s,r){if(!box[s].innerHTML.includes(r))throw Error(r)}
verify("near","60%");verify("near","M025");verify("near","M029");verify("near","高维第 24 名，二维第 4 名")
eval(click('tree','A0'));verify('legend','64 / 96');eval(click('tree','↳ B0'));verify('legend','16 / 96')
eval(click('tree','查看 M007'));verify('near','60%');eval(click('graphs','t-SNE'));verify('near','80%');eval(click('toolbar','15'));verify('near','/15')
eval(click('tree','返回上层'));verify('legend','64 / 96');eval(click('toolbar','重置'));eval(click('quality','衬衫'));verify('legend','32 / 96')
eval(click('toolbar','按误差'));verify('legend','100%');brush=['M007','M009'];show();verify('legend','2 / 96');brush=[];show();verify('near','选区为空')
console.log('JS logic PASS')
`)
