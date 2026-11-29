// Relearn 503 evaluation weights under the updated rules with mixed-search self-play.
// Independent held-out evaluation seeds; no production assets or game changes.
use manosaba_selfplay::{Action,Rng,State,FEATURES,predict};
use serde::{Serialize,Deserialize};
use std::{fs,path::Path,time::Instant};
const DEF:[usize;4]=[6,7,8,11]; // Anan, Miria, Noa, Coco.
const ACTIONS:usize=8; // move 0..3, switch 0..2, struggle
const LIMIT:usize=120;
fn mix(mut x:u64)->u32{x=x.wrapping_add(0x9e3779b97f4a7c15);x=(x^(x>>30)).wrapping_mul(0xbf58476d1ce4e5b9);x=(x^(x>>27)).wrapping_mul(0x94d049bb133111eb);(x^(x>>31))as u32}
fn rng(x:u64)->Rng{Rng(mix(x))}
fn code(a:Action)->usize{match a{Action::Move(i) if i>=0=>i as usize,Action::Move(_)=>7,Action::Switch(i)=>4+i}}
fn mask(s:&State,side:usize)->[bool;ACTIONS]{let mut m=[false;ACTIONS];for a in s.legal(side){m[code(a)]=true;}m}
fn decode(i:usize)->Action{match i{0..=3=>Action::Move(i as i32),4..=6=>Action::Switch(i-4),_=>Action::Move(-1)}}
fn val(s:&State,side:usize,w:&[f64])->f64{let v=match s.winner{Some(0)=>1.,Some(1)=>-1.,None=>predict(&s.features(),w),_=>0.};if side==0{v}else{-v}}
fn wide(s:&State,side:usize,w:&[f64],r:&mut Rng)->Action{
 let own=s.rank(side);if own.len()<=1{return own[0]}let mut foe=s.rank(1-side);foe.truncate(2);let seed=r.0;r.next();let norm=if foe.len()==1{1.}else{1.6};
 let mut best=own[0];let mut top=f64::NEG_INFINITY;for a in own{let mut score=0.;for (j,&b) in foe.iter().enumerate(){let wt=0.6_f64.powi(j as i32)/norm/16.;for k in 0..16u64{let sd=mix(seed as u64^((k+1)*0x9e3779b9));let mut n=*s;n.step(if side==0{[a,b]}else{[b,a]},&mut Rng(sd));let immediate=val(&n,side,w);if n.winner.is_none(){let acts=[n.quick(0),n.quick(1)];n.step(acts,&mut Rng(sd^0x84351));}score+=wt*(0.45*immediate+0.55*val(&n,side,w));}}if score>top{top=score;best=a}}best
}

