import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import vm from 'node:vm'

const html=readFileSync(new URL('./onenight/index.html',import.meta.url),'utf8')
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1]
assert.ok(script,'The One Night browser script must be available')

// Evaluate the browser's real functions with only their surrounding UI mocked.
// Function closing braces use column zero in the inline script.
function source(name){
 const constant=script.match(new RegExp('^const '+name+'=[^\\n]+', 'm'))?.[0]
 if(constant)return constant
 const firstLine=script.match(new RegExp('^(?:async )?function '+name+'\\([^\\n]*', 'm'))?.[0]
 assert.ok(firstLine,'Missing browser function: '+name)
 try{new vm.Script(firstLine);return firstLine}catch{}
 const definition=script.match(new RegExp('^(?:async )?function '+name+'\\([^]*?\\n}', 'm'))?.[0]
 assert.ok(definition,'Missing browser function: '+name)
 return definition
}
function browser(names,bindings={}){
 const context=vm.createContext(bindings)
 vm.runInContext(names.map(source).join('\n'),context)
 return context
}
function element(){
 const classes=new Set()
 return {
  innerHTML:'',textContent:'',hidden:false,disabled:false,isConnected:true,
  classList:{add(...items){items.forEach(value=>classes.add(value))},remove(...items){items.forEach(value=>classes.delete(value))},contains:value=>classes.has(value)},
  setAttribute(){},remove(){this.isConnected=false}
 }
}

test('the inline browser script remains valid JavaScript',()=>{
 assert.doesNotThrow(()=>new vm.Script(script))
})

test('title presence follows visibility and stops on the game screen',()=>{
 const requests=[],document={hidden:false}
 let atTitle=true
 const context=browser(['titleHeartbeat'],{
  net:null,document,main:{querySelector:()=>atTitle?{}:null},
  titlePresenceActive:false,titlePresenceKey:null,accountKey:()=>'title-account',assetHost:'https://game.example',
  fetch(url,options){requests.push({url,body:JSON.parse(options.body),keepalive:options.keepalive});return Promise.resolve({ok:true})}
 })
 context.titleHeartbeat()
 context.titleHeartbeat()
 assert.deepEqual(requests.map(r=>r.body),[
  {op:'presence',profileKey:'title-account',atTitle:true},
  {op:'presence',profileKey:'title-account',atTitle:true}
 ])
 document.hidden=true
 context.titleHeartbeat()
 assert.deepEqual(requests.at(-1).body,{op:'presence',profileKey:'title-account',atTitle:false})
 assert.equal(requests.at(-1).keepalive,true)
 context.titleHeartbeat()
 assert.equal(requests.length,3)
 document.hidden=false
 context.titleHeartbeat()
 atTitle=false
 context.titleHeartbeat()
 assert.equal(requests.at(-1).body.atTitle,false)
 context.titleHeartbeat()
 assert.equal(requests.length,5)
 atTitle=true
 context.net={phase:-1}
 context.titleHeartbeat()
 assert.equal(requests.length,5,'Online play must not announce title presence')
})

test('restoring or linking an account retires the previous title presence',()=>{
 const requests=[]
 const context=browser(['titleHeartbeat'],{
  net:null,document:{hidden:false},main:{querySelector:()=>({})},assetHost:'',
  titlePresenceActive:false,titlePresenceKey:null,accountKey:()=>'temporary-account',
  fetch(url,options){requests.push(JSON.parse(options.body));return Promise.resolve({ok:true})}
 })
 context.titleHeartbeat()
 context.accountKey=()=>'restored-account'
 context.titleHeartbeat()
 context.titleHeartbeat(false)
 assert.deepEqual(requests,[
  {op:'presence',profileKey:'temporary-account',atTitle:true},
  {op:'presence',profileKey:'temporary-account',atTitle:false},
  {op:'presence',profileKey:'restored-account',atTitle:true},
  {op:'presence',profileKey:'restored-account',atTitle:false}
 ])
})

