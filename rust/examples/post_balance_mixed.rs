// Recheck mixed strategy after balance changes; progressively refine only ambiguous root decisions.
// Independent held-out evaluation seeds; no production assets or game changes.
use manosaba_selfplay::{Action,Rng,State,FEATURES,predict};
use serde::Serialize;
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
#[derive(Clone,Copy)]enum Policy{Wide,Stall,Mix(Config)}
fn select(s:&State,side:usize,p:Policy,w:&[f64],r:&mut Rng)->(Action,bool,u64){
 match p{Policy::Wide=>(wide(s,side,w,r),false,16),Policy::Stall=>(stall(s,side),false,0),Policy::Mix(c)=>{let (p,_,used)=distribution(s,side,w,r,c);let mixed=p.iter().filter(|&&v|v>=0.10).count()>=2;let mut scores=p; scores.sort_by(|a,b|b.total_cmp(a));let sampled=c.sampled||(c.tie_mix&&scores[1]>=0.1&&scores[0]-scores[1]<0.1);(choose(&p,sampled,r),mixed,used)}}
}
#[derive(Serialize)]struct Row{policy:String,opponent:String,condition:usize,games:u64,wins:u64,draws:u64,turns:u64,decisions:u64,mixed_opportunities:u64,sample_sum:u64,long_games:u64,max_turns:u64,games_per_sec:f64}
fn eval(ours:Policy,opp:Policy,name:&str,foe:&str,cond:usize,n:u64,workers:usize,w:&[f64],seedbase:u64)->Row{
 let start=Instant::now();let rs=std::thread::scope(|scope|{let mut jobs=vec![];for k in 0..workers{jobs.push(scope.spawn(move||{let mut wins=0;let mut draws=0;let mut turns=0;let mut mixed=0;let mut samples=0;let mut long=0;let mut maxturn=0;for i in (k as u64..n).step_by(workers){let seed=seedbase+i/2;let side=(i%2)as usize;let mut s=setup(seed,cond,side);let mut r=rng(seed^0x134);let mut q=[rng(seed^0x831),rng(seed^0x394)];let mut t=0;
 while t<LIMIT&&s.winner.is_none(){let mut a=[Action::Move(0);2];for p in 0..2{let (act,m,used)=select(&s,p,if p==side{ours}else{opp},w,&mut q[p]);a[p]=act;if p==side{samples+=used;if m{mixed+=1}}}s.step(a,&mut r);t+=1}turns+=t as u64;long+=(t>=40)as u64;maxturn=maxturn.max(t as u64);wins+=(s.winner==Some(side))as u64;draws+=s.winner.is_none()as u64;
 }(wins,draws,turns,mixed,samples,long,maxturn)}))}jobs.into_iter().map(|t|t.join().unwrap()).collect::<Vec<_>>()});
 let row=Row{policy:name.into(),opponent:foe.into(),condition:cond,games:n,wins:rs.iter().map(|x|x.0).sum(),draws:rs.iter().map(|x|x.1).sum(),turns:rs.iter().map(|x|x.2).sum(),decisions:rs.iter().map(|x|x.2).sum(),mixed_opportunities:rs.iter().map(|x|x.3).sum(),sample_sum:rs.iter().map(|x|x.4).sum(),long_games:rs.iter().map(|x|x.5).sum(),max_turns:rs.iter().map(|x|x.6).max().unwrap_or(0),games_per_sec:n as f64/start.elapsed().as_secs_f64()};
 println!("MIX_EVAL policy {} foe {} condition {} games {} wins {} draws {} score {:.5} mean_turns {:.2} mixed {} decisions {} samples {} long40 {} max_turns {} games_per_sec {:.2}",name,foe,cond,n,row.wins,row.draws,(row.wins as f64+0.5*row.draws as f64)/n as f64,row.turns as f64/n as f64,row.mixed_opportunities,row.decisions,row.sample_sum,row.long_games,row.max_turns,row.games_per_sec);row
}

