// Optional presentation overrides are published separately from the server.
// Treat the whole document as one release. Never modify files on disk.
import {readFileSync,realpathSync,writeFileSync,renameSync} from 'node:fs'
import {join,sep} from 'node:path'
const source='https://raw.githubusercontent.com/eieiouka/manosaba-pokemon/live-ui/hub/display.json'
export function compileDisplay(document,dirs){
 if(document.version!==1||!document.games||Array.isArray(document.games)||typeof document.games!=='object')throw Error('format')
 const next=new Map()
 for(const [game,edits] of Object.entries(document.games)){
  if(!Object.hasOwn(dirs,game)||!Array.isArray(edits))throw Error('game')
  const dir=realpathSync(dirs[game])
  const html=realpathSync(join(dir,'index.html'))
  if(!html.startsWith(dir+sep))throw Error('path')
  const index=readFileSync(html,'utf8')
  for(const {file,from,to} of edits){
   if(typeof from!=='string'||!from||typeof to!=='string')throw Error('edit')
   let target=html
   if(file==='script'||file==='style'){
    const asset=index.match(file==='script'?/src="[^"]*?(assets\/index-[\w-]+\.js)"/:/href="[^"]*?(assets\/index-[\w-]+\.css)"/)
    if(!asset)throw Error('entry')
    target=realpathSync(join(dir,asset[1]))
    if(!target.startsWith(dir+sep))throw Error('asset')
   }else if(file!=='html')throw Error('file')
   const base=next.get(target)??readFileSync(target,'utf8')
   if(base.indexOf(from)<0||base.indexOf(from)!==base.lastIndexOf(from))throw Error('match')
   next.set(target,base.replace(from,()=>to))
  }
 }
 return new Map([...next].map(([path,body])=>[path,Buffer.from(body)]))
}
export function liveDisplay(dirs,dir,request=fetch){
 const file=join(dir,'display.json')
 let overlay=new Map(),previous='',busy=false,check=0
 function apply(raw){
  if(raw===previous)return
  if(raw.length>256000)throw Error('size')
  const next=compileDisplay(JSON.parse(raw),dirs)
  overlay=next;previous=raw
 }
 try{apply(readFileSync(file,'utf8'))}catch{}
 async function refresh(){
  if(busy)return
  check=Date.now()+60000
  busy=true
  try{
   const res=await request(source,{signal:AbortSignal.timeout(6000),redirect:'error'})
   if(!res.ok)throw Error('HTTP '+res.status)
   const raw=await res.text()
   if(raw===previous)return
   apply(raw)
   writeFileSync(file+'.tmp',raw,{mode:0o600})
   renameSync(file+'.tmp',file)
   console.info('Display release loaded',overlay.size)
  }catch(e){console.warn('Display update skipped',e.message)}
  finally{busy=false}
 }
 function get(path){
  if(Date.now()>=check){check=Date.now()+60000;void refresh()}
  return overlay.get(path)
 }
 return {get,refresh}
}
