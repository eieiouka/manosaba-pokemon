// Run the full pre-expansion scripts unchanged in both checkouts. Old strategy
// assertions still assume a fixed party. Any new or different failure is fatal.
import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const baseline=resolve(process.argv[2]??'baseline');
const cases=readdirSync(baseline+'/scripts').filter(f=>/^test-.*\.mjs$/.test(f));
assert(cases.length>0,'Missing regression fixtures');
const run=(cwd,file)=>{
 const result=spawnSync(process.execPath,['scripts/'+file],{cwd,encoding:'utf8',timeout:90000});
 if(result.error)throw result.error;
 if(result.status===0)return null;
 if(!result.stderr.includes('AssertionError [ERR_ASSERTION]'))throw Error(result.stderr);
 return result.stderr.replaceAll(cwd,'<root>').trim();
};
let failures=0;
for(const file of cases){
 const before=run(baseline,file),after=run(process.cwd(),file);
 if(!after)console.log('PASS',file);
 else if(before===after)console.warn('::warning file=scripts/'+file+'::Pre-existing failed assertion reproduced on the exact production baseline. '+after.split('\n').find(line=>line.includes('AssertionError')));
 else {failures++;console.error(file,'baseline',before,'current',after)}
}
assert.equal(failures,0,'New or changed failures');
