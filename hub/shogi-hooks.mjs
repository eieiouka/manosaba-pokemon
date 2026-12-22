// Apply small integration hooks to the pinned upstream source, failing on an incompatible revision.
function change(src,from,to){
 if(src.split(from).length!==2)throw Error('Shogi integration mismatch: '+from)
 return src.replace(from,()=>to)
}
export function attachRecovery(src){
 src=change(src,' return server;',` server.enableRecovery=dir=>{
  server.saveShogi=recoverShogi({dir,sessions,matches,queue,profiles,history,server})
 };
 return server;`)
 src=change(src,'if(p.match){resume(p.match);',`if(p.restoreQueue){
   p.restoreQueue=false;
   if(![...sessions.values()].some(other=>other!==p&&other.profile?.id===p.profile.id&&(other.queued||(other.match&&!other.match.result)))){
    p.queued=true;queue.push(p);send(p,{type:'queued'});match();
   }else send(p,{type:'idle'});
  }else if(p.match){resume(p.match);`)
 return "import {recoverShogi} from '../../shogi-recovery.mjs';\n"+src
}
export function attachProfileLookup(src){
 return change(src,'  get:key=>','  byId:id=>Object.values(db.players).find(p=>p.id===id),\n  get:key=>')
}
export function retryStream(src){
 // EventSource stops retrying after some non-200 responses during a restart.
 src=change(src,'ref.current.events?.close()}},[]);','ref.current.events?.close();ref.current.events=null}},[]);')
 src=change(src,'const events=new EventSource(BASE+', 'const listen=()=>{const events=new EventSource(BASE+')
 return change(src,"setError('再接続しています…');\n   };",`setError('再接続しています…');
    if(events.readyState===EventSource.CLOSED){
     const until=ref.current.retryUntil??(ref.current.retryUntil=Date.now()+90000);
     if(Date.now()<until)setTimeout(()=>{if(ref.current.events===events&&!ref.current.connected)listen()},1800);
     else setError('接続が切れました。もう一度対局画面を開いてください。');
    }
   };
   };
   ref.current.retryUntil=null;
   listen();`).replace('ready=true;clearTimeout(timeout);','ref.current.retryUntil=null;ready=true;clearTimeout(timeout);')
}
