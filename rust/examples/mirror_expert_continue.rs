// Fixed-team expert iteration: soft policy distillation, DAgger, simultaneous-action regret matching.
// Independent held-out evaluation seeds; no production assets or game changes.
use manosaba_selfplay::{Action,Rng,State,FEATURES,predict};
use serde::{Serialize,Deserialize};
use std::{fs,path::Path,time::Instant};
const TEAM:[usize;3]=[1,2,0]; // Sherry / Hanna / Emma; identical order on both sides.
const ACTIONS:usize=8; // move 0..3, switch 0..2, struggle
const H:usize=48;
const OUT:usize=ACTIONS+1;
const LIMIT:usize=120;
const BATCH:usize=64;
fn mix(mut x:u64)->u32{x=x.wrapping_add(0x9e3779b97f4a7c15);x=(x^(x>>30)).wrapping_mul(0xbf58476d1ce4e5b9);x=(x^(x>>27)).wrapping_mul(0x94d049bb133111eb);(x^(x>>31))as u32}
fn rng(x:u64)->Rng{Rng(mix(x))}
fn code(a:Action)->usize{match a{Action::Move(i) if i>=0=>i as usize,Action::Move(_)=>7,Action::Switch(i)=>4+i}}
fn mask(s:&State,side:usize)->[bool;ACTIONS]{let mut m=[false;ACTIONS];for a in s.legal(side){m[code(a)]=true;}m}
fn decode(i:usize)->Action{match i{0..=3=>Action::Move(i as i32),4..=6=>Action::Switch(i-4),_=>Action::Move(-1)}}
fn input(s:&State,side:usize)->Vec<f32>{
 let mut x=Vec::with_capacity(300);
 for p in [side,1-side]{for (i,c) in s.teams[p].iter().enumerate(){
  for j in 0..13{x.push((c.id==j) as u8 as f32)}
  x.extend([c.hp as f32/c.max() as f32,(i==s.active[p])as u8 as f32,c.item as u8 as f32,c.revived as u8 as f32]);
  x.extend(c.stages[1..].iter().map(|&v|v as f32/6.0));
  x.extend([c.accuracy as f32/6.,c.evasion as f32/6.,c.crit as f32/3.,c.sub as f32/c.max() as f32]);
  for j in 0..6{x.push((c.status==j)as u8 as f32)}
  for j in 0..4{x.push(c.pp[j] as f32/c.c().moves[j].pp.max(1)as f32)}
  for j in -1..4{x.push((c.locked==j)as u8 as f32)}
  for j in -1..4{x.push((c.last==j)as u8 as f32)}
  x.extend([c.sleep as f32/3.,c.toxic as f32/15.,c.drowsy as f32/3.,c.confusion as f32/5.,c.taunt as f32/3.,c.silence as f32/3.,c.encore as f32/3.,c.streak.min(6)as f32/6.,(c.protect==s.turn-1)as u8 as f32,(c.clair==s.turn-1)as u8 as f32,(c.trapped>=0)as u8 as f32]);
  for j in -1..4{x.push((c.encore_move==j)as u8 as f32)}
 }}
 x.extend([s.terrain as f32/8.,s.gravity as f32/5.,s.trick as f32/5.,s.turn.min(LIMIT as i32)as f32/LIMIT as f32]);
 x
}
#[derive(Clone,Serialize,Deserialize)]
struct Net{dim:usize,hidden:usize,params:Vec<f32>}
impl Net{
 fn new(dim:usize)->Self{let mut r=rng(17);let n=H*(dim+1)+OUT*(H+1);
  let mut p=vec![0.;n];let scale=(6./(dim+H)as f32).sqrt();
  for j in 0..H{for i in 0..dim{p[j*(dim+1)+i]=(2.*r.next()as f32-1.)*scale}}
  let off=H*(dim+1);for j in 0..OUT{for i in 0..H{p[off+j*(H+1)+i]=(2.*r.next()as f32-1.)*0.02}}
  Self{dim,hidden:H,params:p}
 }
 fn forward(&self,x:&[f32],legal:&[bool;ACTIONS])->([f32;H],[f32;ACTIONS],f32){
  assert_eq!(x.len(),self.dim);let mut h=[0.;H];for j in 0..H{let off=j*(self.dim+1);let mut a=self.params[off+self.dim];for i in 0..self.dim{a+=self.params[off+i]*x[i]}h[j]=a.tanh()}
  let off=H*(self.dim+1);let mut y=[0.;OUT];for j in 0..OUT{let k=off+j*(H+1);let mut a=self.params[k+H];for i in 0..H{a+=self.params[k+i]*h[i]}y[j]=a;}
  let max=(0..ACTIONS).filter(|&i|legal[i]).map(|i|y[i]).fold(f32::NEG_INFINITY,f32::max);
  assert!(max.is_finite());let mut p=[0.;ACTIONS];let mut total=0.;for i in 0..ACTIONS{if legal[i]{p[i]=(y[i]-max).exp();total+=p[i]}}for i in 0..ACTIONS{p[i]/=total}
  (h,p,y[ACTIONS].tanh())
 }
 fn grad(&self,x:&[f32],legal:&[bool;ACTIONS],target_policy:&[f32;ACTIONS],target:f32,g:&mut[f32]){
  let (h,p,v)=self.forward(x,legal);let mut dy=[0.;OUT];for i in 0..ACTIONS{if legal[i]{dy[i]=target_policy[i]-p[i];}}
  dy[ACTIONS]=0.5*(target-v)*(1.-v*v);
  let off=H*(self.dim+1);let mut dh=[0.;H];
  for j in 0..OUT{let k=off+j*(H+1);for i in 0..H{g[k+i]+=dy[j]*h[i];dh[i]+=dy[j]*self.params[k+i]}g[k+H]+=dy[j]}
  for j in 0..H{let d=dh[j]*(1.-h[j]*h[j]);let k=j*(self.dim+1);for i in 0..self.dim{g[k+i]+=d*x[i]}g[k+self.dim]+=d}
 }
}
fn pick(p:&[f32;ACTIONS],legal:&[bool;ACTIONS],r:&mut Rng,greedy:bool)->usize{
 if greedy{return (0..ACTIONS).filter(|&i|legal[i]).max_by(|&a,&b|p[a].total_cmp(&p[b])).unwrap()}
 let mut u=r.next()as f32;let mut last=0;for i in 0..ACTIONS{if legal[i]{last=i;u-=p[i];if u<=0.{return i}}}last
}
fn val(s:&State,side:usize,w:&[f64])->f64{let v=match s.winner{Some(0)=>1.,Some(1)=>-1.,None=>predict(&s.features(),w),_=>0.};if side==0{v}else{-v}}
fn wide(s:&State,side:usize,w:&[f64],r:&mut Rng)->Action{
 let own=s.rank(side);if own.len()<=1{return own[0]}let mut foe=s.rank(1-side);foe.truncate(2);let seed=r.0;r.next();let norm=if foe.len()==1{1.}else{1.6};
 let mut best=own[0];let mut top=f64::NEG_INFINITY;for a in own{let mut score=0.;for (j,&b) in foe.iter().enumerate(){let wt=0.6_f64.powi(j as i32)/norm/16.;for k in 0..16u64{let sd=mix(seed as u64^((k+1)*0x9e3779b9));let mut n=*s;n.step(if side==0{[a,b]}else{[b,a]},&mut Rng(sd));let immediate=val(&n,side,w);if n.winner.is_none(){let acts=[n.quick(0),n.quick(1)];n.step(acts,&mut Rng(sd^0x84351));}score+=wt*(0.45*immediate+0.55*val(&n,side,w));}}if score>top{top=score;best=a}}best
}

