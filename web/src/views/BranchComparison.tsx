import { useStore } from '../store/StoreProvider'
import { LABEL_CN } from '../store/data'
import { compareBranch, classColor } from './hierarchy'

const name = (label:string) => LABEL_CN[label] ?? label

export function BranchComparison() {
  const {data,state,actions}=useStore()
  if (!data || state.level===0 || !state.path.length) return null
  const {index,representatives}=data
  const id=state.path[state.path.length-1]
  const report=compareBranch(index,id,representatives)
  if (!report) return null
  const {whole,children,shared,missing}=report
  return <details className="branch-report" key={id}>
    <summary>比较 {id} 和 {children.length} 个子分支的类别组成</summary>
    <p>按各分支全部成员去重统计，框选和类别筛选不改变分母。{shared>0 &&
      <strong>有 {shared} 个样本属于多个子分支，人数不能直接相加。</strong>}</p>
    {missing && missing.length>0 && <p>未成为子分支代表的类别　{missing.map(p=>name(p.label)+'（'+p.n+' 个样本）').join('、')}</p>}
    <div><table>
      <thead><tr><th>分支</th><th>覆盖</th><th>代表样本</th><th>成员类别与占比</th></tr></thead>
      <tbody>{[whole,...children].map(({branch,total,label,representative,parts})=>
        <tr key={branch.node_id}>
          <th scope="row">{branch===whole.branch ? id :
            <button className="mini" onClick={()=>actions.drill(branch)}>{branch.node_id} ›</button>}</th>
          <td>{total}</td>
          <td>{label ? <>{name(label)}<small>{representative}</small></> : '未提供'}</td>
          <td>{parts.map(p=><span key={p.label}><i style={{background:classColor(index,p.label)}}/>
            {name(p.label)} {p.n}（{(p.fraction*100).toFixed(1)}%）</span>)}</td>
        </tr>)}</tbody>
    </table></div>
  </details>
}