test('title presence is a recoverable hint when storage or network is unavailable',async()=>{
 const context=browser(['titleHeartbeat'],{
  net:null,document:{hidden:false},main:{querySelector:()=>({})},
  titlePresenceActive:false,titlePresenceKey:null,assetHost:'',
  accountKey(){throw Error('Storage unavailable')},fetch(){assert.fail('No identity was available')}
 })
 assert.doesNotThrow(()=>context.titleHeartbeat())
 context.accountKey=()=>'title-account'
 let requests=0
 context.fetch=()=>{requests++;return Promise.reject(Error('Offline'))}
 context.titleHeartbeat()
 await new Promise(resolve=>setImmediate(resolve))
 context.titleHeartbeat()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(requests,2,'A failed pulse must not prevent the next retry')
})

function profileHarness(initial=null,{request}={}){
 const defaults={points:0,next:100,rank:'10級',wins:0,losses:0,streak:0}
 let profile=initial?{...defaults,...initial}:null,key='profile-key',current
 function view(){
  const input={value:''},save={disabled:false}
  const form=element(),box=element(),error=element(),device={}
  const inputFor=selector=>/input|nickname/.test(selector)?input:/button/.test(selector)?save:null
  form.querySelector=inputFor
  box.querySelector=selector=>selector==='form'?form:selector==='.deviceLink'?device:inputFor(selector)
  return {input,save,form,box,error,device}
 }
 const calls=[],dialog={open:false,close(){this.open=false}}
 const context=browser(['showProfile'],{
  $:selector=>selector==='.profileBody'?current.box:selector==='.accountError'?current.error:null,
  dlg:dialog,standalone:false,oldNightUrl:'',
  loadProfile:async()=>({profile:profile?{...profile}:null,linked:false}),
  profileApi:async(op,params)=>{
   calls.push({op,params:{...params}})
   if(request){const result=await request(op,params);if(result!==undefined)return result}
   assert.equal(op,'register')
   profile={...(profile??defaults),nickname:params.nickname}
   return {profile:{...profile}}
  },
  modal(){
   if(current){current.form.isConnected=false;current.box.isConnected=false}
   current=view();dialog.open=true
  },button:()=>'',percent:()=>'-',showDevices(){},
  accountKey:()=>key,rememberProfile:async()=>{},
  noticeError(node,error){node.textContent=error.message},joinMatch(){context.joins++},joins:0
 })
 return {
  context,dialog,calls,setKey(value){key=value},get profile(){return profile},get current(){return current},
  get input(){return current.input},get save(){return current.save},
  get form(){return current.form},get box(){return current.box},get error(){return current.error}
 }
}

test('the profile keeps name saving and points without a disclosure checkbox',async()=>{
 const h=profileHarness({nickname:'保存済みの名前',points:123,revealName:true})
 await h.context.showProfile()
 assert.doesNotMatch(h.box.innerHTML,/checkbox|revealName|公開設定|名前とポイントを公開/)
 assert.match(h.box.innerHTML,/123 pt/)
 assert.equal(h.input.value,'保存済みの名前')
 h.input.value='新しい名前'
 const oldForm=h.form
 await h.form.onsubmit({preventDefault(){}})
 assert.deepEqual(h.calls[0],{op:'register',params:{nickname:'新しい名前',profileKey:'profile-key'}})
 assert.equal(h.profile.nickname,'新しい名前')
 assert.equal(h.profile.points,123)
 assert.equal(oldForm.isConnected,false)
 assert.equal(h.error.textContent,'')
 assert.equal(h.save.disabled,false)
})

test('new-player registration still starts the requested match',async()=>{
 const h=profileHarness()
 await h.context.showProfile(true)
 h.input.value='新しい人'
 await h.form.onsubmit({preventDefault(){}})
 assert.deepEqual(h.calls[0],{op:'register',params:{nickname:'新しい人',profileKey:'profile-key'}})
 assert.equal(h.context.joins,1)
 assert.equal(h.dialog.open,false)
})

test('pending name saving prevents duplicate submissions and can retry a failure',async()=>{
 let release,fail=true
 const gate=new Promise(resolve=>{release=resolve})
 const h=profileHarness({nickname:'名前'},{request:async()=>{await gate;if(fail)throw Error('通信が途切れました')}})
 await h.context.showProfile()
 h.input.value='新しい名前'
 const saving=h.form.onsubmit({preventDefault(){}})
 assert.equal(h.save.disabled,true)
 await h.form.onsubmit({preventDefault(){}})
 assert.equal(h.calls.length,1)
 release()
 await saving
 assert.equal(h.profile.nickname,'名前')
 assert.match(h.error.textContent,/通信が途切れました/)
 assert.equal(h.save.disabled,false)
 fail=false
 await h.form.onsubmit({preventDefault(){}})
 assert.equal(h.profile.nickname,'新しい名前')
 assert.equal(h.error.textContent,'')
})

