// Roster-wide expert iteration with targeted defensive curriculum and adaptive neural lookahead.
// Independent held-out evaluation seeds; no production assets or game changes.
use manosaba_selfplay::{Action,Rng,State,FEATURES,predict};
use serde::{Serialize,Deserialize};
use std::{fs,path::Path,time::Instant};
const DEF:[usize;4]=[6,7,8,11]; // Anan, Miria, Noa, Coco.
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

fn random_team(r:&mut Rng)->[usize;3]{let mut ids:[usize;13]=std::array::from_fn(|i|i);for i in (1..13).rev(){ids.swap(i,r.index(i+1))}[ids[0],ids[1],ids[2]]}
fn defensive_team(r:&mut Rng,coco:bool)->[usize;3]{
 let mut t=if coco{vec![11]}else{let a=DEF[r.index(DEF.len())];let b:Vec<_>=DEF.iter().copied().filter(|&x|x!=a).collect();vec![a,b[r.index(b.len())]]};
 while t.len()<3{let x=r.index(13);if !t.contains(&x){t.push(x)}}
 if !coco{for i in (1..3).rev(){t.swap(i,r.index(i+1))}}[t[0],t[1],t[2]]
}
fn setup(seed:u64,condition:usize,side:usize)->State{
 let mut r=rng(seed^0xabc123);let own=random_team(&mut r);let foe=if condition==0{random_team(&mut r)}else{defensive_team(&mut r,condition==2)};
 if side==0{State::new(own,foe)}else{State::new(foe,own)}
}
fn stall(s:&State,side:usize)->Action{
 let a=s.a(side);let d=s.a(1-side);let mut best=s.quick(side);let mut v=0.;
 for x in s.legal(side){if let Action::Move(i)=x{if i<0{continue}let m=&a.c().moves[i as usize];let hp=a.hp as f64/a.max()as f64;
  let z=if (m.recover||m.rest)&&hp<0.55{2.0}
   else if m.clairvoyance&&a.streak==0&&a.evasion<6{1.8}
   else if m.protect&&a.streak==0&&d.status==4{1.6}
   else if m.toxic&&d.status==0{1.5}
   else if m.substitute&&a.sub==0&&hp>0.50{1.2}
   else if m.calm_mind&&a.stages[3]<4&&hp>0.6{1.1}
   else{0.};if z>v{v=z;best=x}
 }}best
}
fn danger(s:&State)->bool{
 (0..2).any(|p|{let c=s.a(p);c.hp>0&&(DEF.contains(&c.id)||c.id==10||c.sub>0||c.evasion>0||c.stages[1..].iter().any(|&x|x>=2)||c.toxic>0)})
}
fn neural_scores(s:&State,side:usize,w:&[f64],net:&Net,r:&mut Rng,adaptive:bool,samples:u64)->Vec<(usize,f64)>{
 let own=s.rank(side);if own.len()==1{return vec![(code(own[0]),0.)]}
 let p=probs(s,1-side,net);let ranks=s.rank(1-side);let mut foe=ranks.clone();foe.sort_by(|a,b|p[code(*b)].total_cmp(&p[code(*a)]));
 let mut candidates=vec![foe[0]];if code(ranks[0])!=code(foe[0]){candidates.push(ranks[0])}else if foe.len()>1{candidates.push(foe[1])}
 let risky=danger(s);if risky{let st=stall(s,1-side);if !candidates.iter().any(|x|code(*x)==code(st)){candidates.push(st)}}
 let norm=candidates.iter().map(|x|p[code(*x)]as f64+0.15).sum::<f64>();
 let seed=r.0;r.next();let depth=if adaptive&&risky{3}else{1};
 own.into_iter().map(|a|{
  let mut score=0.;for &b in &candidates{
   let wt=(p[code(b)]as f64+0.15)/norm;
   for k in 0..samples{
    let mut sim=Rng(mix(seed as u64^((k+1)*0x9e3779b9)));let mut n=*s;n.step(if side==0{[a,b]}else{[b,a]},&mut sim);
    let immediate=leaf(&n,side,w,net,1.);
    if depth==1{score+=wt*immediate/samples as f64;continue}
    for _ in 1..depth{if n.winner.is_some(){break}let acts=std::array::from_fn(|j|if j!=side&&k%2==1{stall(&n,j)}else{netact(&n,j,net)});n.step(acts,&mut sim);}
    score+=wt*(0.35*immediate+0.65*leaf(&n,side,w,net,1.))/samples as f64;
   }
  }(code(a),score)
 }).collect()
}
fn target(scores:&[(usize,f64)])->[f32;ACTIONS]{
 let mut best=scores[0];for &x in scores{if x.1>best.1{best=x}}
 let z=scores.iter().map(|x|((x.1-best.1)/0.08).exp()).sum::<f64>();let mut p=[0.;ACTIONS];for &(i,v) in scores{p[i]=(0.25*((v-best.1)/0.08).exp()/z)as f32}p[best.0]+=0.75;p
}
#[derive(Clone,Copy)]enum Policy<'a>{Quick,Weak,Wide,Stall,Net(&'a Net),Search(&'a Net,bool)}
fn select(s:&State,side:usize,p:Policy,w:&[f64],r:&mut Rng)->Action{
 match p{Policy::Quick=>s.quick(side),Policy::Weak=>{if r.next()<0.25{let a=s.legal(side);a[r.index(a.len())]}else{s.quick(side)}},
 Policy::Wide=>wide(s,side,w,r),Policy::Stall=>stall(s,side),Policy::Net(n)=>netact(s,side,n),
 Policy::Search(n,adaptive)=>{let scores=neural_scores(s,side,w,n,r,adaptive,8);let mut best=scores[0];for x in scores{if x.1>best.1{best=x}}decode(best.0)}}
}
struct Sample{x:Vec<f32>,legal:[bool;ACTIONS],target:[f32;ACTIONS],side:usize}
fn collect(net:&Net,teacher:Option<&Net>,w:&[f64],seed:u64)->(Vec<Sample>,Option<usize>){
 let mut q0=rng(seed^0x9871);let u=q0.next();let cond=if u<0.5{0}else if u<0.8{1}else{2};let side=q0.index(2);let mut s=setup(seed,cond,side);let mut r=rng(seed^0xe124);let mut q=[rng(seed^0xb791),rng(seed^0x9381)];let mut trace=Vec::new();
 for _ in 0..LIMIT{if s.winner.is_some(){break}let mut acts=[Action::Move(0);2];for p in 0..2{
  let x=input(&s,p);let legal=mask(&s,p);
  let label=if let Some(t)=teacher{if q[p].next()<0.4{target(&neural_scores(&s,p,w,t,&mut q[p],false,8))}else{wide_target(&s,p,w,&mut q[p])}}else{wide_target(&s,p,w,&mut q[p])};
  let u=q[p].next();
  let act=if u<0.05{let a=s.legal(p);a[q[p].index(a.len())]}else if u<0.28&&cond>0&&p!=side{stall(&s,p)}else if u<0.55{let (_,probs,_)=net.forward(&x,&legal);decode(pick(&probs,&legal,&mut q[p],false))}else{decode(pick(&label,&legal,&mut q[p],true))};
  assert!(legal[code(act)]);acts[p]=act;trace.push(Sample{x,legal,target:label,side:p});
 }s.step(acts,&mut r);}
 (trace,s.winner)
}
fn train(net:&mut Net,teacher:Option<&Net>,w:&[f64],start:u64,games:u64,workers:usize,adam:&mut Adam){
 let clock=Instant::now();let dim=net.params.len();let mut done=0;let mut draws=0;let mut positions=0;
 while done<games{let count=(BATCH as u64).min(games-done);let results=std::thread::scope(|scope|{let snapshot:&Net=net;let mut tasks=vec![];for k in 0..workers{tasks.push(scope.spawn(move||{let mut g=vec![0.;dim];let mut n=0u64;let mut d=0u64;
  for j in (k as u64..count).step_by(workers){let seed=0xabc9_0000_0000u64+start+done+j;let (trace,winner)=collect(snapshot,teacher,w,seed);d+=winner.is_none()as u64;
   for e in trace{let y=match winner{Some(v) if v==e.side=>1.,Some(_)=>-1.,None=>0.};snapshot.grad(&e.x,&e.legal,&e.target,y,&mut g);n+=1;}
  }(g,n,d)}))}tasks.into_iter().map(|t|t.join().unwrap()).collect::<Vec<_>>()});
  let n=results.iter().map(|x|x.1).sum::<u64>().max(1);positions+=n;draws+=results.iter().map(|x|x.2).sum::<u64>();let mut g=vec![0.;dim];for row in results{for (dst,v) in g.iter_mut().zip(row.0){*dst+=v/n as f32}}adam.apply(net,&g,0.0007);done+=count;
  if done==games||done%1000<count{println!("ROSTER_TRAIN total {} stage_games {}/{} positions {} draws {} games_per_sec {:.2}",start+done,done,games,positions,draws,done as f64/clock.elapsed().as_secs_f64());}
 }
}
#[derive(Serialize)]struct Row{stage:usize,policy:String,opponent:String,condition:usize,games:u64,wins:u64,draws:u64,turns:u64,games_per_sec:f64}
fn eval(ours:Policy,opp:Policy,name:&str,foe:&str,stage:usize,cond:usize,n:u64,workers:usize,w:&[f64],seedbase:u64)->Row{
 let start=Instant::now();let rs=std::thread::scope(|scope|{let mut jobs=vec![];for k in 0..workers{jobs.push(scope.spawn(move||{let mut wins=0;let mut draws=0;let mut turns=0;for i in (k as u64..n).step_by(workers){let seed=seedbase+i/2;let side=(i%2)as usize;let mut s=setup(seed,cond,side);let mut r=rng(seed^0x134);let mut q=[rng(seed^0x831),rng(seed^0x394)];let mut t=0;
 while t<LIMIT&&s.winner.is_none(){let a=std::array::from_fn(|p|select(&s,p,if p==side{ours}else{opp},w,&mut q[p]));s.step(a,&mut r);t+=1}turns+=t as u64;wins+=(s.winner==Some(side))as u64;draws+=s.winner.is_none()as u64;
 }(wins,draws,turns)}))}jobs.into_iter().map(|t|t.join().unwrap()).collect::<Vec<_>>()});
 let row=Row{stage,policy:name.into(),opponent:foe.into(),condition:cond,games:n,wins:rs.iter().map(|x|x.0).sum(),draws:rs.iter().map(|x|x.1).sum(),turns:rs.iter().map(|x|x.2).sum(),games_per_sec:n as f64/start.elapsed().as_secs_f64()};
 println!("ROSTER_EVAL stage {} policy {} foe {} condition {} games {} wins {} draws {} score {:.5} mean_turns {:.2} games_per_sec {:.2}",stage,name,foe,cond,n,row.wins,row.draws,(row.wins as f64+0.5*row.draws as f64)/n as f64,row.turns as f64/n as f64,row.games_per_sec);row
}
fn main(){
 let args:Vec<_>=std::env::args().collect();let path=Path::new(&args[1]);let workers:usize=args[2].parse().unwrap();let smoke=args.get(3).map(|x|x=="smoke").unwrap_or(false);let per=if smoke{16}else{20000};let extra=if smoke{16}else{10000};let n=if smoke{12}else{1000};let confirm=if smoke{12}else{2000};
 let json:serde_json::Value=serde_json::from_slice(&fs::read("analysis/sample-search-league-gen24.json").unwrap()).unwrap();let w:Vec<f64>=serde_json::from_value(json["pool"].as_array().unwrap().iter().find(|p|p["name"]=="wide2x16").unwrap()["weights"].clone()).unwrap();assert_eq!(w.len(),FEATURES);
 let seed:Net=serde_json::from_slice(&fs::read("analysis/mirror-expert-model-75k.json").unwrap()).unwrap();let mut net=seed.clone();let mut adam=Adam::new(net.params.len());assert_eq!(net.dim,376);
 fs::create_dir_all(path).unwrap();let mut rows=vec![];let mut best=seed.clone();let mut beststage=0;let mut bestmode=0;let mut bestscore=f64::NEG_INFINITY;let mut frozen:Option<Net>=None;
 for stage in 0..=2{
  if stage==1{train(&mut net,None,&w,0,per,workers,&mut adam);frozen=Some(net.clone())}
  if stage==2{train(&mut net,frozen.as_ref(),&w,per,extra,workers,&mut adam)}
  if stage>0{fs::write(path.join(format!("model-stage-{stage}.json")),serde_json::to_vec(&net).unwrap()).unwrap();fs::write(path.join(format!("adam-stage-{stage}.json")),serde_json::to_vec(&adam).unwrap()).unwrap();}
  for (mode,name) in [(0,"greedy"),(1,"neural-1turn"),(2,"adaptive-3turn")]{
   let pol=if mode==0{Policy::Net(&net)}else{Policy::Search(&net,mode==2)};let mut sum=0.;
   for cond in 0..3{
    let row=eval(pol,Policy::Wide,name,"wide2x16",stage,cond,n,workers,&w,0xbc01_0000_0000);sum+=(row.wins as f64+0.5*row.draws as f64)/row.games as f64;rows.push(row);
    if cond>0{rows.push(eval(pol,Policy::Stall,name,"stall",stage,cond,n,workers,&w,0xbc01_0000_0000));}
   }
   if sum/3.>bestscore{bestscore=sum/3.;beststage=stage;bestmode=mode;best=net.clone()}
  }
  fs::write(path.join("results.json"),serde_json::to_vec(&serde_json::json!({"schema":"roster-neural-curriculum-v1","engine_reference":json["engine"],"base_schema":json["schema"],"seed_training_games":75000,"roster_training_games":if stage==0{0}else if stage==1{per}else{per+extra},"conditions":["random","defensive-team","coco-lead"],"curriculum":[0.5,0.3,0.2],"dim":net.dim,"hidden":H,"actions":ACTIONS,"weights":w,"stage":stage,"best_stage":beststage,"best_mode":bestmode,"best_score":bestscore,"results":rows})).unwrap()).unwrap();
 }
 let p=if bestmode==0{Policy::Net(&best)}else{Policy::Search(&best,bestmode==2)};let mut rows2=vec![];
 for cond in 0..3{rows2.push(eval(p,Policy::Wide,"best","wide2x16",beststage,cond,confirm,workers,&w,0xbc02_0000_0000));rows2.push(eval(Policy::Net(&seed),Policy::Wide,"mirror-seed","wide2x16",0,cond,confirm,workers,&w,0xbc02_0000_0000));if cond>0{rows2.push(eval(p,Policy::Stall,"best","stall",beststage,cond,confirm,workers,&w,0xbc02_0000_0000));rows2.push(eval(Policy::Wide,Policy::Stall,"wide2x16","stall",0,cond,confirm,workers,&w,0xbc02_0000_0000));}}
 fs::write(path.join("best.json"),serde_json::to_vec(&best).unwrap()).unwrap();fs::write(path.join("confirmation.json"),serde_json::to_vec(&rows2).unwrap()).unwrap();
}
#[derive(Serialize,Deserialize)]struct Adam{m:Vec<f32>,v:Vec<f32>,t:i32}
impl Adam{fn new(n:usize)->Self{Self{m:vec![0.;n],v:vec![0.;n],t:0}}
fn apply(&mut self,net:&mut Net,g:&[f32],lr:f32){self.t+=1;let c1=1.-0.9_f32.powi(self.t);let c2=1.-0.999_f32.powi(self.t);for i in 0..g.len(){let x=g[i].clamp(-1.,1.)-0.00001*net.params[i];self.m[i]=0.9*self.m[i]+0.1*x;self.v[i]=0.999*self.v[i]+0.001*x*x;net.params[i]=(net.params[i]+lr*(self.m[i]/c1)/((self.v[i]/c2).sqrt()+1e-8)).clamp(-8.,8.);assert!(net.params[i].is_finite())}}}
