import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {registerHooks} from 'node:module';

// Exercise the real API handler without credentials, network or a Blob store.
// The test process is isolated from other test files by node --test.
let backend;
const symbol=Symbol.for('profile-store-backup-test');
globalThis[symbol]={get:(...args)=>backend.get(...args),head:(...args)=>backend.head(...args),put:(...args)=>backend.put(...args),list:(...args)=>backend.list(...args)};
const mockUrl='test:profile-store-backup-blob';
const hook=registerHooks({
 resolve(specifier,context,next){return specifier==='@vercel/blob'?{url:mockUrl,shortCircuit:true}:next(specifier,context)},
 load(url,context,next){
  if(url!==mockUrl)return next(url,context);
  return {format:'module',shortCircuit:true,source:`const blob=globalThis[Symbol.for('profile-store-backup-test')];export const get=(...args)=>blob.get(...args);export const head=(...args)=>blob.head(...args);export const put=(...args)=>blob.put(...args);export const list=(...args)=>blob.list(...args);`};
 }
});
const handler=(await import('../api/profile-store.js')).default;
hook.deregister();delete globalThis[symbol];

const hash=text=>createHash('sha256').update(text).digest('hex');
const playerKey='a'.repeat(64);
const database=(rating=944)=>({version:1,players:{[playerKey]:{nickname:'退避テスト',rating,wins:1,losses:2,draws:3,history:[]}},legacyExtension:{preserve:true}});
const snapshot=states=>({version:1,kind:'profile-recovery',capturedAt:1797070000000,etag:'"original-etag"',states:states??{
 previous:JSON.stringify(database(),null,2),pending:database(960),uncertain:JSON.stringify(database(952)),live:database(976)
}});
const backup=s=>({action:'backup',snapshot:s??snapshot()});
const pathFor=s=>'ladder/recovery/'+hash(JSON.stringify(s))+'.json';

function setup(t){
 const store=new Map(),proofs=new Map(),calls=[],logs=[];
 let counter=0,writes=0;
 const originalFetch=globalThis.fetch,originalError=console.error;
 const api={store,proofs,calls,logs,putFailure:null,loseNextWrite:false,writes:()=>writes};
 backend={
  async head(pathname){
   calls.push({operation:'head',pathname});
   const entry=store.get(pathname);
   if(!entry){const error=Error('not found');error.name='BlobNotFoundError';throw error}
   return {etag:entry.etag};
  },
  async get(pathname,options){
   calls.push({operation:'get',pathname,options});
   const entry=store.get(pathname);
   return entry?{stream:new Blob([entry.content]).stream(),blob:{etag:entry.etag}}:null;
  },
  async list({prefix}={}){return {blobs:[...store.entries()].filter(([path])=>!prefix||path.startsWith(prefix)).sort(([a],[b])=>a.localeCompare(b)).map(([pathname,entry])=>({pathname,uploadedAt:new Date(),size:entry.content.length})),hasMore:false,cursor:undefined}},
  async put(pathname,content,options){
   calls.push({operation:'put',pathname,content,options});
   if(api.putFailure)throw api.putFailure;
   const previous=store.get(pathname);
   if(previous&&!options.allowOverwrite){const error=Error('already exists');error.name='BlobAlreadyExistsError';throw error}
   if(previous&&options.ifMatch!==previous.etag)throw Error('precondition failed');
   const etag='stored-etag-'+(++writes);store.set(pathname,{content,etag});
   if(api.loseNextWrite){api.loseNextWrite=false;throw Error('success response lost')}
   return {etag,pathname};
  }
 };
 globalThis.fetch=async(url,options)=>{
  calls.push({operation:'verify',url,options});
  assert.equal(url,'https://manosaba-pokemon-online.onrender.com/internal/prove');
  assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
  const secret=options.headers.authorization.replace(/^Bearer /,'');
  const valid=proofs.has(secret)&&proofs.get(secret)===options.headers['x-request-digest'];
  if(valid)proofs.delete(secret);
  return {status:valid?204:403};
 };
 console.error=(...args)=>logs.push(args);
 t.after(()=>{globalThis.fetch=originalFetch;console.error=originalError;backend=undefined});
 api.request=async(value,{secret,grant=true,authorization,method='POST'}={})=>{
  const body=typeof value==='string'?value:JSON.stringify(value);
  secret??=(++counter).toString(16).padStart(64,'0');
  if(grant)proofs.set(secret,hash(body));
  const response={statusCode:200,headers:{},body:undefined,
   setHeader(name,value){this.headers[name]=value},
   status(code){this.statusCode=code;return this},
   end(){return this},
   json(value){this.body=value;return this}
  };
  await handler({method,headers:{authorization:authorization??'Bearer '+secret},body},response);
  return response;
 };
 return api;
}