test('stale name-save completions cannot change a replacement dialog or start a match',async()=>{
 for(const reason of ['form','account','close'])for(const fails of [false,true]){
  let release
  const gate=new Promise(resolve=>{release=resolve})
  const h=profileHarness({nickname:'名前'},{request:async()=>{await gate;if(fails)throw Error('古いリクエストの失敗')}})
  await h.context.showProfile()
  h.input.value='変更'
  const saving=h.form.onsubmit({preventDefault(){}})
  if(reason==='form')await h.context.showProfile()
  else if(reason==='account')h.setKey('different-profile-key')
  else h.dialog.close()
  const current=h.current
  release()
  await saving
  assert.equal(h.current,current)
  assert.equal(h.error.textContent,'')
  assert.equal(h.context.joins,0)
 }
})

const seats=Object.freeze(['You','A','B','C','墓地','墓地'])
const namingFunctions=['escapeHtml','displayName','seatName','resetJudgement']
const oldNames=['公開する本人',null,'<b>&"\'',null]
function naming(bindings={}){
 return browser(namingFunctions,{
  seats,soloMatch:false,judgement:{resultNames:[...oldNames],resultPoints:[123,999,0,456]},...bindings
 })
}

test('all seats stay You A B C even with legacy result names and point totals',()=>{
 for(const soloMatch of [false,true]){
  const context=naming({soloMatch,resultNamesVisible:true})
  for(let i=0;i<6;i++){
   assert.equal(context.displayName(i),seats[i])
   assert.equal(context.seatName(i),seats[i])
  }
 }
 assert.deepEqual(seats,['You','A','B','C','墓地','墓地'])
})

test('new online, offline, home, and resumed views reset the previous judgement without the retired disclosure notice',()=>{
 for(const operation of ['start','joinMatch','home','renderMatch']){
  const node=element(),main=element()
  const context=browser([...namingFunctions,operation],{
   seats,players:[0,1,2,3],soloMatch:false,
   judgement:{resultNames:[...oldNames]},net:null,main,dlg:{open:false},
   retryPortraits(){},endReview(){},disconnect(){},stopClock(){},effect(){},storeSession(){},titleHeartbeat(){},
   showNight(){},syncMatch(){},waitButton(){},showRankingNotice(){},queueMicrotask(callback){assert.equal(operation,'home');callback()},setTimeout(){assert.fail('The retired disclosure notice must not be scheduled')},
   $:()=>node,ids:[0,1,2,3,4,5],card:()=>'',button:()=>'',rank:i=>Math.min(i,4)
  })
  if(operation==='joinMatch')context.joinMatch({token:'saved-session'})
  else if(operation==='renderMatch')context.renderMatch({phase:0,card:0})
  else context[operation]()
  assert.equal(context.judgement,null,operation+' must discard the old result')
  for(let i=0;i<4;i++)assert.equal(context.displayName(i),seats[i])
 }
})

function verdictHarness(){
 const rows=Array.from({length:4},element),board=element(),title=element(),actions=element(),label=element()
 const nodes={'.board':board,'main h2':title,'.actions':actions,'.turnHelp':element(),'#exit':element()}
 board.querySelectorAll=()=>rows
 board.querySelector=()=>label
 const waits=[],scores=[]
 const judgement={votes:[1,2,3,0],out:[2],won:true,outcome:'村人サイドの勝利',tied:false,resultNames:[...oldNames],resultPoints:[123,999,0,456],score:{before:100,after:110,delta:10,bonus:0}}
 const context=browser([...namingFunctions,'showVerdict'],{
  seats,players:[0,1,2,3],soloMatch:false,judgement,
  claims:[0,1,2,3],final:[0,1,2,3,4,5],coLabels:['エマ','ココ','ミリア','シェリー','ナノカ','ヒロ'],
  N:['村人','占い師','怪盗','墓荒らし','人狼'],rank:i=>Math.min(i,4),
  $:selector=>nodes[selector],img:i=>'<img data-role="'+i+'">',effect(){},showScore:score=>scores.push(score),
  button:label=>'<button>'+label+'</button>',pause:()=>new Promise(resolve=>waits.push(resolve))
 })
 return {context,judgement,waits,rows,board,title,label,scores}
}

