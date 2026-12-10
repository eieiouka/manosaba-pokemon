// node scripts/train-sets.mjs 0 24000 > /tmp/sets.json
// node scripts/merge-set-scores.mjs /tmp/sets.json > src/set-scores.json
import {readFileSync} from 'node:fs';
const total={complete:0,scores:{}};
for(const path of process.argv.slice(2)){
 const {complete,scores}=JSON.parse(readFileSync(path,'utf8'));
 total.complete+=complete;
 for(const [k,[w,n]] of Object.entries(scores)){
  const row=total.scores[k]??=[0,0];row[0]+=w;row[1]+=n;
 }
}
console.log(JSON.stringify(total,null,1));
