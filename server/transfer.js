import {createHash,randomBytes} from 'node:crypto';
import {saveParty,normalizePartyBundle} from '../src/build-storage.js';
const digest=code=>createHash('sha256').update(code).digest('hex');
const TTL=10*60*1000;
const MAX_CODES=1000;
export function createTransfers(clock=Date.now){
 const codes=new Map(),owners=new Map();
 function remove(id){const entry=codes.get(id);if(entry&&owners.get(entry.profileKey)===id)owners.delete(entry.profileKey);codes.delete(id)}
 function prune(){const now=clock();for(const [id,entry] of codes)if(entry.expiresAt<=now)remove(id)}
 function issue(profileKey,party,bundle){
  const partyBundle=bundle===undefined?null:normalizePartyBundle(bundle);
  const saved=partyBundle?partyBundle.slots[partyBundle.activeSlot-1].party:saveParty(party,{setItem(){}},1);
  prune();
  const prior=owners.get(profileKey);if(prior)remove(prior);
  if(codes.size>=MAX_CODES)throw Error('Transfer capacity reached');
  const code=randomBytes(10).toString('hex'),id=digest(code),expiresAt=clock()+TTL;
  codes.set(id,{profileKey,party:saved,partyBundle,expiresAt});owners.set(profileKey,id);
  return {code,expiresAt};
 }
 function find(code){
  prune();if(typeof code!=='string')return null;
  const normalized=code.replace(/[\s-]/g,'').toLowerCase();
  if(!/^[0-9a-f]{20}$/.test(normalized))return null;
  const id=digest(normalized),entry=codes.get(id);
  return entry?{id,entry}:null;
 }
 function consume(id,entry){
  if(codes.get(id)!==entry||entry.expiresAt<=clock())return null;
  remove(id);return entry;
 }
 return {issue,find,consume,prune};
}