function assertSeatRows(rows){
 for(const [i,row] of rows.entries()){
  assert.match(row.innerHTML,new RegExp('<em class="verdictSeat"><b class="seatLabel">'+seats[i]+'</b><img'))
  assert.ok(!row.innerHTML.includes(oldNames[0]))
  assert.doesNotMatch(row.innerHTML,/非公開|CPU|&lt;b&gt;|123pt|999pt|0pt|456pt/)
 }
}

test('ballot, verdict and finished rows keep seat labels while the own score is still shown',async()=>{
 const {context,judgement,waits,rows,board,title,scores}=verdictHarness()
 board.classList.add('namesRevealed')
 const finished=context.showVerdict(judgement)
 assert.equal(board.classList.contains('namesRevealed'),false)
 let stages=0
 while(waits.length){
  assert.notEqual(title.textContent,'あなたの勝利')
  assertSeatRows(rows)
  waits.shift()()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(++stages<20,'The result animation must finish')
 }
 await finished
 assert.ok(stages>=4)
 assert.equal(title.textContent,'あなたの勝利')
 assertSeatRows(rows)
 for(const [i,row] of rows.entries()){
  assert.equal(row.classList.contains('doomed'),judgement.out.includes(i))
  assert.equal(row.innerHTML.includes('<span class="badge">処刑</span>'),judgement.out.includes(i))
 }
 for(const [i,row] of rows.entries())assert.equal(row.title,seats[i]+'の発言ログ')
 assert.ok(rows.every(row=>row.disabled===false))
 assert.deepEqual(scores,[judgement.score])
})

test('an obsolete verdict cannot update the final title or score after the view resets',async()=>{
 const {context,judgement,waits,board,label,title,scores}=verdictHarness()
 const finished=context.showVerdict(judgement)
 let reset=false,stages=0
 while(waits.length){
  if(label.textContent==='本当の役職'){
   context.resetJudgement()
   board.isConnected=false
   reset=true
  }
  waits.shift()()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(++stages<20)
 }
 await finished
 assert.equal(reset,true)
 assert.equal(context.judgement,null)
 assert.notEqual(title.textContent,'あなたの勝利')
 assert.equal(scores.length,0)
})

test('finished details and speaker headings use seats and ignore old identity payloads',()=>{
 let output=''
 const context=browser([...namingFunctions,'seatRow','speakerLog','voteDetails'],{
  seats,players:[0,1,2,3],soloMatch:false,
  judgement:{resultNames:[...oldNames],resultPoints:[123,999,0,456],votes:[1,2,3,0],out:[2],won:true,outcome:'村人サイドの勝利',tied:false},
  claims:[0,1,2,3],first:[0,1,2,3,4,5],final:[0,1,2,3,4,5],
  logs:[['Aはエマ','Bはエマ','Aはココ','Cはミリア']],rounds:['夜の報告'],speechTone:()=>'',
  N:['村人','占い師','怪盗','墓荒らし','人狼'],rank:i=>Math.min(i,4),img:()=>'<img>',
  button:label=>'<button>'+label+'</button>',modal:body=>{output=body},page:(phase,title,body)=>{output=body}
 })
 context.speakerLog(2)
 assert.match(output,/<h2>B の発言ログ<\/h2>/)
 assert.ok(output.includes('Aはココ'))
 assert.doesNotMatch(output,/公開する本人|非公開|&lt;b&gt;|123pt|999pt|0pt|456pt/)
 context.voteDetails()
 for(const seat of seats.slice(0,4))assert.ok(output.includes('<em>'+seat+'</em>'))
 assert.match(output,/<span>席<\/span>/)
 assert.doesNotMatch(output,/公開する本人|非公開|&lt;b&gt;|123pt|999pt|0pt|456pt/)
 assert.ok(output.includes('墓地'))
})

