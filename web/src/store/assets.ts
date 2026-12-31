// The regular Vite app reads HTTP resources. The optional single-file build
// stores the same JSON as gzip blocks; only the requested resources are decoded.
declare global {
  interface Window { humapAssets?: Record<string,string> }
}
export async function resource(url:string, options:RequestInit={}):Promise<Response> {
  if(!window.humapAssets) return fetch(url,options)
  const block=window.humapAssets[url]
  if(!block) return new Response(null,{status:404})
  options.signal?.throwIfAborted()
  const bytes=Uint8Array.from(atob(block), c=>c.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream,{headers:{'Content-Type':'application/json'}})
}
const images = new Map<string,Record<string,string>>()
export function registerImages(base:string,table:Record<string,string>){images.set(base,table)}
export function imageUrl(base:string,id:string){
  const image=images.get(base)?.[id]
  return image?'data:image/png;base64,'+image:base+'/images/'+id+'.png'
}
