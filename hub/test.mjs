import {mount} from './router.mjs';
import {createServer} from 'node:http';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const root=mkdtempSync(tmpdir()+'/hub-');
for(const g of ['shogi','pokemon']){
 mkdirSync(root+'/'+g+'/assets',{recursive:true});writeFileSync(root+'/'+g+'/index.html',g);writeFileSync(root+'/'+g+'/assets/a.js',g)
}
const server=mount(createServer((req,res)=>res.end('pvp'+req.url)),root);
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
try{
 const request=(path,options)=>fetch('http://127.0.0.1:'+server.address().port+path,options);
 for(const game of ['pokemon','shogi']){
  assert.equal(await (await request('/'+game)).text(),game);
  const r=await request('/'+game+'/assets/a.js',{headers:{Range:'bytes=1-3'}});assert.equal(r.status,206);assert.equal(await r.text(),game.slice(1,4));
 }
 for(const p of ['/health','/profile','/admin','/internal/prove','/queue','/admin-client.js?app'])assert.equal(await (await request(p)).text(),'pvp'+p);
 for(const p of ['/shogi-api/admin','/shogi-api/internal/prove','/pokemon/%2e%2e%2Findex.html','/onenight/.env','/shogi/no.js'])assert.equal((await request(p)).status,404);
 assert.equal((await request('/shogi-api/profile',{headers:{origin:'https://example.org'}})).status,403);
 assert.match(await (await request('/onenight/')).text(),/まのさば人狼/);
 assert.match(await (await request('/')).text(),/ゲーム広場/);
 const origin='https://manosaba-online.onrender.com'
 const check=await request('/onenight-api',{method:'OPTIONS',headers:{origin,'access-control-request-method':'POST'}})
 assert.equal(check.status,204)
 assert.equal(check.headers.get('access-control-allow-origin'),origin)
 const post=origin=>request('/onenight-api',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({op:'ranking'})})
 assert.equal((await post(origin)).headers.get('access-control-allow-origin'),origin)
 assert.equal((await post('https://other.invalid')).headers.get('access-control-allow-origin'),null)
 assert.equal((await request('/admin',{headers:{origin}})).headers.get('access-control-allow-origin'),null)
 assert.equal((await request('/night-profile-link')).headers.get('cache-control'),'no-store')
 assert.match(await (await request('/')).text(),/https:\/\/manosaba-online.onrender.com\/onenight\//)
 console.log('route checks passed')
}finally{server.close();rmSync(root,{recursive:true,force:true})}