test('authenticated backup archives all four memory states privately and returns only digest and pathname',async t=>{
 const api=setup(t),data=snapshot(),content=JSON.stringify(data),pathname=pathFor(data);
 const response=await api.request(backup(data));
 assert.equal(response.statusCode,200);
 assert.deepEqual(response.body,{digest:hash(content),pathname});
 assert.equal(response.headers['Cache-Control'],'private, no-store');
 assert.equal(api.store.get(pathname).content,content);
 assert.equal(JSON.parse(api.store.get(pathname).content).states.previous,data.states.previous,'preserve original JSON whitespace');
 assert.equal(api.writes(),1);
 const write=api.calls.find(call=>call.operation==='put');
 assert.deepEqual(write.options,{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json',cacheControlMaxAge:60});
 assert(api.calls.filter(call=>call.operation!=='verify').every(call=>call.pathname===pathname));
 assert.equal(api.logs.length,0);
});

test('split backups accept legacy core schemas, string snapshots and absent states without normalization',async t=>{
 const api=setup(t);
 for(const states of [{previous:JSON.stringify(database(700))},{pending:database(0),uncertain:null},{previous:'null',live:{version:1,players:{},unknownLegacyField:['keep']}}]){
  const data=snapshot(states),original=JSON.stringify(data);
  const response=await api.request(backup(data));
  assert.equal(response.statusCode,200);
  assert.equal(api.store.get(pathFor(data)).content,original);
  assert.equal(JSON.stringify(data),original);
 }
 assert.equal(api.writes(),3);
});

test('backup uses the unchanged single-use proof bound to the exact request body',async t=>{
 const api=setup(t),secret='b'.repeat(64),body=backup();
 const first=await api.request(body,{secret});
 assert.equal(first.statusCode,200);
 assert.equal((await api.request(body,{secret,grant:false})).statusCode,403);
 const secondSecret='c'.repeat(64);
 api.proofs.set(secondSecret,hash(JSON.stringify(body)));
 assert.equal((await api.request(backup(snapshot({live:database(2000)})),{secret:secondSecret,grant:false})).statusCode,403);
 const verified=api.calls.filter(call=>call.operation==='verify').length;
 assert.equal((await api.request(body,{authorization:'Bearer invalid'})).statusCode,403);
 assert.equal((await api.request(body,{method:'GET'})).statusCode,403);
 assert.equal(api.calls.filter(call=>call.operation==='verify').length,verified);
 assert.equal(api.writes(),1);
});

test('backup rejects malformed envelopes and databases without writing or logging their contents',async t=>{
 const api=setup(t),invalid=[
  {...snapshot(),version:2},
  {...snapshot(),kind:'arbitrary-upload'},
  {...snapshot(),capturedAt:-1},
  {...snapshot(),etag:{}},
  {...snapshot(),pathname:'ladder/v1.json'},
  snapshot({}),snapshot({pending:null,previous:'null'}),snapshot({'../v1.json':database()}),
  snapshot({live:'PRIVATE malformed JSON'}),snapshot({live:[]}),snapshot({live:{version:2,players:{}}}),
  snapshot({live:{version:1,players:[]}}),snapshot({live:{version:1,players:{invalid:database().players[playerKey]}}}),
  snapshot({live:{version:1,players:{[playerKey]:{...database().players[playerKey],rating:'944'}}}}),
  snapshot({live:{version:1,players:{[playerKey]:{...database().players[playerKey],wins:-1}}}}),
  snapshot({live:{version:1,players:{[playerKey]:{...database().players[playerKey],history:{}}}}})
 ];
 for(const data of invalid)assert.equal((await api.request(backup(data))).statusCode,400);
 assert.equal(api.writes(),0);
 assert(api.calls.every(call=>call.operation==='verify'));
 assert.deepEqual(api.logs,[]);
 const verified=api.calls.length;
 assert.equal((await api.request('x'.repeat(3000001))).statusCode,400);
 assert.equal(api.calls.length,verified,'retain the existing request-size guard before verification');
});

test('identical retries and lost success responses verify immutable bytes instead of overwriting',async t=>{
 const api=setup(t),data=snapshot(),pathname=pathFor(data);
 api.loseNextWrite=true;
 const recovered=await api.request(backup(data));
 assert.equal(recovered.statusCode,200);
 assert.equal(api.writes(),1);
 const replay=await api.request(backup(data));
 assert.equal(replay.statusCode,200);
 assert.deepEqual(replay.body,recovered.body);
 assert.equal(api.writes(),1);
 assert.equal(api.store.size,1);
 const confirmations=api.calls.filter(call=>call.operation==='get');
 assert.equal(confirmations.length,2);
 for(const read of confirmations){assert.equal(read.pathname,pathname);assert.deepEqual(read.options,{access:'private',useCache:false})}
 assert(api.calls.filter(call=>call.operation==='put').every(call=>call.options.allowOverwrite===false&&!Object.hasOwn(call.options,'ifMatch')));
});

test('a conflicting object at the recovery pathname is preserved and reported as conflict',async t=>{
 const api=setup(t),data=snapshot(),pathname=pathFor(data);
 api.store.set(pathname,{content:'different private bytes',etag:'existing'});
 const response=await api.request(backup(data));
 assert.equal(response.statusCode,409);
 assert.deepEqual(response.body,{error:'backup_conflict'});
 assert.equal(api.store.get(pathname).content,'different private bytes');
 assert.equal(api.writes(),0);
 assert.equal(api.logs.length,0);
});

test('backup storage failures and malformed request JSON never log private error excerpts or credentials',async t=>{
 const api=setup(t),privateText='SYNTHETIC_PRIVATE_PROFILE_CONTENT';
 api.putFailure=Error(privateText+' Bearer '+'d'.repeat(64));
 api.putFailure.name=privateText;
 assert.equal((await api.request(backup())).statusCode,503);
 assert.equal((await api.request('{"action":"backup","snapshot":'+privateText)).statusCode,503);
 const output=JSON.stringify(api.logs);
 assert.equal(api.logs.length,2);
 assert(!output.includes(privateText));assert(!output.includes('Bearer'));assert(!output.includes('d'.repeat(64)));
 assert.equal(api.writes(),0);
});

test('load and conditional live saves retain their original read, idempotency and conflict behavior',async t=>{
 const api=setup(t),original=database(),updated=database(960),live='ladder/v1.json';
 api.store.set(live,{content:JSON.stringify(original),etag:'current-live-etag'});
 const loaded=await api.request({action:'load'});
 assert.equal(loaded.statusCode,200);assert.deepEqual(loaded.body,{data:original,etag:'current-live-etag'});
 const saved=await api.request({action:'save',etag:'old-metadata',baseDigest:hash(JSON.stringify(original)),db:updated});
 assert.equal(saved.statusCode,200);assert.deepEqual(saved.body,{etag:'stored-etag-1'});
 const write=api.calls.find(call=>call.operation==='put');
 assert.equal(write.pathname,live);assert.equal(write.options.allowOverwrite,true);assert.equal(write.options.ifMatch,'current-live-etag');
 const duplicate=await api.request({action:'save',etag:'old-metadata',baseDigest:hash(JSON.stringify(original)),db:updated});
 assert.equal(duplicate.statusCode,200);assert.equal(api.writes(),1);
 const conflict=await api.request({action:'save',etag:'old-metadata',baseDigest:hash(JSON.stringify(original)),db:database(2000)});
 assert.equal(conflict.statusCode,409);assert.deepEqual(conflict.body,{error:'snapshot_conflict'});
 assert.equal(api.store.get(live).content,JSON.stringify(updated));
 assert.equal(api.writes(),1);
});

test('writer claims fence old deployments without altering any stored profile data',async t=>{
 const api=setup(t),path='ladder/v1.json',original=database(1199);
 api.store.set(path,{content:JSON.stringify(original),etag:'initial'});
 const writerA='1'.repeat(64),writerB='2'.repeat(64);
 const first=await api.request({action:'claim-writer',writerToken:writerA});
 assert.equal(first.statusCode,200);
 assert.equal(first.body.data.writerToken,writerA);
 assert.deepEqual(first.body.data.players,original.players);
 assert.equal((await api.request({action:'claim-writer',writerToken:writerA})).body.etag,first.body.etag);
 const stale=await api.request({action:'save',etag:'initial',baseDigest:hash(JSON.stringify(original)),db:original});
 assert.equal(stale.statusCode,409);assert.deepEqual(stale.body,{error:'stale_writer'});
 const now={...original,writerToken:writerA,players:{...original.players}};
 const updated=await api.request({action:'save',etag:first.body.etag,baseDigest:hash(JSON.stringify(first.body.data)),db:now});
 assert.equal(updated.statusCode,200);
 const next=await api.request({action:'claim-writer',writerToken:writerB});
 assert.equal(next.statusCode,200);
 assert.equal(next.body.data.writerToken,writerB);
 assert.deepEqual(next.body.data.players,original.players);
 const denied=await api.request({action:'save',etag:updated.body.etag,baseDigest:hash(JSON.stringify(now)),db:now});
 assert.equal(denied.statusCode,409);assert.deepEqual(denied.body,{error:'stale_writer'});
 const protectedDb={...now,writerToken:writerB};
 assert.equal((await api.request({action:'save',etag:next.body.etag,baseDigest:hash(JSON.stringify(next.body.data)),db:protectedDb})).statusCode,200);
 assert.deepEqual(JSON.parse(api.store.get(path).content).players,original.players);
});



test('owner archives are private, immutable, independent of top3, and require valid authenticated scope',async t=>{
 const api=setup(t);
 const owner='計画性のないナノカちゃん';
 const archive={version:1,id:'00000000-0000-0000-0000-000000000001',finishedAt:1797500000000,reason:'対戦終了',winner:0,owner,players:[owner,'相手'].map(nickname=>({nickname,team:['a','b','c','d','e','f'],selection:['a','b','c'],builds:Array(6).fill({})})),rounds:[]};
 const save={action:'match-archive-save',archive,scope:'owner'};
 assert.equal((await api.request(save,{grant:false})).statusCode,403);
 assert.equal((await api.request({...save,scope:'arbitrary'})).statusCode,400);
 assert.equal((await api.request({...save,archive:{...archive,owner:'other'}})).statusCode,400);
 const written=await api.request(save);assert.equal(written.statusCode,200);
 assert.equal(written.body.digest,hash(JSON.stringify(archive)));
 const key=String(9999999999999-archive.finishedAt)+'-'+archive.id;
 const path='ladder/owner-matches/'+key+'.json';
 assert(api.store.has(path));
 assert.equal(api.calls.find(c=>c.operation==='put'&&c.pathname===path).options.access,'private');
 assert.equal((await api.request(save)).statusCode,200);
 assert.equal((await api.request({...save,archive:{...archive,winner:1}})).statusCode,409);
 const top3List=await api.request({action:'match-archive-list'});
 assert.deepEqual(top3List.body.archives,[]);
 const ownerList=await api.request({action:'match-archive-list',scope:'owner'});
 assert.equal(ownerList.body.archives[0].id,key);
 assert.deepEqual((await api.request({action:'match-archive-read',scope:'owner',id:key})).body.archive,archive);
 assert.equal((await api.request({action:'match-archive-read',id:key})).statusCode,400);
 assert.equal((await api.request({action:'match-archive-read',scope:'owner',id:'../top3/evil'})).statusCode,400);
});
