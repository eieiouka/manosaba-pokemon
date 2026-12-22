// The static site publishes only the One Night client. The game server keeps the tables and profiles.
import {mkdirSync,copyFileSync,cpSync,writeFileSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
mkdirSync('share/onenight',{recursive:true})
// Keep solo play independent of a second script request, including on /onenight without a slash.
const html=readFileSync('index.html','utf8')
const strategy=readFileSync('strategy.js','utf8')
const tag='<script src="/onenight/strategy.js?v=3"></script>'
if(!html.includes(tag)||strategy.toLowerCase().includes('</script'))throw Error('Invalid One Night script')
writeFileSync('share/onenight/index.html',html.replace(tag,()=>'<script>\n'+strategy+'\n</script>'))
copyFileSync('strategy.js','share/onenight/strategy.js')
cpSync('sounds','share/onenight/sounds',{recursive:true})
writeFileSync('share/index.html','<!doctype html><html lang="ja"><meta charset="utf-8"><title>まのさば人狼</title><meta http-equiv="refresh" content="0;url=/onenight/"><a href="/onenight/">まのさば人狼</a></html>')
