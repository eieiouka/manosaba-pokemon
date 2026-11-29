// A small simultaneous-action Bayesian zero-sum approximation. Each group
// represents a possible enemy team, with its own legal actions. Our action
// distribution is shared across groups, so hidden selections cannot leak.
// The opponent is a blend of a tactical prior and a best response to us.
export function solveMixed(groups,{priorShare=.5,iterations=256}={}){
 const size=groups[0].matrix.length,totalWeight=groups.reduce((v,g)=>v+(g.weight??1),0);
 const active=Array.from({length:size},(_,i)=>i).filter(i=>!Array.from({length:size},(_,j)=>j).some(j=>j!==i&&groups.every(g=>g.matrix[i].every((v,k)=>g.matrix[j][k]>=v))&&groups.some(g=>g.matrix[i].some((v,k)=>g.matrix[j][k]>v+1e-9))));
 const regret=Array(size).fill(0),average=Array(size).fill(0),opponent=groups.map(g=>g.prior.map(()=>0));
 let weightSum=0;
 for(let t=0;t<(active.length===1?1:iterations);t++){
  const sum=active.reduce((v,i)=>v+regret[i],0),p=regret.map((r,i)=>active.includes(i)?sum?r/sum:1/active.length:0);
  const gradient=Array(size).fill(0),weight=t+1;
  groups.forEach((g,k)=>{
   const u=g.prior.map((_,j)=>p.reduce((v,x,i)=>v+x*g.matrix[i][j],0)),worst=Math.min(...u);
   const ties=u.filter(v=>v<=worst+1e-9).length;
   const q=g.prior.map((v,j)=>priorShare*v+(1-priorShare)*(u[j]<=worst+1e-9?1/ties:0));
   for(let j=0;j<q.length;j++)opponent[k][j]+=q[j]*weight;
   for(const i of active)gradient[i]+=(g.weight??1)/totalWeight*g.matrix[i].reduce((v,x,j)=>v+x*q[j],0);
  });
  const v=p.reduce((s,x,i)=>s+x*gradient[i],0);
  for(const i of active){regret[i]=Math.max(0,regret[i]+gradient[i]-v);average[i]+=p[i]*weight;}
  weightSum+=weight;
 }
 const raw=average.map(v=>v/weightSum),support=raw.map(v=>v>=.005?v:0),norm=support.reduce((v,x)=>v+x,0),probabilities=support.map(v=>v/norm);
 const responses=opponent.map(row=>row.map(v=>v/weightSum));
 const values=Array.from({length:size},(_,i)=>groups.reduce((v,g,k)=>v+(g.weight??1)/totalWeight*g.matrix[i].reduce((s,x,j)=>s+x*responses[k][j],0),0));
 const value=groups.reduce((v,g)=>{const u=g.prior.map((_,j)=>probabilities.reduce((s,p,i)=>s+p*g.matrix[i][j],0));return v+(g.weight??1)/totalWeight*(priorShare*u.reduce((s,x,j)=>s+x*g.prior[j],0)+(1-priorShare)*Math.min(...u));},0);
 return {probabilities,responses,values,value};
}
export function drawMixed(probabilities,rng=Math.random){
 let x=rng();for(let i=0;i<probabilities.length;i++){if(probabilities[i]>0&&x<probabilities[i])return i;x-=probabilities[i];}
 return probabilities.findLastIndex(p=>p>0);
}
