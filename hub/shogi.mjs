import {existsSync,statSync} from 'node:fs'
import {validate} from './validate.mjs'
const dir='/var/data/shogi'
export async function localServer(){
 if(!existsSync(dir))throw Error('Missing shogi data')
 if(statSync('/var/data').dev===statSync('/var').dev)throw Error('Missing disk')
 const counts=validate(dir)
 process.env.ANALYTICS_PATH=dir+'/hourly-analytics.json'
 const {createGameServer}=await import('./runtime/server/index.js')
 const app=createGameServer({
  origins:['https://manosaba-pokemon-online.onrender.com','https://manosaba-shogi.vercel.app','https://magical-shogi.vercel.app','https://manosaba-shogi-eieioukas-projects.vercel.app','https://manosaba-shogi-git-main-eieioukas-projects.vercel.app'],
  profilesPath:dir+'/player-profiles.json',historyPath:dir+'/match-history.jsonl',
  adminPassword:process.env.ADMIN_PASSWORD||''
 })
 console.log('Shogi local storage ready',JSON.stringify(counts))
 return app
}
