import test from 'node:test';
import assert from 'node:assert/strict';
import {exportPartyBundle,normalizePartyBundle,importPartyBundle} from '../src/build-storage.js';
import {PARTY_SYNC_META_KEY,PARTY_SYNC_PENDING_LIMIT,readPartySyncMeta,preparePartySync,beginPartySyncUpload,rejectPartySyncUpload,rememberPartySync,isPartySyncReplyStale} from '../src/party-sync-meta.js';

const KEY='a'.repeat(64),OTHER='b'.repeat(64);
function storage(){
 const values=new Map();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
}
const serialized=bundle=>JSON.stringify(normalizePartyBundle(bundle));
function edit(bundle,name,slot=1){
 const next=structuredClone(bundle);next.slots[slot-1].name=name;return next;
}
function fixture(){
 const store=storage(),base=normalizePartyBundle(exportPartyBundle(store));
 importPartyBundle(base,store);
 rememberPartySync({key:KEY,bundle:base,revision:1,storage:store});
 const load=(local,cloud,revision,choice=null)=>preparePartySync({key:KEY,local,remote:{bundle:cloud,revision},choice,storage:store});
 const begin=(bundle,revision,id)=>beginPartySyncUpload({key:KEY,bundle,revision,id,storage:store});
 const ack=(bundle,revision,id)=>rememberPartySync({key:KEY,bundle,revision,id,storage:store});
 return {store,base,load,begin,ack};
}

test('a saved pre-update baseline is normalized before three-way comparison',()=>{
 const {store,base,load}=fixture();
 const legacy=structuredClone(base);
 legacy.slots[0].party.ids=['nanoka'];
 legacy.slots[0].party.loadouts.nanoka.moves=['シャドークロー',null,null,null];
 store.setItem(PARTY_SYNC_META_KEY,JSON.stringify({key:KEY,base:JSON.stringify(legacy),revision:7}));
 const cloud=normalizePartyBundle(legacy),local=edit(cloud,'端末で追加した名前',2);
 assert.equal(cloud.slots[0].party.loadouts.nanoka.moves[0],'かげぬい');
 assert.equal(load(local,cloud,7).action,'push');
 assert.equal(readPartySyncMeta(KEY,store).base,serialized(cloud));
 assert.equal(legacy.slots[0].party.loadouts.nanoka.moves[0],'シャドークロー','comparison does not mutate the old input');
});

test('pending is durable before a POST and a committed-but-lost response recovers after reload',async()=>{
 const {store,base,begin}=fixture(),first=edit(base,'最初の編集'),latest=edit(first,'送信中の追加編集',2);
 importPartyBundle(first,store);
 const started=begin(first,1,'lost-response');
 let cloud;
 const post=async()=>{
  assert.equal(readPartySyncMeta(KEY,store).pending[0].id,started.attempt.id);
  cloud={bundle:first,revision:2};
  importPartyBundle(latest,store);
  throw Object.assign(Error('response lost after commit'),{status:503});
 };
 await assert.rejects(post(),/response lost/);
 // A new page has no in-memory request state. Only persisted metadata survives.
 const plan=preparePartySync({key:KEY,local:exportPartyBundle(store),remote:cloud,storage:store});
 assert.equal(plan.action,'push');
 assert.equal(plan.meta.base,serialized(first));
 assert.equal(plan.meta.revision,2);
 assert.deepEqual(plan.meta.pending,[]);
 assert.deepEqual(exportPartyBundle(store),latest,'recovering an ACK must retain the later local edit');
});

test('a normal successful upload preserves edits made while its response was in flight',()=>{
 const {store,base,load,begin,ack}=fixture(),first=edit(base,'送信内容'),latest=edit(first,'送信後の育成');
 begin(first,1,'normal');
 importPartyBundle(latest,store);
 assert.equal(ack(first,2,'normal').stale,false);
 assert.deepEqual(exportPartyBundle(store),latest);
 assert.equal(load(latest,first,2).action,'push');
 begin(latest,2,'latest');
 assert.equal(ack(latest,3,'latest').stale,false);
 assert.equal(load(latest,latest,3).action,'same');
 assert.deepEqual(readPartySyncMeta(KEY,store).pending,[]);
});

test('an uncommitted failed upload keeps the old baseline and the latest edit can be retried',()=>{
 const {store,base,load,begin}=fixture(),first=edit(base,'送信未到達'),latest=edit(first,'追加編集',2);
 begin(first,1,'network-failure');
 importPartyBundle(latest,store);
 assert.equal(load(latest,base,1).action,'push');
 assert.equal(readPartySyncMeta(KEY,store).base,serialized(base));
 assert.equal(readPartySyncMeta(KEY,store).pending.length,1);
 assert.deepEqual(exportPartyBundle(store),latest);
});