test('the network result ignores old names and points but keeps score and delegation data',()=>{
 let shown
 const context=browser([...namingFunctions,'renderMatch'],{
  seats,players:[0,1,2,3],soloMatch:false,judgement:{resultNames:['前回の名前']},net:{phase:7},
  rank:i=>Math.min(i,4),claimLabels:['村人','占い師','怪盗','墓荒らし','人狼','人狼'],
  predictionLine:()=>'',appealText:()=>'',tally:votes=>({votes}),
  disconnect(){context.net=null},trial(){},stopClock(){},showVerdict:result=>{shown=result}
 })
 const data={phase:8,card:0,claims:[0,1,2,3],lines:['行動なし','Aはエマ','Bと交換','墓地と交換'],
  guesses:Array.from({length:4},()=>({values:[7,7,7,7],star:null})),plans:[[1,2],[2,3],[3,0],[0,1]],
  first:[0,1,2,3,4,5],final:[0,1,2,3,4,5],record:[],votes:[1,2,3,0],
  resultNames:[...oldNames],resultPoints:[123,null,0,null],score:{after:110,delta:10},delegates:[null,2,null,null]}
 context.renderMatch(data)
 assert.equal(context.net,null)
 assert.equal(context.judgement,shown)
 assert.equal(Object.hasOwn(shown,'resultNames'),false)
 assert.equal(Object.hasOwn(shown,'resultPoints'),false)
 assert.equal(shown.score,data.score)
 assert.equal(shown.delegates,data.delegates)
 assert.equal(context.displayName(0),'You')
})

test('ranking defaults to all-time win rate and toggles existing rows without changing order',async()=>{
 assert.match(script,/^let rankingRateMode='rate'$/m)
 const rows=[],body={insertRow(){const cells=[];rows.push(cells);return {insertCell(){const cell=element();cells.push(cell);return cell}}}}
 const toggle=element(),hint=element(),box=element()
 box.querySelector=selector=>({'tbody':body,'.rankingRateToggle':toggle,'.rankingRateHint':hint})[selector]
 box.insertAdjacentHTML=()=>{}
 const players=[{position:1,nickname:'First',points:200,rate:75,recent:45},{position:2,nickname:'Second',points:100,rate:0,recent:0}]
 let requests=0
 const context=browser(['percent','showRanking'],{
  rankingRateMode:'rate',modal(){rows.length=0},button:()=>'',$:()=>box,
  profileApi:async(op,{offset})=>{assert.equal(op,'ranking');requests++;return {total:60,players}},
  noticeError(node,error){throw error}
 })
 const values=()=>rows.map(row=>row.map(cell=>cell.textContent))
 await context.showRanking()
 assert.match(toggle.textContent,/全体勝率/)
 assert.deepEqual(values(),[[1,'First',200,'75.0%'],[2,'Second',100,'0.0%']])
 toggle.onclick()
 assert.equal(toggle.textContent,"直近20戦\n⇄ 切替")
 assert.deepEqual(values(),[[1,'First',200,'45.0%'],[2,'Second',100,'0.0%']])
 assert.match(hint.textContent,/20戦未満/)
 assert.equal(requests,1)
 await context.showRanking(30)
 assert.equal(toggle.textContent,'直近20戦\n⇄ 切替','Changing page preserves the selected win-rate mode')
 toggle.onclick()
 assert.match(toggle.textContent,/全体勝率/)
 assert.deepEqual(values(),[[1,'First',200,'75.0%'],[2,'Second',100,'0.0%']])
})

test('the win-rate and fair-play notice opens once on the title, never over another dialog or game',()=>{
 const storage=new Map(),shown=[],dlg={open:false}
 let atTitle=false
 const bindings={rankingNoticeSeen:false,rankingNoticeKey:'winrate-notice',dlg,main:{querySelector:()=>atTitle?{}:null},
  localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},modal:body=>shown.push(body)}
 const context=browser(['showRankingNotice'],bindings)
 context.showRankingNotice()
 assert.equal(shown.length,0)
 atTitle=true;dlg.open=true
 context.showRankingNotice()
 assert.equal(shown.length,0)
 dlg.open=false
 context.showRankingNotice()
 assert.equal(shown.length,1)
 assert.match(shown[0],/全体勝率と直近20戦勝率/)
 assert.match(shown[0],/スナイプ行為による勝敗操作は処罰の対象/)
 context.showRankingNotice()
 assert.equal(shown.length,1)
 const reloaded=browser(['showRankingNotice'],{...bindings,rankingNoticeSeen:false})
 reloaded.showRankingNotice()
 assert.equal(shown.length,1)
})
