import {strict as assert} from 'node:assert'
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {liveDisplay} from './display.mjs'
import {join} from 'node:path'
const root=mkdtempSync(join(tmpdir(),'display-'))
try{
 const file=join(root,'index.html'),asset=join(root,'assets/index-sample.js')
 mkdirSync(join(root,'assets'))
 writeFileSync(file,'<p>前</p><script src="/pokemon/assets/index-sample.js"></script>')
 writeFileSync(asset,'const text="旧表示"')
 let raw={version:1,games:{pokemon:[{file:'html',from:'前',to:'後'},{file:'script',from:'旧表示',to:'新表示'}]}}
 const ui=liveDisplay({pokemon:root},root,async()=>new Response(JSON.stringify(raw)))
 await ui.refresh()
 assert.match(ui.get(file).toString(),/後/)
 assert.match(ui.get(asset).toString(),/新表示/)
 raw.games.pokemon[1].from='該当なし'
 await ui.refresh()
 await ui.refresh()
 assert.match(ui.get(asset).toString(),/新表示/)
 raw.games={}
 await ui.refresh()
 assert.equal(ui.get(file),undefined)
}finally{rmSync(root,{recursive:true,force:true})}