fn wide_target(s:&State,side:usize,w:&[f64],r:&mut Rng)->[f32;ACTIONS]{
 let own=s.rank(side);let mut foe=s.rank(1-side);foe.truncate(2);let seed=r.0;r.next();
 let norm=if foe.len()==1{1.}else{1.6};
 let mut scores=vec![];for a in own{let mut score=0.;for (j,&b) in foe.iter().enumerate(){let wt=0.6_f64.powi(j as i32)/norm/16.;for k in 0..16u64{
  let sd=mix(seed as u64^((k+1)*0x9e3779b9));let mut n=*s;n.step(if side==0{[a,b]}else{[b,a]},&mut Rng(sd));let v=val(&n,side,w);
  if n.winner.is_none(){let acts=[n.quick(0),n.quick(1)];n.step(acts,&mut Rng(sd^0x84351));}score+=wt*(0.45*v+0.55*val(&n,side,w));
 }}scores.push((code(a),score));}
 let mut best=scores[0];for &x in &scores{if x.1>best.1{best=x}}
 let mut p=[0.;ACTIONS];let z=scores.iter().map(|x|((x.1-best.1)/0.08).exp()).sum::<f64>();
 for (i,v) in scores{p[i]=(0.25*((v-best.1)/0.08).exp()/z)as f32;}p[best.0]+=0.75;p
}
// All legal move/switch pairs; common random seeds reduce comparison noise.
// Matrix values are approximate two-turn rollouts, not proven terminal-game values.
fn payoff(s:&State,side:usize,w:&[f64],r:&mut Rng,samples:u64)->(Vec<Action>,Vec<Action>,Vec<Vec<f64>>){
 let a=s.legal(side);let b=s.legal(1-side);let seed=r.0;r.next();
 let mut m=vec![vec![0.;b.len()];a.len()];
 for (i,&x) in a.iter().enumerate(){for (j,&y) in b.iter().enumerate(){for k in 0..samples{
  let sd=mix(seed as u64^((k+1)*0x9e3779b9));let mut n=*s;n.step(if side==0{[x,y]}else{[y,x]},&mut Rng(sd));let v=val(&n,side,w);
  if n.winner.is_none(){let acts=[n.quick(0),n.quick(1)];n.step(acts,&mut Rng(sd^0x84351));}m[i][j]+=(0.45*v+0.55*val(&n,side,w))/samples as f64;
 }}}
 (a,b,m)
}
fn normalize(v:&[f64])->Vec<f64>{let z=v.iter().sum::<f64>();if z>1e-15{v.iter().map(|x|x/z).collect()}else{vec![1./v.len()as f64;v.len()]}}
fn equilibrium(m:&[Vec<f64>])->(Vec<f64>,Vec<f64>,f64){
 let n=m.len();let k=m[0].len();let mut rx=vec![0.;n];let mut ry=vec![0.;k];let mut sx=vec![0.;n];let mut sy=vec![0.;k];
 for t in 0..256{
  let x=normalize(&rx);let y=normalize(&ry);
  let u:Vec<f64>=(0..n).map(|i|(0..k).map(|j|m[i][j]*y[j]).sum()).collect();
  let v:Vec<f64>=(0..k).map(|j|(0..n).map(|i|m[i][j]*x[i]).sum()).collect();
  let value=(0..n).map(|i|u[i]*x[i]).sum::<f64>();
  for i in 0..n{rx[i]=(rx[i]+u[i]-value).max(0.);if t>=32{sx[i]+=x[i]}}
  for j in 0..k{ry[j]=(ry[j]+value-v[j]).max(0.);if t>=32{sy[j]+=y[j]}}
 }
 let x=normalize(&sx);let y=normalize(&sy);
 let hi=(0..n).map(|i|(0..k).map(|j|m[i][j]*y[j]).sum::<f64>()).fold(f64::NEG_INFINITY,f64::max);
 let lo=(0..k).map(|j|(0..n).map(|i|m[i][j]*x[i]).sum::<f64>()).fold(f64::INFINITY,f64::min);
 (x,y,(hi-lo).max(0.))
}
fn matrix_policy(s:&State,side:usize,w:&[f64],r:&mut Rng,net:Option<&Net>)->[f32;ACTIONS]{
 let legal=mask(s,side);if legal.iter().filter(|&&v|v).count()==1{return std::array::from_fn(|i|legal[i]as u8 as f32)}
 let (a,b,mut m)=payoff(s,side,w,r,8);
 // A small learned opponent prior, but still optimize against all legal responses.
 if let Some(net)=net{let (_,p,_)=net.forward(&input(s,1-side),&mask(s,1-side));for row in &mut m{
   let pred=row.iter().zip(&b).map(|(v,act)|v*p[code(*act)]as f64).sum::<f64>();for v in row{*v=0.85 * *v+0.15*pred;}
 }}
 let (x,_,_)=equilibrium(&m);let mut p=[0.;ACTIONS];for (act,v) in a.into_iter().zip(x){p[code(act)]=v as f32}p
}
#[derive(Clone,Copy)]enum Policy<'a>{Quick,Weak,Wide,Net(&'a Net,bool),Matrix(Option<&'a Net>)}
fn select(s:&State,side:usize,pol:Policy,w:&[f64],r:&mut Rng)->Action{
 match pol{Policy::Quick=>s.quick(side),Policy::Weak=>{if r.next()<0.25{let a=s.legal(side);a[r.index(a.len())]}else{s.quick(side)}},
 Policy::Wide=>wide(s,side,w,r),
 Policy::Net(n,g)=>{let m=mask(s,side);let (_,p,_)=n.forward(&input(s,side),&m);decode(pick(&p,&m,r,g))},
 Policy::Matrix(n)=>{let m=mask(s,side);let p=matrix_policy(s,side,w,r,n);decode(pick(&p,&m,r,false))}}
}
struct Sample{x:Vec<f32>,legal:[bool;ACTIONS],target:[f32;ACTIONS],side:usize}
fn collect(net:&Net,w:&[f64],seed:u64,phase:usize)->(Vec<Sample>,Option<usize>){
 let mut s=State::new(TEAM,TEAM);let mut r=rng(seed^0xe124);let mut q=[rng(seed^0xb791),rng(seed^0x9381)];let mut trace=Vec::new();
 for _ in 0..LIMIT{if s.winner.is_some(){break}let mut acts=[Action::Move(0);2];for p in 0..2{
  let x=input(&s,p);let legal=mask(&s,p);
  let target=if phase>=3{matrix_policy(&s,p,w,&mut q[p],Some(net))}else{wide_target(&s,p,w,&mut q[p])};
  let u=q[p].next();
  // DAgger: label states visited by the learner, not just expert trajectories.
  let act=if u<0.05{let a=s.legal(p);a[q[p].index(a.len())]}else if phase>=2&&u<0.40{let (_,probs,_)=net.forward(&x,&legal);decode(pick(&probs,&legal,&mut q[p],false))}else{decode(pick(&target,&legal,&mut q[p],phase<3&&u>0.20))};
  assert!(legal[code(act)]);acts[p]=act;trace.push(Sample{x,legal,target,side:p});
 }s.step(acts,&mut r);}
 (trace,s.winner)
}
fn train(net:&mut Net,w:&[f64],start:u64,games:u64,workers:usize,phase:usize,adam:&mut Adam){
 let clock=Instant::now();let dim=net.params.len();let mut done=0u64;let mut draws=0;let mut positions=0u64;
 while done<games{let count=(BATCH as u64).min(games-done);let results=std::thread::scope(|scope|{let snapshot:&Net=net;let mut tasks=vec![];for k in 0..workers{tasks.push(scope.spawn(move||{let mut g=vec![0.;dim];let mut n=0u64;let mut d=0u64;
  for j in (k as u64..count).step_by(workers){let seed=0xefd0_0000_0000u64+start+done+j;let (trace,winner)=collect(snapshot,w,seed,phase);d+=winner.is_none()as u64;
   for e in trace{let target=match winner{Some(v) if v==e.side=>1.,Some(_)=>-1.,None=>0.};snapshot.grad(&e.x,&e.legal,&e.target,target,&mut g);n+=1;}
  }(g,n,d)}))}tasks.into_iter().map(|t|t.join().unwrap()).collect::<Vec<_>>()});
  let n=results.iter().map(|x|x.1).sum::<u64>().max(1);positions+=n;draws+=results.iter().map(|x|x.2).sum::<u64>();let mut g=vec![0.;dim];for row in results{for (dst,v) in g.iter_mut().zip(row.0){*dst+=v/n as f32}}adam.apply(net,&g,0.001);done+=count;
  if done==games||done%1000<count{println!("EXPERT_TRAIN phase {} games {}/{} total {} positions {} draws {} games_per_sec {:.2}",phase,done,games,start+done,positions,draws,done as f64/clock.elapsed().as_secs_f64());}
 }
}
#[derive(Serialize)]struct ResultRow{generation:usize,policy:String,opponent:String,games:u64,wins:u64,draws:u64,turns:u64,games_per_sec:f64}
fn evaluate(ours:Policy,opp:Policy,name:&str,foe:&str,gen:usize,n:u64,workers:usize,w:&[f64],eval_seed:u64)->ResultRow{
 let start=Instant::now();let rs=std::thread::scope(|scope|{let mut jobs=vec![];for k in 0..workers{jobs.push(scope.spawn(move||{let mut wins=0;let mut draws=0;let mut turns=0;for i in (k as u64..n).step_by(workers){let seed=eval_seed+i/2;let side=(i%2)as usize;let mut s=State::new(TEAM,TEAM);let mut r=rng(seed^0x134);let mut q=[rng(seed^0x831),rng(seed^0x394)];let mut t=0;
 while t<LIMIT&&s.winner.is_none(){let a=std::array::from_fn(|p|select(&s,p,if p==side{ours}else{opp},w,&mut q[p]));s.step(a,&mut r);t+=1}turns+=t as u64;wins+=(s.winner==Some(side))as u64;draws+=s.winner.is_none()as u64;
 }(wins,draws,turns)}))}jobs.into_iter().map(|t|t.join().unwrap()).collect::<Vec<_>>()});
 let row=ResultRow{generation:gen,policy:name.into(),opponent:foe.into(),games:n,wins:rs.iter().map(|x|x.0).sum(),draws:rs.iter().map(|x|x.1).sum(),turns:rs.iter().map(|x|x.2).sum(),games_per_sec:n as f64/start.elapsed().as_secs_f64()};
 println!("EXPERT_EVAL gen {} policy {} foe {} games {} wins {} draws {} score {:.5} mean_turns {:.2} games_per_sec {:.2}",gen,name,foe,n,row.wins,row.draws,(row.wins as f64+0.5*row.draws as f64)/n as f64,row.turns as f64/n as f64,row.games_per_sec);row
}
fn main(){
 let args:Vec<_>=std::env::args().collect();let path=Path::new(&args[1]);let workers:usize=args[2].parse().unwrap();let smoke=args.get(3).map(|s|s=="smoke").unwrap_or(false);
 let eval=if smoke{12}else{4000};let side_eval=if smoke{12}else{2000};let milestones:Vec<u64>=if smoke{vec![24000,24008,24016]}else{vec![24000,50000,75000,100000]};
 let json:serde_json::Value=serde_json::from_slice(&fs::read("analysis/sample-search-league-gen24.json").unwrap()).unwrap();let p=json["pool"].as_array().unwrap().iter().find(|p|p["name"]=="wide2x16").unwrap();let w:Vec<f64>=serde_json::from_value(p["weights"].clone()).unwrap();assert_eq!(w.len(),FEATURES);
 let old:Net=serde_json::from_slice(&fs::read("analysis/mirror-actor-critic-model-gen-4.json").unwrap()).unwrap();
 let start:Net=serde_json::from_slice(&fs::read("analysis/mirror-expert-model-gen-3.json").unwrap()).unwrap();
 let s=State::new(TEAM,TEAM);let mut net=start.clone();assert_eq!(net.dim,input(&s,0).len());assert_eq!(net.hidden,H);assert_eq!(net.params.len(),H*(net.dim+1)+OUT*(H+1));assert!(net.params.iter().all(|v|v.is_finite()));
 // Optimizer moments were not in the original checkpoint. Restart Adam once, then persist it.
 let mut adam=Adam::new(net.params.len());
 fs::create_dir_all(path).unwrap();let mut rows=vec![];let mut openings=vec![];let mut prev=24000;
 let mut best=start.clone();let mut best_games=24000;let mut best_score=f64::NEG_INFINITY;
 let m=mask(&s,0);
 for total in milestones{
  if total>prev{train(&mut net,&w,prev,total-prev,workers,3,&mut adam)}
  fs::write(path.join(format!("expert-{total}.json")),serde_json::to_vec(&net).unwrap()).unwrap();
  fs::write(path.join(format!("adam-{total}.json")),serde_json::to_vec(&adam).unwrap()).unwrap();
  let (_,p,v)=net.forward(&input(&s,0),&m);openings.push(serde_json::json!({"train_games":total,"policy":p,"value":v}));
  let row=evaluate(Policy::Net(&net,true),Policy::Wide,"expert-greedy","wide2x16",total as usize,eval,workers,&w,0xee72_0000_0000);
  let score=(row.wins as f64+0.5*row.draws as f64)/row.games as f64;
  if score>best_score{best=net.clone();best_games=total;best_score=score}
  rows.push(row);
  for (pol,name,opp,foe) in [
   (Policy::Net(&net,false),"expert-sampled",Policy::Wide,"wide2x16"),
   (Policy::Net(&net,true),"expert-greedy",Policy::Net(&old,true),"actor-critic"),
   (Policy::Net(&net,true),"expert-greedy",Policy::Net(&start,true),"expert-24k"),
   (Policy::Net(&net,true),"expert-greedy",Policy::Quick,"quick"),
   (Policy::Net(&net,true),"expert-greedy",Policy::Weak,"weak"),
  ]{rows.push(evaluate(pol,opp,name,foe,total as usize,side_eval,workers,&w,0xee72_0000_0000));}
  prev=total;
  fs::write(path.join("results.json"),serde_json::to_vec(&serde_json::json!({"schema":"mirror-expert-continue-v1","engine_reference":json["engine"],"base_schema":json["schema"],"team":TEAM,"dim":net.dim,"hidden":H,"actions":ACTIONS,"weights":w,"train_games":total,"start_games":24000,"adam_reset_at_start":true,"phase":3,"turn_limit":LIMIT,"opening_policies":openings,"best_games":best_games,"best_selection_score":best_score,"results":rows})).unwrap()).unwrap();
 }
 // Independent confirmation after checkpoint selection. Paired side-swapped seeds.
 let confirm=if smoke{12}else{6000};
 let confirmation=[
  evaluate(Policy::Net(&start,true),Policy::Wide,"expert-24k-confirm","wide2x16",24000,confirm,workers,&w,0xee73_0000_0000),
  evaluate(Policy::Net(&best,true),Policy::Wide,"expert-best-confirm","wide2x16",best_games as usize,confirm,workers,&w,0xee73_0000_0000),
  evaluate(Policy::Net(&net,true),Policy::Wide,"expert-final-confirm","wide2x16",prev as usize,confirm,workers,&w,0xee73_0000_0000),
 ];
 fs::write(path.join("best.json"),serde_json::to_vec(&best).unwrap()).unwrap();
 fs::write(path.join("confirmation.json"),serde_json::to_vec(&confirmation).unwrap()).unwrap();
}
#[derive(Serialize,Deserialize)]struct Adam{m:Vec<f32>,v:Vec<f32>,t:i32}
impl Adam{fn new(n:usize)->Self{Self{m:vec![0.;n],v:vec![0.;n],t:0}}
fn apply(&mut self,net:&mut Net,g:&[f32],lr:f32){self.t+=1;let c1=1.-0.9_f32.powi(self.t);let c2=1.-0.999_f32.powi(self.t);for i in 0..g.len(){let x=g[i].clamp(-1.,1.)-0.00001*net.params[i];self.m[i]=0.9*self.m[i]+0.1*x;self.v[i]=0.999*self.v[i]+0.001*x*x;net.params[i]=(net.params[i]+lr*(self.m[i]/c1)/((self.v[i]/c2).sqrt()+1e-8)).clamp(-8.,8.);assert!(net.params[i].is_finite())}}}
