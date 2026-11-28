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


#[derive(Clone,Copy)]
struct Config{samples:u64,depth:usize,leaf:f64,mixed:bool,prune:usize}
fn probs(s:&State,side:usize,n:&Net)->[f32;ACTIONS]{n.forward(&input(s,side),&mask(s,side)).1}
fn netact(s:&State,side:usize,n:&Net)->Action{
 let p=probs(s,side,n);let m=mask(s,side);decode(pick(&p,&m,&mut Rng(1),true))
}
fn leaf(s:&State,side:usize,w:&[f64],n:&Net,mix:f64)->f64{
 if s.winner.is_some(){return val(s,side,w)}
 let linear=val(s,side,w);if mix==0.{return linear}
 let (_,_,a)=n.forward(&input(s,side),&mask(s,side));let (_,_,b)=n.forward(&input(s,1-side),&mask(s,1-side));
 (1.-mix)*linear+mix*(a as f64-b as f64)*0.5
}
fn hybrid(s:&State,side:usize,w:&[f64],net:&Net,r:&mut Rng,c:Config)->Action{
 let mut own=s.rank(side);if own.len()==1{return own[0]}
 // Retain all own legal actions unless explicitly testing the cheaper pruned search.
 if c.prune>0{
  let p=probs(s,side,net);let quick=own[0];own.sort_by(|a,b|p[code(*b)].total_cmp(&p[code(*a)]));own.truncate(c.prune);
  if !own.iter().any(|a|code(*a)==code(quick)){own.push(quick)}
 }
 let ranks=s.rank(1-side);let p=probs(s,1-side,net);let mut foe=ranks.clone();foe.sort_by(|a,b|p[code(*b)].total_cmp(&p[code(*a)]));
 let mut candidates=vec![foe[0]];let quick=ranks[0];
 if code(quick)!=code(foe[0]){candidates.push(quick)}else if foe.len()>1{candidates.push(foe[1])}
 let norm=candidates.iter().map(|a|p[code(*a)]as f64+0.15).sum::<f64>();
 let seed=r.0;r.next();let mut best=own[0];let mut bestv=f64::NEG_INFINITY;
 for a in own{let mut combined=0.;let mut worst=f64::INFINITY;
  for &b in &candidates{let wt=(p[code(b)]as f64+0.15)/norm;let mut total=0.;
   for k in 0..c.samples{
    let mut sim=Rng(mix(seed as u64^((k+1)*0x9e3779b9)));let mut n=*s;
    n.step(if side==0{[a,b]}else{[b,a]},&mut sim);
    let mut t=1;
    while n.winner.is_none()&&t<c.depth&&t<LIMIT{
     let acts=std::array::from_fn(|j|if c.mixed&&j!=side&&k%2==1{n.quick(j)}else{netact(&n,j,net)});
     n.step(acts,&mut sim);t+=1;
    }
    let v=if n.winner.is_some(){val(&n,side,w)}else if c.depth>=LIMIT{0.}else{leaf(&n,side,w,net,c.leaf)};
    total+=v/c.samples as f64;
   }
   combined+=wt*total;worst=worst.min(total);
  }
  let score=if c.mixed{0.80*combined+0.20*worst}else{combined};
  if score>bestv{bestv=score;best=a}
 }best
}
#[derive(Clone,Copy)]enum Policy<'a>{Quick,Weak,Wide,Net(&'a Net,bool),Hybrid(&'a Net,Config)}
fn select(s:&State,side:usize,pol:Policy,w:&[f64],r:&mut Rng)->Action{
 match pol{Policy::Quick=>s.quick(side),Policy::Weak=>{if r.next()<0.25{let a=s.legal(side);a[r.index(a.len())]}else{s.quick(side)}},
 Policy::Wide=>wide(s,side,w,r),Policy::Net(n,g)=>{let m=mask(s,side);let (_,p,_)=n.forward(&input(s,side),&m);decode(pick(&p,&m,r,g))},
 Policy::Hybrid(n,c)=>hybrid(s,side,w,n,r,c)}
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
 let args:Vec<_>=std::env::args().collect();let path=Path::new(&args[1]);let workers:usize=args[2].parse().unwrap();let smoke=args.get(3).map(|s|s=="smoke").unwrap_or(false);let n=if smoke{12}else{2000};let confirm=if smoke{12}else{6000};
 let data:serde_json::Value=serde_json::from_slice(&fs::read("analysis/sample-search-league-gen24.json").unwrap()).unwrap();let p=data["pool"].as_array().unwrap().iter().find(|p|p["name"]=="wide2x16").unwrap();let w:Vec<f64>=serde_json::from_value(p["weights"].clone()).unwrap();assert_eq!(w.len(),FEATURES);
 let net:Net=serde_json::from_slice(&fs::read("analysis/mirror-expert-model-75k.json").unwrap()).unwrap();let s=State::new(TEAM,TEAM);assert_eq!(net.dim,input(&s,0).len());assert_eq!(net.hidden,H);assert_eq!(net.params.len(),H*(net.dim+1)+OUT*(H+1));assert!(net.params.iter().all(|v|v.is_finite()));
 fs::create_dir_all(path).unwrap();
 let configs=[
 ("linear-2turn", Config{samples:8,depth:2,leaf:0.,mixed:false,prune:0}),
 ("neural-1turn", Config{samples:8,depth:1,leaf:1.,mixed:false,prune:0}),
 ("blend-2turn", Config{samples:8,depth:2,leaf:0.5,mixed:false,prune:0}),
 ("terminal-8", Config{samples:8,depth:LIMIT,leaf:0.,mixed:false,prune:0}),
 ("terminal-16-mixed", Config{samples:16,depth:LIMIT,leaf:0.,mixed:true,prune:0}),
 ("terminal-16-pruned", Config{samples:16,depth:LIMIT,leaf:0.,mixed:true,prune:2}),
 ];
 let mut rows=vec![];let mut best:Option<Config>=None;let mut bestname="expert-75k";let mut bestscore=f64::NEG_INFINITY;
 for (name,pol) in std::iter::once(("expert-75k",Policy::Net(&net,true))).chain(configs.iter().map(|(name,c)|(*name,Policy::Hybrid(&net,*c)))){
  let row=evaluate(pol,Policy::Wide,name,"wide2x16",75000,n,workers,&w,0xee74_0000_0000);let score=(row.wins as f64+0.5*row.draws as f64)/row.games as f64;
  if score>bestscore{bestscore=score;bestname=name;best=match pol{Policy::Hybrid(_,c)=>Some(c),_=>None};}
  rows.push(row);
  for (opp,foe) in [(Policy::Net(&net,true),"expert-75k"),(Policy::Quick,"quick"),(Policy::Weak,"weak")]{rows.push(evaluate(pol,opp,name,foe,75000,n,workers,&w,0xee74_0000_0000));}
  fs::write(path.join("results.json"),serde_json::to_vec(&serde_json::json!({"schema":"mirror-hybrid-rollout-v1","engine_reference":data["engine"],"base_schema":data["schema"],"team":TEAM,"model_train_games":75000,"dim":net.dim,"hidden":H,"actions":ACTIONS,"weights":w,"turn_limit":LIMIT,"best_policy":bestname,"best_selection_score":bestscore,"configurations":configs.iter().map(|(name,c)|serde_json::json!({"name":name,"samples":c.samples,"depth":c.depth,"leaf":c.leaf,"mixed":c.mixed,"prune":c.prune})).collect::<Vec<_>>(),"results":rows})).unwrap()).unwrap();
 }
 let selected=match best{Some(c)=>Policy::Hybrid(&net,c),None=>Policy::Net(&net,true)};
 let confirmation=[
 evaluate(Policy::Net(&net,true),Policy::Wide,"expert-75k-confirm","wide2x16",75000,confirm,workers,&w,0xee75_0000_0000),
 evaluate(selected,Policy::Wide,bestname,"wide2x16",75000,confirm,workers,&w,0xee75_0000_0000),
 evaluate(selected,Policy::Net(&net,true),bestname,"expert-75k",75000,confirm,workers,&w,0xee75_0000_0000),
 ];
 fs::write(path.join("confirmation.json"),serde_json::to_vec(&confirmation).unwrap()).unwrap();
}
