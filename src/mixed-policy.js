// Solve the sampled simultaneous-action game with linear programming.
// Each group is a possible enemy team, with its own legal response set.
// A single distribution p is shared across all groups (no hidden-team leak).
const EPS=1e-9;

// Maximise c*x subject to A*x<=b, x>=0, with b>=0. Prefer large
// pivots among tied leaving rows to avoid numerical cancellation when
// several actions have virtually identical evaluations.
function simplex(A,b,c){
 const m=b.length,n=c.length,rhs=n+m;
 const t=Array.from({length:m+1},()=>new Float64Array(rhs+1));
 const basis=Array.from({length:m},(_,i)=>n+i);
 for(let i=0;i<m;i++){t[i].set(A[i]);t[i][n+i]=1;t[i][rhs]=b[i]}
 for(let j=0;j<n;j++)t[m][j]=-c[j];
 for(let step=0;step<10000;step++){
  let enter=-1;
  for(let j=0;j<rhs;j++)if(t[m][j]<-EPS&&(enter<0||t[m][j]<t[m][enter]-EPS))enter=j;
  if(enter<0){
   const x=Array(n).fill(0);
   for(let i=0;i<m;i++)if(basis[i]<n)x[basis[i]]=Math.max(0,t[i][rhs]);
   return {x,dual:Array.from({length:m},(_,i)=>Math.max(0,t[m][n+i]))};
  }
  let leave=-1,ratio=Infinity;
  for(let i=0;i<m;i++)if(t[i][enter]>EPS){
   const q=Math.max(0,t[i][rhs])/t[i][enter];
   if(q<ratio-EPS||Math.abs(q-ratio)<=EPS&&(leave<0||t[i][enter]>t[leave][enter]+EPS||Math.abs(t[i][enter]-t[leave][enter])<=EPS&&basis[i]<basis[leave])){ratio=q;leave=i}
  }
  if(leave<0)throw Error('Unbounded mixed policy');
  const pivot=t[leave][enter];for(let j=0;j<=rhs;j++)t[leave][j]/=pivot;
  for(let i=0;i<=m;i++)if(i!==leave){const q=t[i][enter];if(q!==0){for(let j=0;j<=rhs;j++)t[i][j]-=q*t[leave][j];t[i][enter]=0}}
  basis[leave]=enter;
 }
 throw Error('Mixed policy LP did not converge');
}

export function solveMixed(groups,{priorShare=0}={}){
 const size=groups[0].matrix.length,total=groups.reduce((v,g)=>v+(g.weight??1),0);
 const weights=groups.map(g=>(g.weight??1)/total),vars=size+groups.length;
 const A=[],b=[],c=Array(vars).fill(0),offsets=[];
 const expected=(g,i)=>g.matrix[i].reduce((s,v,j)=>s+v*g.prior[j],0);
 const objective=p=>groups.reduce((sum,g,k)=>{
  const u=g.prior.map((_,j)=>p.reduce((v,x,i)=>v+x*g.matrix[i][j],0));
  return sum+weights[k]*(priorShare*u.reduce((v,x,j)=>v+x*g.prior[j],0)+(1-priorShare)*Math.min(...u));
 },0);
 // Maximise sum_g weight_g * ((1-priorShare)*z_g + priorShare*E_g).
 // For every enemy response j, z_g <= sum_i p_i*A_g[i,j].
 // Shift each matrix by a constant so all entries are positive and
 // the optimum of sum(p)<=1 necessarily has sum(p)=1.
 groups.forEach((g,k)=>{
  const shift=1-Math.min(...g.matrix.flat());offsets.push(A.length);
  g.prior.forEach((_,j)=>{
   const row=Array(vars).fill(0);
   for(let i=0;i<size;i++)row[i]=-(g.matrix[i][j]+shift);
   row[size+k]=1;A.push(row);b.push(0);
  });
  for(let i=0;i<size;i++)c[i]+=weights[k]*priorShare*(expected(g,i)+shift);
  c[size+k]=weights[k]*(1-priorShare);
 });
 A.push([...Array(size).fill(1),...Array(groups.length).fill(0)]);b.push(1);
 const {x,dual}=simplex(A,b,c);
 let probabilities=x.slice(0,size).map(v=>v<=EPS?0:v);
 const norm=probabilities.reduce((a,v)=>a+v,0);probabilities=probabilities.map(v=>v/norm);
 let value=objective(probabilities);
 // No need to randomise if a pure action attains the same optimum.
 for(let i=0;i<size;i++){
  const p=Array(size).fill(0);p[i]=1;const v=objective(p);
  if(v>=value-EPS){probabilities=p;value=v;break}
 }
 const responses=groups.map((g,k)=>{
  const q=g.prior.map((v,j)=>priorShare*v+dual[offsets[k]+j]/weights[k]);
  const sum=q.reduce((a,v)=>a+v,0);return q.map(v=>v/sum);
 });
 const values=Array.from({length:size},(_,i)=>groups.reduce((v,g,k)=>v+weights[k]*g.matrix[i].reduce((s,x,j)=>s+x*responses[k][j],0),0));
 const gap=Math.max(0,Math.max(...values)-value);
 if(!Number.isFinite(gap)||gap>1e-6)throw Error('Mixed policy LP certificate failed '+JSON.stringify({gap,priorShare,probabilities,value,values,dual,x,groups:groups.map(({matrix,prior,weight})=>({matrix,prior,weight}))}));
 return {probabilities,responses,values,value,gap};
}
export function drawMixed(probabilities,rng=Math.random){
 let x=rng();for(let i=0;i<probabilities.length;i++){if(probabilities[i]>0&&x<probabilities[i])return i;x-=probabilities[i];}
 return probabilities.findLastIndex(p=>p>0);
}