test('a third remote construction remains a conflict despite an uncertain upload',()=>{
 const {store,base,load,begin}=fixture(),first=edit(base,'自分の送信'),latest=edit(first,'自分の追加編集',2),other=edit(base,'別端末の実編集');
 begin(first,1,'uncertain');
 importPartyBundle(latest,store);
 const before=store.getItem(PARTY_SYNC_META_KEY);
 assert.equal(load(latest,other,2).action,'conflict');
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
 assert.deepEqual(exportPartyBundle(store),latest);
 assert.equal(load(latest,other,2,'local').action,'push');
 assert.equal(load(latest,other,2,'remote').action,'pull');
});

test('equal contents at an unrelated revision cannot acknowledge an old pending attempt',()=>{
 const {store,base,load,begin}=fixture(),first=edit(base,'古い送信'),latest=edit(first,'新しい編集',2);
 begin(first,1,'old-attempt');
 const before=store.getItem(PARTY_SYNC_META_KEY);
 assert.equal(load(latest,first,5).action,'conflict');
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
 assert.equal(load(latest,first,2).action,'push','the expected next revision is a valid self-ACK');
});

test('several outstanding snapshots survive retries and 409 removes only its own attempt',()=>{
 const {store,base,load,begin}=fixture(),first=edit(base,'先行タブ'),latest=edit(first,'後行タブの編集',2);
 begin(first,1,'tab-A');
 assert.equal(load(latest,base,1).action,'push');
 begin(latest,1,'tab-B');
 assert.deepEqual(readPartySyncMeta(KEY,store).pending.map(p=>p.id),['tab-A','tab-B']);
 // A commits after B's load but before B's POST; B receives a real 409.
 rejectPartySyncUpload({key:KEY,id:'tab-B',storage:store});
 assert.deepEqual(readPartySyncMeta(KEY,store).pending.map(p=>p.id),['tab-A']);
 assert.equal(load(latest,first,2).action,'push');
 assert.equal(readPartySyncMeta(KEY,store).base,serialized(first));
});

test('409 caused by a genuinely different remote edit still requires a choice',()=>{
 const {store,base,load,begin}=fixture(),local=edit(base,'自分の編集'),remote=edit(base,'別端末の編集');
 begin(local,1,'rejected');
 rejectPartySyncUpload({key:KEY,id:'rejected',storage:store});
 assert.deepEqual(readPartySyncMeta(KEY,store).pending,[]);
 assert.equal(load(local,remote,2).action,'conflict');
});

test('a late ACK cannot regress the baseline or remove newer pending edits',()=>{
 const {store,base,load,begin,ack}=fixture(),first=edit(base,'rev2'),second=edit(first,'rev3',2),third=edit(second,'送信中rev4',3);
 begin(first,1,'slow-A');
 assert.equal(load(second,first,2).action,'push');
 begin(second,2,'fast-B');
 ack(second,3,'fast-B');
 begin(third,3,'next-C');
 importPartyBundle(third,store);
 const before=store.getItem(PARTY_SYNC_META_KEY);
 const delayed=ack(first,2,'slow-A');
 assert.equal(delayed.stale,true);
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
 assert.deepEqual(readPartySyncMeta(KEY,store).pending.map(p=>p.id),['next-C']);
 assert.deepEqual(exportPartyBundle(store),third);
 assert.equal(load(third,second,3).action,'push');
});

test('a load that began before a newer tab ACK retries without changing metadata or local slots',()=>{
 const {store,base,load,ack}=fixture(),first=edit(base,'rev2'),second=edit(first,'rev3',2),latest=edit(second,'ローカル最新',3);
 const delayedLoad={bundle:first,revision:2};
 ack(second,3);
 importPartyBundle(latest,store);
 const before=store.getItem(PARTY_SYNC_META_KEY);
 assert.equal(preparePartySync({key:KEY,local:latest,remote:delayedLoad,storage:store}).action,'retry');
 assert.equal(load(latest,null,0).action,'retry');
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
 assert.deepEqual(exportPartyBundle(store),latest);
});

test('an upload is not started using a revision older than a newer tab ACK',()=>{
 const {store,base,begin,ack}=fixture(),latest=edit(base,'既に共通化済み');
 ack(latest,3);
 const before=store.getItem(PARTY_SYNC_META_KEY);
 assert.equal(begin(edit(latest,'追加'),2,'stale-request').stale,true);
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
});

test('the last pull guard observes a newer tab ACK without acknowledging or importing the old reply',()=>{
 const {store,base,load,ack}=fixture(),older=edit(base,'取得したrev2'),newer=edit(base,'別タブで確定したrev3');
 assert.equal(load(base,older,2).action,'pull');
 ack(newer,3);
 importPartyBundle(newer,store);
 const before=store.getItem(PARTY_SYNC_META_KEY);
 assert.equal(isPartySyncReplyStale({key:KEY,bundle:older,revision:2,storage:store}),true);
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
 assert.deepEqual(exportPartyBundle(store),newer);
});