fn random_team(r:&mut Rng)->[usize;3]{let mut ids:[usize;13]=std::array::from_fn(|i|i);for i in (1..13).rev(){ids.swap(i,r.index(i+1))}[ids[0],ids[1],ids[2]]}
fn defensive_team(r:&mut Rng,coco:bool)->[usize;3]{
 let mut t=if coco{vec![11]}else{let a=DEF[r.index(DEF.len())];let b:Vec<_>=DEF.iter().copied().filter(|&x|x!=a).collect();vec![a,b[r.index(b.len())]]};
 while t.len()<3{let x=r.index(13);if !t.contains(&x){t.push(x)}}
 if !coco{for i in (1..3).rev(){t.swap(i,r.index(i+1))}}[t[0],t[1],t[2]]
}
fn setup(seed:u64,condition:usize,side:usize)->State{
 let mut r=rng(seed^0xabc123);let own=if condition==3{defensive_team(&mut r,true)}else{random_team(&mut r)};let foe=if condition==3{own}else if condition==0{random_team(&mut r)}else{defensive_team(&mut r,condition==2)};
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

fn danger(s:&State)->bool{(0..2).any(|p|{let a=s.a(p);a.hp>0&&(DEF.contains(&a.id)||a.id==10||a.sub>0||a.evasion>0||a.stages[1..].iter().any(|&x|x>=2)||a.toxic>0)})}
#[derive(Clone,Copy,Serialize)]struct Config{prior:f64,samples:u64,sampled:bool,adaptive_depth:bool,adaptive_samples:bool,adaptive_prior:bool,tie_mix:bool,refine:u64,threshold:f64}
fn distribution(s:&State,side:usize,w:&[f64],r:&mut Rng,mut c:Config)->([f64;ACTIONS],Vec<(usize,f64)>,u64){
 let risky=danger(s);if risky&&c.adaptive_samples{c.samples*=2}if risky&&c.adaptive_prior{c.prior=0.25}
 let ours=s.rank(side);let foes=s.rank(1-side);let n=ours.len();let m=foes.len();let mut out=[0.;ACTIONS];
 if n==1{out[code(ours[0])]=1.;return (out,vec![(code(ours[0]),0.)],0)}
 let seed=r.0;r.next();let mut payoff=[[0.;ACTIONS];ACTIONS];
 for (i,&a) in ours.iter().enumerate(){for (j,&b) in foes.iter().enumerate(){for k in 0..c.samples{
  let sd=mix(seed as u64^((k+1)*0x9e3779b9));let mut next=*s;next.step(if side==0{[a,b]}else{[b,a]},&mut Rng(sd));let immediate=val(&next,side,w);
  if next.winner.is_none(){let acts=[next.quick(0),next.quick(1)];next.step(acts,&mut Rng(sd^0x84351));}
  let second=val(&next,side,w);let value=if c.adaptive_depth&&risky{if next.winner.is_none(){let acts=[next.quick(0),next.quick(1)];next.step(acts,&mut Rng(sd^0x471aa));}0.35*immediate+0.35*second+0.30*val(&next,side,w)}else{0.45*immediate+0.55*second};payoff[i][j]+=value/c.samples as f64;
 }}}
 let (mut p,mut expected)=solve(&ours,&foes,payoff,c.prior);
 let mut used=c.samples;
 if c.refine>used{
  let mut sorted=p;sorted.sort_by(|a,b|b.total_cmp(a));
  if sorted[0]-sorted[1]<c.threshold{
   let extra=c.refine;for (i,&a) in ours.iter().enumerate(){for (j,&b) in foes.iter().enumerate(){
    payoff[i][j]*=used as f64;
    for k in used..extra{
     let sd=mix(seed as u64^((k+1)*0x9e3779b9));let mut next=*s;next.step(if side==0{[a,b]}else{[b,a]},&mut Rng(sd));let immediate=val(&next,side,w);
     if next.winner.is_none(){let acts=[next.quick(0),next.quick(1)];next.step(acts,&mut Rng(sd^0x84351));}
     let second=val(&next,side,w);
     let value=if c.adaptive_depth&&risky{if next.winner.is_none(){let acts=[next.quick(0),next.quick(1)];next.step(acts,&mut Rng(sd^0x471aa));}0.35*immediate+0.35*second+0.30*val(&next,side,w)}else{0.45*immediate+0.55*second};
     payoff[i][j]+=value;
    }payoff[i][j]/=extra as f64;
   }}
   used=extra;(p,expected)=solve(&ours,&foes,payoff,c.prior);
  }
 }
 (p,expected,used)
}
fn solve(ours:&[Action],foes:&[Action],mut payoff:[[f64;ACTIONS];ACTIONS],prior:f64)->([f64;ACTIONS],Vec<(usize,f64)>){
 let n=ours.len();let m=foes.len();let mut out=[0.;ACTIONS];
 let mut expected=vec![];for i in 0..n{let mean=if m==1{payoff[i][0]}else{(payoff[i][0]+0.6*payoff[i][1])/1.6};expected.push((code(ours[i]),mean));
  for j in 0..m{payoff[i][j]=(1.-prior)*payoff[i][j]+prior*mean;}
 }
 // Regret matching+ on the approximate simultaneous game. Fixed-size arrays avoid per-iteration allocation.
 let mut rr=[0.;ACTIONS];let mut rc=[0.;ACTIONS];let mut avg=[0.;ACTIONS];
 for t in 0..128{
  let a=normalize(&rr,n);let b=normalize(&rc,m);let mut u=[0.;ACTIONS];let mut v=[0.;ACTIONS];
  for i in 0..n{for j in 0..m{u[i]+=payoff[i][j]*b[j];v[j]+=payoff[i][j]*a[i]}}
  let z=(0..n).map(|i|a[i]*u[i]).sum::<f64>();
  for i in 0..n{rr[i]=(rr[i]+u[i]-z).max(0.);if t>=16{avg[i]+=a[i]}}
  for j in 0..m{rc[j]=(rc[j]+z-v[j]).max(0.)}
 }
 let p=normalize(&avg,n);for i in 0..n{out[code(ours[i])]=p[i]}(out,expected)
}
fn normalize(x:&[f64;ACTIONS],n:usize)->[f64;ACTIONS]{let z=x[..n].iter().sum::<f64>();let mut p=[0.;ACTIONS];for i in 0..n{p[i]=if z>1e-15{x[i]/z}else{1./n as f64}}p}
fn choose(p:&[f64;ACTIONS],sampled:bool,r:&mut Rng)->Action{
 if !sampled{return decode((0..ACTIONS).max_by(|&a,&b|p[a].total_cmp(&p[b])).unwrap())}
 let mut u=r.next();let mut last=0;for i in 0..ACTIONS{if p[i]>0.{last=i;u-=p[i];if u<=0.{return decode(i)}}}decode(last)
}
#[derive(Clone,Copy)]enum Policy{Wide,Stall,Quick,Weak,Mix(Config)}
fn select(s:&State,side:usize,p:Policy,w:&[f64],r:&mut Rng)->(Action,bool,u64){
 match p{Policy::Wide=>(wide(s,side,w,r),false,16),Policy::Stall=>(stall(s,side),false,0),Policy::Quick=>(s.quick(side),false,0),Policy::Weak=>{let a=s.legal(side);(if r.next()<0.25{a[r.index(a.len())]}else{s.quick(side)},false,0)},Policy::Mix(c)=>{let (p,_,used)=distribution(s,side,w,r,c);let mixed=p.iter().filter(|&&v|v>=0.10).count()>=2;let mut scores=p; scores.sort_by(|a,b|b.total_cmp(a));let sampled=c.sampled||(c.tie_mix&&scores[1]>=0.1&&scores[0]-scores[1]<0.1);(choose(&p,sampled,r),mixed,used)}}
}
#[derive(Serialize)]struct Row{policy:String,opponent:String,condition:usize,games:u64,wins:u64,draws:u64,turns:u64,decisions:u64,mixed_opportunities:u64,sample_sum:u64,long_games:u64,max_turns:u64,games_per_sec:f64}
fn eval(ours:Policy,opp:Policy,name:&str,foe:&str,cond:usize,n:u64,workers:usize,w:&[f64],opp_w:&[f64],seedbase:u64)->Row{
 let start=Instant::now();let rs=std::thread::scope(|scope|{let mut jobs=vec![];for k in 0..workers{jobs.push(scope.spawn(move||{let mut wins=0;let mut draws=0;let mut turns=0;let mut mixed=0;let mut samples=0;let mut long=0;let mut maxturn=0;for i in (k as u64..n).step_by(workers){let seed=seedbase+i/2;let side=(i%2)as usize;let mut s=setup(seed,cond,side);let mut r=rng(seed^0x134);let mut q=[rng(seed^0x831),rng(seed^0x394)];let mut t=0;
 while t<LIMIT&&s.winner.is_none(){let mut a=[Action::Move(0);2];for p in 0..2{let (act,m,used)=select(&s,p,if p==side{ours}else{opp},if p==side{w}else{opp_w},&mut q[p]);a[p]=act;if p==side{samples+=used;if m{mixed+=1}}}s.step(a,&mut r);t+=1}turns+=t as u64;long+=(t>=40)as u64;maxturn=maxturn.max(t as u64);wins+=(s.winner==Some(side))as u64;draws+=s.winner.is_none()as u64;
 }(wins,draws,turns,mixed,samples,long,maxturn)}))}jobs.into_iter().map(|t|t.join().unwrap()).collect::<Vec<_>>()});
 let row=Row{policy:name.into(),opponent:foe.into(),condition:cond,games:n,wins:rs.iter().map(|x|x.0).sum(),draws:rs.iter().map(|x|x.1).sum(),turns:rs.iter().map(|x|x.2).sum(),decisions:rs.iter().map(|x|x.2).sum(),mixed_opportunities:rs.iter().map(|x|x.3).sum(),sample_sum:rs.iter().map(|x|x.4).sum(),long_games:rs.iter().map(|x|x.5).sum(),max_turns:rs.iter().map(|x|x.6).max().unwrap_or(0),games_per_sec:n as f64/start.elapsed().as_secs_f64()};
 println!("MIX_EVAL policy {} foe {} condition {} games {} wins {} draws {} score {:.5} mean_turns {:.2} mixed {} decisions {} samples {} long40 {} max_turns {} games_per_sec {:.2}",name,foe,cond,n,row.wins,row.draws,(row.wins as f64+0.5*row.draws as f64)/n as f64,row.turns as f64/n as f64,row.mixed_opportunities,row.decisions,row.sample_sum,row.long_games,row.max_turns,row.games_per_sec);row
}

fn config(prior:f64,samples:u64)->Config{Config{prior,samples,sampled:false,adaptive_depth:false,adaptive_samples:false,adaptive_prior:false,tie_mix:false,refine:0,threshold:0.0}}


#[derive(Clone,Serialize,Deserialize)]struct Adam{m:Vec<f64>,v:Vec<f64>,t:u64}
impl Adam{fn new()->Self{Self{m:vec![0.;FEATURES],v:vec![0.;FEATURES],t:0}}
 fn apply(&mut self,w:&mut[f64],g:&[f64],anchor:&[f64],lr:f64){self.t+=1;let c1=1.-0.9f64.powi(self.t as i32);let c2=1.-0.999f64.powi(self.t as i32);
 for i in 0..FEATURES{let x=(g[i]-0.003*(w[i]-anchor[i])).clamp(-1.,1.);self.m[i]=0.9*self.m[i]+0.1*x;self.v[i]=0.999*self.v[i]+0.001*x*x;w[i]=(w[i]+lr*(self.m[i]/c1)/((self.v[i]/c2).sqrt()+1e-8)).clamp(-8.,8.);assert!(w[i].is_finite());}}
}
fn engine_hash()->String{let mut h=14695981039346656037u64;for b in include_bytes!("../src/lib.rs").iter().chain(include_bytes!("../data.json")){h=(h^*b as u64).wrapping_mul(1099511628211)}format!("rust-{h:016x}")}
fn train(w:&mut[f64],anchor:&[f64],adam:&mut Adam,start:u64,games:u64,workers:usize,lr:f64){
 let clock=Instant::now();let mut done=0u64;let mut positions=0u64;let mut draws=0u64;let cfg=Config{tie_mix:true,..config(0.5,4)};
 while done<games{let count=64u64.min(games-done);
  let rows=std::thread::scope(|scope|{let snapshot:&[f64]=w;let mut tasks=vec![];for worker in 0..workers{tasks.push(scope.spawn(move||{
   let mut grad=[0.;FEATURES];let mut pos=0;let mut draw=0;
   for j in (worker as u64..count).step_by(workers){
    let seed=0xc001_0000_0000u64+start+done+j;let mut set=rng(seed^0x11a);let v=set.next();let cond=if v<0.5{0}else if v<0.8{1}else{2};let side=set.index(2);let mut s=setup(seed,cond,side);let mut random=rng(seed^0x134);let mut q=[rng(seed^0x831),rng(seed^0x394)];let u=set.next();
    // 50% current self-play, 25% fixed champion, 10% simple, 10% weak, 5% defensive.
    let foe=if u<0.75{Policy::Mix(cfg)}else if u<0.85{Policy::Quick}else if u<0.95{Policy::Weak}else{Policy::Stall};
    let mut trace=vec![];
    for t in 0..LIMIT{if s.winner.is_some(){break}if t%2==0{trace.push(s.features())}
     let acts=std::array::from_fn(|p|{let current=p==side||u<0.5;let policy=if current{Policy::Mix(cfg)}else{foe};let weights=if current{snapshot}else{anchor};if current&&q[p].next()<0.08{let a=s.legal(p);a[q[p].index(a.len())]}else{select(&s,p,policy,weights,&mut q[p]).0}});
     s.step(acts,&mut random);
    }
    draw+=s.winner.is_none()as u64;let target=match s.winner{Some(0)=>1.,Some(1)=>-1.,_=>0.};let norm=trace.len().max(1)as f64;
    for f in trace{let e=target-predict(&f,snapshot);for i in 0..FEATURES{grad[i]+=e*f[i]/norm}pos+=1;}
   }(grad,pos,draw)
  }))}tasks.into_iter().map(|x|x.join().unwrap()).collect::<Vec<_>>()});
  let mut g=[0.;FEATURES];for (v,p,d) in rows{positions+=p;draws+=d;for i in 0..FEATURES{g[i]+=v[i]/count as f64}}adam.apply(w,&g,anchor,lr);done+=count;
  if done==games||done%1000<count{println!("RELEARN_TRAIN total {} stage_games {}/{} positions {} draws {} games_per_sec {:.2}",start+done,done,games,positions,draws,done as f64/clock.elapsed().as_secs_f64());}
 }
}
fn main(){
 let args:Vec<_>=std::env::args().collect();let path=Path::new(&args[1]);let workers:usize=args[2].parse().unwrap();let smoke=args.get(3).map(|x|x=="smoke").unwrap_or(false);let per=if smoke{16}else{10000};let n=if smoke{12}else{200};let confirm=if smoke{12}else{600};
 let json:serde_json::Value=serde_json::from_slice(&fs::read("analysis/sample-search-league-gen24.json").unwrap()).unwrap();let anchor:Vec<f64>=serde_json::from_value(json["pool"].as_array().unwrap().iter().find(|p|p["name"]=="wide2x16").unwrap()["weights"].clone()).unwrap();assert_eq!(anchor.len(),FEATURES);
 let mut w=anchor.clone();let mut adam=Adam::new();let champ=Policy::Mix(Config{tie_mix:true,..config(0.5,16)});let mut rows=vec![];let mut best=w.clone();let mut best_stage=0;let mut best_score=f64::NEG_INFINITY;fs::create_dir_all(path).unwrap();
 for stage in 0..=2{
  if stage>0{train(&mut w,&anchor,&mut adam,(stage as u64-1)*per,per,workers,if stage==1{0.002}else{0.001});
   fs::write(path.join(format!("model-stage-{stage}.json")),serde_json::to_vec(&serde_json::json!({"schema":json["schema"],"engine":engine_hash(),"games":stage as u64*per,"weights":w,"adam":adam})).unwrap()).unwrap();}
  let name=format!("stage-{stage}");let mut sum=0.;
  for cond in 0..3{
   let row=eval(champ,champ,&name,"old-mix16",cond,n,workers,&w,&anchor,0xc002_0000_0000);sum+=(row.wins as f64+0.5*row.draws as f64)/row.games as f64;rows.push(row);
   rows.push(eval(champ,Policy::Wide,&name,"old-wide",cond,n,workers,&w,&anchor,0xc002_0000_0000));
  }
  if stage>0&&sum/3.>best_score{best_score=sum/3.;best_stage=stage;best=w.clone()}
  fs::write(path.join("screen.json"),serde_json::to_vec(&rows).unwrap()).unwrap();
 }
 let winner=format!("stage-{best_stage}");let mut checks=vec![];for cond in 0..3{
  checks.push(eval(champ,champ,&winner,"old-mix16",cond,confirm,workers,&best,&anchor,0xc003_0000_0000));
  checks.push(eval(champ,champ,"stage-0","old-mix16",cond,confirm,workers,&anchor,&anchor,0xc003_0000_0000));
  checks.push(eval(champ,Policy::Wide,&winner,"old-wide",cond,confirm,workers,&best,&anchor,0xc003_0000_0000));
  checks.push(eval(champ,Policy::Wide,"stage-0","old-wide",cond,confirm,workers,&anchor,&anchor,0xc003_0000_0000));
 }
 fs::write(path.join("results.json"),serde_json::to_vec(&serde_json::json!({"schema":"post-balance-value-relearn-v1","base_schema":json["schema"],"engine_reference":json["engine"],"current_engine":engine_hash(),"initial_weights":anchor,"best_weights":best,"training_games":2*per,"training_games_per_stage":per,"curriculum":[0.5,0.3,0.2],"opponent_mix":[0.5,0.25,0.1,0.1,0.05],"train_samples":4,"eval_samples":16,"conditions":["random","defensive-team","coco-lead"],"best_stage":best_stage,"best_screen_score":best_score,"screen_games":n,"confirmation_games":confirm,"results":rows,"confirmation":checks})).unwrap()).unwrap();
}
