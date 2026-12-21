import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,rmSync,cpSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const versions={pokemon:'9f8ce1d730cb200c267cc47637fdb4b246024d3d',shogi:'2fe7a6a254aa31ecceb5c864c9038e8963622143'};
const output=resolve('public-build');
rmSync(output,{recursive:true,force:true});
mkdirSync(output);
for(const [game,sha] of Object.entries(versions)){
 const cwd=resolve('.build',game);
 rmSync(cwd,{recursive:true,force:true});
 mkdirSync(cwd,{recursive:true});
 const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',GIT_TERMINAL_PROMPT:'0',
 VITE_MATCH_SERVER_URL:'https://manosaba-pokemon-online.onrender.com/shogi-api',
 VITE_PVP_URL:'https://manosaba-pokemon-online.onrender.com'};
 const run=(exe,...args)=>execFileSync(exe,args,{cwd,env,stdio:'inherit'});
 console.log('Building',game,sha);
 run('git','init','-q');
 run('git','fetch','-q','--depth=1','https://github.com/eieiouka/manosaba-'+game+'.git',sha);
 run('git','checkout','-q','--detach',sha);
 run('npm','ci','--include=dev','--ignore-scripts','--no-fund','--no-audit');
 run('npm','run','build','--','--base=/'+game+'/');
 const html=readFileSync(resolve(cwd,'dist/index.html'),'utf8');
 if(!html.includes('/'+game+'/assets/'))throw Error('Unexpected asset paths for '+game);
 cpSync(resolve(cwd,'dist'),resolve(output,game),{recursive:true,dereference:true});
 rmSync(cwd,{recursive:true,force:true});
}
console.log('Frontend builds ready');
