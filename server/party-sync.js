import {gzipSync,gunzipSync} from 'node:zlib';
import {normalizePartyBundle} from '../src/build-storage.js';
const MAX_BYTES=131072;
export function encodePartyBundle(raw){
 const bundle=normalizePartyBundle(raw),json=JSON.stringify(bundle);
 if(Buffer.byteLength(json)>MAX_BYTES)throw Error('Party bundle too large');
 return {bundle,packed:gzipSync(json).toString('base64')};
}
export function decodePartyBundle(record){
 if(!record||!Number.isSafeInteger(record.revision)||record.revision<1||typeof record.packed!=='string'||record.packed.length>MAX_BYTES)throw Error('Invalid cloud party record');
 return normalizePartyBundle(JSON.parse(gunzipSync(Buffer.from(record.packed,'base64'),{maxOutputLength:MAX_BYTES}).toString('utf8')));
}
