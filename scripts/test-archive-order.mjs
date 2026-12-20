import test from 'node:test';
import assert from 'node:assert/strict';
import {allArchiveBlobs,chronologicalArchivePage,archiveOrderPath} from '../server/archive-order.js';

const id=n=>String(n).padStart(8,'0')+'-0000-4000-8000-000000000000';
const prefix='ladder/top3/';
const blob=(num,t)=>({pathname:prefix+id(num)+'.json',uploadedAt:new Date(t).toISOString(),size:23});
test('global newest-first pagination with stable cursor and total count',async()=>{
 const pages=[[blob(1,3000),blob(2,1000)],[blob(3,4000),blob(4,2000)]];
 const list=async({cursor})=>cursor?{blobs:pages[1],hasMore:false}:{blobs:pages[0],hasMore:true,cursor:'next'};
 const all=await allArchiveBlobs(list,prefix);
 const order=[{pathname:archiveOrderPath({id:id(2),finishedAt:5000})}];
 const first=chronologicalArchivePage(all,order,prefix,false,null,2);
 assert.deepEqual(first.archives.map(x=>x.id),[id(2),id(3)]);
 assert.equal(first.total,4);assert.equal(first.archives[0].finishedAt,5000);
 const second=chronologicalArchivePage([...all,blob(5,6000)],order,prefix,false,first.cursor,2);
 assert.deepEqual(second.archives.map(x=>x.id),[id(1),id(4)]);assert.equal(second.hasMore,false);
});
test('owner list uses actual finish time, not upload time',()=>{
 const ownerPrefix='ladder/owner-matches/';
 const blobs=[{pathname:ownerPrefix+'9999999998999-'+id(1)+'.json',uploadedAt:new Date(4000).toISOString(),size:100},
 {pathname:ownerPrefix+'9999999997999-'+id(2)+'.json',uploadedAt:new Date(3000).toISOString(),size:100}];
 assert.equal(chronologicalArchivePage(blobs,[],ownerPrefix,true).archives[0].id.slice(14),id(2));
});
