// Shared component contract. This file defines types only, not the application.
export type Method = 'humap'|'umap'|'tsne'
export type Sample = {id:string; label:string; row:number; source_id:string}
export type NodeXY = {node_id:string; level:number; x:number; y:number; id?:string}
export type Point = {id:string;x:number;y:number}
export type Branch = {node_id:string;level:number;child_ids:string[];member_ids:string[]}
export type Quality = {id:string;method:Method;label:string;k:number;error:number;
  overlap_count:number;trust:number;continuity:number}
export type Neighbor = {id:string;method:Method;neighbor_id:string;rank_high:number;rank_2d:number}
export type State = {
  mode:'pilot'|'main'|'fixture'; viewports:Partial<Record<Method,{x:number;y:number;scale:number}>>
  dataset:string; run:string; method:Method; k:5|15|30; level:number
  path:string[]; selectedIds:string[]|null; focusId:string|null
  activeClass:string|null; hoverId:string|null; colorMode:'label'|'error'
}
// null means all samples, [] means an empty selection. Keep class filter separate.
export type Actions = {
  brush:(ids:string[]|null)=>void; focus:(id:string|null)=>void
  hover:(id:string|null)=>void; filterClass:(label:string|null)=>void
  drill:(node:Branch)=>void; back:()=>void; reset:()=>void
  changeK:(k:State['k'])=>void; changeMethod:(method:Method)=>void
}
