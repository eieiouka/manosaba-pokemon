import {existsSync,statSync} from 'node:fs'
import {validate} from './validate.mjs'
const dir='/var/data/shogi'
export async function localServer(){
 if(!existsSync(dir))return null
 if(statSync('/var/data').dev===statSync('/var').dev)throw Error('Missing disk')
 const counts=validate(dir)
 process.env.ANALYTICS_PATH=dir+'/hourly-analytics.json'
 const {createGameServer}=await import('./runtime/server/index.js')
 const app=createGameServer({
  origins:['https://manosaba-pokemon-online.onrender.com','https://manosaba-shogi.vercel.app'],
  profilesPath:dir+'/player-profiles.json',historyPath:dir+'/match-history.jsonl',
  adminPassword:process.env.SHOGI_ADMIN_PASSWORD||''
 })
 console.log('Shogi local storage ready',JSON.stringify(counts))
 return app
}