test('a fresh pull guard does not advance the baseline before a failed import',()=>{
 const {store,base,load}=fixture(),cloud=edit(base,'未適用の共通構築');
 assert.equal(load(base,cloud,2).action,'pull');
 const before=store.getItem(PARTY_SYNC_META_KEY);
 assert.equal(isPartySyncReplyStale({key:KEY,bundle:cloud,revision:2,storage:store}),false);
 const denied={...store,setItem:()=>{throw Error('import denied')}};
 assert.throws(()=>importPartyBundle(cloud,denied),/import denied/);
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
 assert.deepEqual(exportPartyBundle(store),base);
});

test('ACK cleanup preserves uploads based on the acknowledged revision',()=>{
 const {store,base,begin,ack}=fixture(),first=edit(base,'rev2'),later=edit(first,'rev3候補',2);
 begin(first,1,'accepted');
 begin(later,2,'later');
 assert.equal(ack(first,2,'accepted').stale,false);
 assert.deepEqual(readPartySyncMeta(KEY,store).pending.map(p=>p.id),['later']);
});

test('profile boundaries and corrupt metadata never authorize an unrelated automatic overwrite',()=>{
 const {store,base,begin}=fixture(),first=edit(base,'他プロフィールから見えない送信'),latest=edit(first,'追加',2);
 begin(first,1,'private-attempt');
 const before=store.getItem(PARTY_SYNC_META_KEY);
 assert.equal(preparePartySync({key:OTHER,local:latest,remote:{bundle:first,revision:2},storage:store}).action,'conflict');
 rejectPartySyncUpload({key:OTHER,id:'private-attempt',storage:store});
 assert.equal(store.getItem(PARTY_SYNC_META_KEY),before);
 store.setItem(PARTY_SYNC_META_KEY,'{broken');
 assert.equal(preparePartySync({key:KEY,local:latest,remote:{bundle:first,revision:2},storage:store}).action,'conflict');
});

test('failed metadata persistence prevents the request from being considered started',()=>{
 const {store,base}=fixture();
 const denied={...store,setItem:()=>{throw Error('storage denied')}};
 assert.throws(()=>beginPartySyncUpload({key:KEY,bundle:edit(base,'未送信'),revision:1,id:'no-post',storage:denied}),/storage denied/);
 assert.deepEqual(readPartySyncMeta(KEY,store).pending,[]);
});

test('pending history is bounded and an expired proof falls back to conflict',()=>{
 const {store,base,load,begin}=fixture(),attempts=[];
 for(let i=0;i<=PARTY_SYNC_PENDING_LIMIT;i++){
  const bundle=edit(base,`未確認の編集${i}`);attempts.push(bundle);
  begin(bundle,1,`attempt-${i}`);
 }
 const pending=readPartySyncMeta(KEY,store).pending;
 assert.equal(pending.length,PARTY_SYNC_PENDING_LIMIT);
 assert.equal(pending[0].id,'attempt-1');
 assert.equal(pending.at(-1).id,`attempt-${PARTY_SYNC_PENDING_LIMIT}`);
 const latest=edit(attempts.at(-1),'更に新しい端末編集',2);
 assert.equal(load(latest,attempts[0],2).action,'conflict','evicted evidence must not authorize overwrite');
 assert.equal(load(latest,attempts.at(-1),2).action,'push','a retained expected ACK still recovers');
});

test('training points, nature and all four move slots survive edits during an uncertain upload',()=>{
 const {store,base,load,begin,ack}=fixture(),first=structuredClone(base);
 first.slots[0].party.ids=['nanoka'];
 first.slots[0].party.training.nanoka={points:[7,32,0,0,0,27],nature:[100,110,100,90,100,100]};
 first.slots[0].party.loadouts.nanoka={ability:'げんし',item:'dice',moves:['シルバーバレット','かげぬい','かげうち','つるぎのまい']};
 begin(first,1,'training-before-timeout');
 const latest=structuredClone(first);
 latest.slots[0].party.training.nanoka={points:[2,32,0,0,0,32],nature:[100,100,100,90,100,110]};
 latest.slots[0].party.loadouts.nanoka.moves=['かげぬい','かげうち','まもる','シルバーバレット'];
 importPartyBundle(latest,store);
 assert.equal(load(exportPartyBundle(store),first,2).action,'push');
 assert.deepEqual(exportPartyBundle(store),latest);
 begin(latest,2,'training-latest');
 assert.equal(ack(latest,3,'training-latest').stale,false);
 const remembered=JSON.parse(readPartySyncMeta(KEY,store).base).slots[0].party;
 assert.deepEqual(remembered.training.nanoka,latest.slots[0].party.training.nanoka);
 assert.deepEqual(remembered.loadouts.nanoka,latest.slots[0].party.loadouts.nanoka);
 assert.deepEqual(exportPartyBundle(store),latest);
});
