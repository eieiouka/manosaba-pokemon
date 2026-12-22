// The static site publishes only the One Night client. The game server keeps the tables and profiles.
import {mkdirSync,copyFileSync,cpSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
mkdirSync('share/onenight',{recursive:true})
for(const file of ['index.html','strategy.js'])copyFileSync(file,'share/onenight/'+file)
cpSync('sounds','share/onenight/sounds',{recursive:true})
writeFileSync('share/index.html','<!doctype html><html lang="ja"><meta charset="utf-8"><title>まのさば人狼</title><meta http-equiv="refresh" content="0;url=/onenight/"><a href="/onenight/">まのさば人狼</a></html>')