fn config(prior:f64,samples:u64)->Config{Config{prior,samples,sampled:false,adaptive_depth:false,adaptive_samples:false,adaptive_prior:false,tie_mix:false,refine:0,threshold:0.0}}

fn main(){
 let args:Vec<_>=std::env::args().collect();let path=Path::new(&args[1]);let workers:usize=args[2].parse().unwrap();let smoke=args.get(3).map(|x|x=="smoke").unwrap_or(false);let n=if smoke{12}else{200};let confirm=if smoke{12}else{600};
 let json:serde_json::Value=serde_json::from_slice(&fs::read("analysis/sample-search-league-gen24.json").unwrap()).unwrap();let w:Vec<f64>=serde_json::from_value(json["pool"].as_array().unwrap().iter().find(|p|p["name"]=="wide2x16").unwrap()["weights"].clone()).unwrap();assert_eq!(w.len(),FEATURES);
 let champ=config(0.5,16);let configs=[("mix16",champ),("mix4",config(0.5,4)),("mix8",config(0.5,8)),("progress4-16",Config{refine:16,threshold:0.65,..config(0.5,4)}),("progress8-32",Config{refine:32,threshold:0.4,..config(0.5,8)}),("mix16-tie",Config{tie_mix:true,..champ})];
 fs::create_dir_all(path).unwrap();let mut rows=vec![];let mut best:Option<Config>=None;let mut bestname="mix16";let mut bestscore=f64::NEG_INFINITY;
 for (name,pol) in std::iter::once(("wide-control",Policy::Wide)).chain(configs.iter().map(|(name,c)|(*name,Policy::Mix(*c)))){
  let mut sum=0.;for cond in 0..3{let row=eval(pol,Policy::Wide,name,"wide2x16",cond,n,workers,&w,0xbc10_0000_0000);sum+=(row.wins as f64+0.5*row.draws as f64)/row.games as f64;rows.push(row)}
  if let Policy::Mix(c)=pol{if name!="mix16"&&sum/3.>bestscore{bestscore=sum/3.;bestname=name;best=Some(c)}}
 }
 fs::write(path.join("screen.json"),serde_json::to_vec(&rows).unwrap()).unwrap();
 let best=best.unwrap();let mut checks=vec![];
 for cond in 0..4{
  checks.push(eval(Policy::Mix(best),Policy::Wide,bestname,"wide2x16",cond,confirm,workers,&w,0xbc11_0000_0000));
  checks.push(eval(Policy::Mix(champ),Policy::Wide,"mix16","wide2x16",cond,confirm,workers,&w,0xbc11_0000_0000));
  checks.push(eval(Policy::Wide,Policy::Wide,"wide-control","wide2x16",cond,confirm,workers,&w,0xbc11_0000_0000));
  checks.push(eval(Policy::Mix(best),Policy::Mix(champ),bestname,"mix16",cond,confirm,workers,&w,0xbc11_0000_0000));
  checks.push(eval(Policy::Mix(champ),Policy::Mix(champ),"mix16","mix16",cond,confirm,workers,&w,0xbc11_0000_0000));
 }
 fs::write(path.join("results.json"),serde_json::to_vec(&serde_json::json!({"schema":"post-balance-mixed-v1","engine_reference":json["engine"],"engine_rule":"clairvoyance-mark+unaware-ai+reia-anan-balance","engine_sha_at_branch":"ed664e3d805570f92b6335af52fe491a977ed406","base_schema":json["schema"],"weights":w,"conditions":["random","defensive-team","coco-lead","coco-identical-trio"],"configurations":configs.iter().map(|(name,c)|serde_json::json!({"name":name,"config":c})).collect::<Vec<_>>(),"screen_games":n,"best_policy":bestname,"best_screen_score":bestscore,"confirmation_games":confirm,"results":rows,"confirmation":checks})).unwrap()).unwrap();
}
