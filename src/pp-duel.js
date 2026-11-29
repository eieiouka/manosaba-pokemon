// Experimental endgame rollouts for the fixed Anan mirror. Unlike the short
// learned evaluator, every rollout runs the actual battle until exhaustion.
import {damage,canUseMove} from './battle.js';
import {struggle} from './data.js';
import {rankActions,transition,seededRandom} from './ai.js';
import {solveMixed,drawMixed} from './mixed-policy.js';

const active=(s,i)=>s.teams[i][s.active[i]];
const total=c=>c.pp.reduce((a,b)=>a+b,0);
const roles=c=>({attack:c.moves.findIndex(m=>m.puppet),heal:c.moves.findIndex(m=>m.recover),guard:c.moves.findIndex(m=>m.protect),wait:c.moves.findIndex(m=>m.toxic)});
export const isPpDuel=s=>s.teams.every(t=>t.filter(c=>c.hp>0).length===1)&&[0,1].every(i=>{
 const c=active(s,i);return c.id==='anan'&&Object.values(roles(c)).every(n=>n>=0);
});
export function ppResources(c){const r=roles(c);return {total:total(c),attack:c.pp[r.attack]??0,heal:c.pp[r.heal]??0,protect:c.pp[r.guard]??0,wait:c.pp[r.wait]??0};}

// Deliberately distinct opponent continuations: pressure now, conserve
// damaging PP for late play, and an adaptive balance of both. These are
// heuristic policies, not a claim to solve the full stochastic game.
export function ppPolicy(s,side,mode='balanced'){
 const a=active(s,side),d=active(s,1-side),r=roles(a),q=roles(d);
 const available=k=>r[k]>=0&&canUseMove(a,r[k]);
 const action=k=>({kind:'move',index:r[k]});
 const attack=available('attack'),heal=available('heal'),guard=available('guard'),wait=available('wait');
 if(!attack&&!heal&&!guard&&!wait)return {kind:'move',index:-1};
 const foeHit=canUseMove(d,q.attack)?damage(d,a,d.moves[q.attack],93,false,false,s):!total(d)?damage(d,a,struggle,93,false,false,s):0;
 const ourHit=attack?damage(a,d,a.moves[r.attack],85,false,false,s):0;
 const passive=a.item==='blackSludge'||a.item==='leftovers'?Math.floor(a.maxHp/16):0;
 const freshGuard=(a.protectTurn??0)!==s.turn-1||(a.protectStreak??0)===0;
 if(attack&&ourHit>=d.hp&&a.hp>foeHit)return action('attack');
 const missing=a.maxHp-a.hp;
 if(guard&&freshGuard&&a.hp<=foeHit&&foeHit>0)return action('guard');
 if(heal&&(a.hp<=foeHit*1.6||missing>=a.maxHp*(mode==='pressure'?.47:.55)))return action('heal');
 if(!total(d)){
  if(guard&&freshGuard)return action('guard');
  if(heal&&missing>=a.maxHp*.35)return action('heal');
  if(attack)return action('attack');
  if(wait)return action('wait');
 }
 if(mode!=='pressure'&&guard&&freshGuard&&foeHit>0&&missing>=Math.max(1,passive))return action('guard');
 const late=total(a)<=a.pp[r.attack]+a.pp[r.heal]+2||total(d)<=d.pp[q.attack]+d.pp[q.heal]+2;
 const press=mode==='pressure'||!d.pp[q.attack]||late||mode==='balanced'&&(total(a)<total(d)-3||d.hp<d.maxHp*.40||d.pp[q.heal]===0);
 if(attack&&press)return action('attack');
 if(wait)return action('wait');
 if(guard&&freshGuard)return action('guard');
 if(attack)return action('attack');
 if(heal)return action('heal');
 return action('guard');
}

export function searchPpDuel(s,{budget=100,samples=2,rng=Math.random}={}){
 if(!isPpDuel(s))return null;
 const ours=rankActions(s,1).map(x=>x.action),foes=rankActions(s,0).map(x=>x.action);
 if(!ours.length||!foes.length)return null;
 const columns=foes.flatMap(action=>['pressure','economy','balanced'].map(mode=>({action,mode})));
 const matrix=ours.map(()=>columns.map(()=>0));
 const deadline=performance.now()+budget;let complete=0,games=0,turns=0,unfinished=0;
 for(let j=0;j<samples;j++){
  const seed=Math.floor(rng()*2**32),batch=ours.map(()=>columns.map(()=>0));let bt=0,bu=0,valid=true;
  outer:for(let i=0;i<ours.length;i++)for(let k=0;k<columns.length;k++){
   if(performance.now()>=deadline){valid=false;break outer;}
   const random=seededRandom(seed),foe=columns[k];let n=transition(s,foe.action,ours[i],random),t=1;
   for(;n.winner===null&&t<128;t++)n=transition(n,ppPolicy(n,0,foe.mode),ppPolicy(n,1,'balanced'),random);
   // Terminal reward only; no learned score for an unfinished game.
   const outcome=n.winner===1?1:n.winner===0?-1:0;
   batch[i][k]=outcome;bt+=t;if(!outcome)bu++;
  }
  if(!valid)break;
  complete++;turns+=bt;unfinished+=bu;games+=ours.length*columns.length;
  batch.forEach((row,i)=>row.forEach((v,k)=>matrix[i][k]+=v));
 }
 if(!complete)return null;
 const solution=solveMixed([{matrix:matrix.map(row=>row.map(v=>v/complete)),prior:columns.map(()=>1/columns.length)}],{priorShare:.5});
 const resources=[ppResources(active(s,1)),ppResources(active(s,0))];
 const hints=ours.map((a,i)=>({...a,detail:{method:'pp',probability:solution.probabilities[i],value:solution.values[i],games,meanTurns:turns/games,unfinished,resources}})).filter(a=>a.detail.probability>0).sort((a,b)=>b.detail.probability-a.detail.probability);
 return {action:ours[drawMixed(solution.probabilities,rng)],hints,games,meanTurns:turns/games,unfinished};
}
