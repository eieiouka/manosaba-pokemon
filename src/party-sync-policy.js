// All comparisons use normalized, deterministic bundles. Never resolve
// a simultaneous edit by blindly trusting a device's local clock.
export function decidePartySync({local,remote,base,hasLocal=true,choice=null}){
 if(!remote)return 'push';
 if(local===remote)return 'same';
 if(choice==='local')return 'push';
 if(choice==='remote')return 'pull';
 if(base!==null&&base!==undefined){
  if(local===base)return 'pull';
  if(remote===base)return 'push';
  return 'conflict';
 }
 return hasLocal?'conflict':'pull';
}
