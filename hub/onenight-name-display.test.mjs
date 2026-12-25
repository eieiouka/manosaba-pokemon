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

function profileHarness(initial=null,{request}={}){
 const defaults={points:0,next:100,rank:'10級',wins:0,losses:0,streak:0,revealName:false}
 let profile=initial?{...defaults,...initial}:null,key='profile-key',current
 function view(){
  const input={value:''},checkbox={checked:false,disabled:false},save={disabled:false}
  const form=element(),box=element(),error=element(),status=element(),device={}
  const inputFor=selector=>selector==='.revealStatus'?status:/checkbox|reveal/i.test(selector)?checkbox:/input|nickname/.test(selector)?input:/button/.test(selector)?save:null
  form.querySelector=inputFor
  form.querySelectorAll=()=>[input,checkbox]
  box.querySelector=selector=>selector==='form'?form:selector==='.deviceLink'?device:inputFor(selector)
  return {input,checkbox,save,form,box,error,status,device}
 }
 const calls=[],dialog={open:false,close(){this.open=false}}
 const context=browser(['showProfile'],{
  $:selector=>selector==='.profileBody'?current.box:selector==='.accountError'?current.error:null,
  dlg:dialog,standalone:false,oldNightUrl:'',
  loadProfile:async()=>({profile:profile?{...profile}:null,linked:false}),
  profileApi:async(op,params)=>{
   calls.push({op,params:{...params}})
   if(request){const result=await request(op,params);if(result!==undefined)return result}
   if(op==='revealName'){
    assert.ok(profile,'A disclosure-only update requires a registered profile')
    profile={...profile,revealName:params.revealName}
   }else if(op==='register'){
    profile={...(profile??defaults),nickname:params.nickname}
    if(params.revealName!==undefined)profile.revealName=params.revealName
   }else throw Error('Unexpected profile operation: '+op)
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
  get input(){return current.input},get checkbox(){return current.checkbox},get save(){return current.save},
  get form(){return current.form},get box(){return current.box},get error(){return current.error},get status(){return current.status}
 }
}

test('a new profile is private and enables autosave after its name is registered',async()=>{
 const h=profileHarness()
 await h.context.showProfile()
 assert.match(h.box.innerHTML,/対戦終了後に名前とポイントを公開する/)
 assert.match(h.box.innerHTML,/名前を保存すると公開設定を変更できます/)
 assert.equal(h.checkbox.checked,false)
 assert.equal(h.checkbox.disabled,true)
 await h.checkbox.onchange()
 assert.equal(h.calls.length,0)
 h.input.value='新しい人'
 const oldForm=h.form
 await h.form.onsubmit({preventDefault(){}})
 assert.equal(h.calls.length,1)
 assert.equal(h.calls[0].op,'register')
 assert.equal(h.calls[0].params.nickname,'新しい人')
 assert.equal(Object.hasOwn(h.calls[0].params,'revealName'),false)
 assert.equal(oldForm.isConnected,false,'A redraw must disconnect the previous form')
 assert.equal(h.error.textContent,'')
 assert.equal(h.checkbox.checked,false)
 assert.equal(h.checkbox.disabled,false)
 h.checkbox.checked=true
 await h.checkbox.onchange()
 assert.equal(h.profile.revealName,true)
 assert.equal(h.calls[1].op,'revealName')
})

test('both checkbox changes save immediately without saving an edited nickname or starting a match',async()=>{
 const h=profileHarness({nickname:'保存済みの名前',revealName:false,points:123})
 await h.context.showProfile()
 const form=h.form
 h.input.value='未保存の名前'
 h.checkbox.checked=true
 await h.checkbox.onchange()
 assert.equal(h.calls.length,1)
 assert.deepEqual(h.calls[0],{op:'revealName',params:{revealName:true,profileKey:'profile-key'}})
 assert.equal(h.profile.nickname,'保存済みの名前')
 assert.equal(h.profile.points,123)
 assert.equal(h.input.value,'未保存の名前')
 assert.equal(h.checkbox.checked,true)
 assert.match(h.status.textContent,/公開する設定を保存しました/)
 h.input.value=''
 h.checkbox.checked=false
 await h.checkbox.onchange()
 assert.equal(h.calls.length,2)
 assert.deepEqual(h.calls[1],{op:'revealName',params:{revealName:false,profileKey:'profile-key'}})
 assert.equal(h.profile.nickname,'保存済みの名前')
 assert.equal(h.profile.revealName,false)
 assert.equal(h.input.value,'','An empty, unsaved name must not block opt-out')
 assert.match(h.status.textContent,/非公開の設定を保存しました/)
 assert.equal(h.form,form,'Autosave must not discard current input by redrawing')
 assert.equal(h.context.joins,0)
 assert.equal(h.dialog.open,true)
})

test('saving a nickname omits disclosure and preserves even an intervening server-side setting change',async()=>{
 const h=profileHarness({nickname:'名前',revealName:true})
 await h.context.showProfile()
 assert.equal(h.checkbox.checked,true)
 h.input.value='新しい名前'
 h.profile.revealName=false
 await h.form.onsubmit({preventDefault(){}})
 assert.deepEqual(h.calls[0],{op:'register',params:{nickname:'新しい名前',profileKey:'profile-key'}})
 assert.equal(h.profile.nickname,'新しい名前')
 assert.equal(h.profile.revealName,false)
 assert.equal(h.checkbox.checked,false)
 assert.equal(h.checkbox.disabled,false)
 assert.equal(h.save.disabled,false)
})

test('pending autosave blocks duplicate changes and name saves until it settles',async()=>{
 let release
 const gate=new Promise(resolve=>{release=resolve})
 const h=profileHarness({nickname:'名前'},{request:async()=>{await gate}})
 await h.context.showProfile()
 h.checkbox.checked=true
 const saving=h.checkbox.onchange()
 assert.equal(h.checkbox.disabled,true)
 assert.equal(h.save.disabled,true)
 assert.match(h.status.textContent,/保存中/)
 await h.checkbox.onchange()
 await h.form.onsubmit({preventDefault(){}})
 assert.equal(h.calls.length,1)
 release()
 await saving
 assert.equal(h.profile.revealName,true)
 assert.equal(h.checkbox.disabled,false)
 assert.equal(h.save.disabled,false)
})

test('pending name save also blocks disclosure updates and duplicate submissions',async()=>{
 let release
 const gate=new Promise(resolve=>{release=resolve})
 const h=profileHarness({nickname:'名前',revealName:true},{request:async()=>{await gate}})
 await h.context.showProfile()
 h.input.value='新しい名前'
 const saving=h.form.onsubmit({preventDefault(){}})
 assert.equal(h.checkbox.disabled,true)
 assert.equal(h.save.disabled,true)
 await h.checkbox.onchange()
 await h.form.onsubmit({preventDefault(){}})
 assert.equal(h.calls.length,1)
 release()
 await saving
 assert.equal(h.profile.nickname,'新しい名前')
 assert.equal(h.checkbox.checked,true)
 assert.equal(h.checkbox.disabled,false)
 assert.equal(h.save.disabled,false)
})

test('failed autosave restores the most recently confirmed choice and permits retry',async()=>{
 let fail=false
 const h=profileHarness({nickname:'名前'},{request:async()=>{if(fail)throw Error('通信が途切れました')}})
 await h.context.showProfile()
 h.checkbox.checked=true
 await h.checkbox.onchange()
 fail=true
 h.checkbox.checked=false
 await h.checkbox.onchange()
 assert.equal(h.checkbox.checked,true,'Restore the preceding successful change, not the initial value')
 assert.equal(h.profile.revealName,true)
 assert.match(h.status.textContent,/保存を確認できません/)
 assert.match(h.error.textContent,/通信が途切れました/)
 assert.equal(h.checkbox.disabled,false)
 assert.equal(h.save.disabled,false)
 fail=false
 h.checkbox.checked=false
 await h.checkbox.onchange()
 assert.equal(h.profile.revealName,false)
 assert.equal(h.error.textContent,'')
})

test('an unsupported or mismatched API result cannot silently confirm disclosure',async()=>{
 for(const profile of [{nickname:'名前'},{nickname:'名前',revealName:false}]){
  const h=profileHarness({nickname:'名前'},{request:async()=>({profile})})
  await h.context.showProfile()
  h.checkbox.checked=true
  await h.checkbox.onchange()
  assert.equal(h.calls[0].params.revealName,true)
  assert.equal(h.checkbox.checked,false)
  assert.notEqual(h.error.textContent,'')
  assert.match(h.status.textContent,/保存を確認できません/)
  assert.equal(h.context.joins,0)
  assert.equal(h.dialog.open,true)
  assert.equal(h.checkbox.disabled,false)
  assert.equal(h.save.disabled,false)
 }
})

test('a stale form never writes an autosave completion or error into a replacement profile dialog',async()=>{
 for(const fails of [false,true]){
  let release
  const gate=new Promise(resolve=>{release=resolve})
  const h=profileHarness({nickname:'名前'},{request:async()=>{await gate;if(fails)throw Error('古いリクエストの失敗')}})
  await h.context.showProfile()
  const old=h.current
  h.checkbox.checked=true
  const saving=h.checkbox.onchange()
  await h.context.showProfile()
  const fresh=h.current
  assert.equal(old.form.isConnected,false)
  const status=fresh.status.textContent
  release()
  await saving
  assert.equal(h.current,fresh)
  assert.equal(fresh.checkbox.checked,false)
  assert.equal(fresh.status.textContent,status)
  assert.equal(fresh.error.textContent,'')
  assert.equal(fresh.save.disabled,false)
  assert.equal(fresh.checkbox.disabled,false)
 }
})

test('account changes or a closed dialog ignore pending autosave results',async()=>{
 for(const reason of ['account','close'])for(const fails of [false,true]){
  let release
  const gate=new Promise(resolve=>{release=resolve})
  const h=profileHarness({nickname:'名前'},{request:async()=>{await gate;if(fails)throw Error('古いリクエストの失敗')}})
  await h.context.showProfile()
  h.checkbox.checked=true
  const saving=h.checkbox.onchange()
  const status=h.status.textContent
  if(reason==='account')h.setKey('different-profile-key')
  else h.dialog.close()
  await h.checkbox.onchange()
  await h.form.onsubmit({preventDefault(){}})
  assert.equal(h.calls.length,1)
  release()
  await saving
  assert.equal(h.status.textContent,status)
  assert.equal(h.error.textContent,'')
  assert.equal(h.context.joins,0)
 }
})

test('new-player registration still starts a requested match with the private default',async()=>{
 const h=profileHarness()
 await h.context.showProfile(true)
 h.input.value='新しい人'
 await h.form.onsubmit({preventDefault(){}})
 assert.equal(h.calls[0].op,'register')
 assert.equal(Object.hasOwn(h.calls[0].params,'revealName'),false)
 assert.equal(h.profile.revealName,false)
 assert.equal(h.context.joins,1)
 assert.equal(h.dialog.open,false)
})

const seats=Object.freeze(['You','A','B','C','墓地','墓地'])
const namingFunctions=['escapeHtml','displayName','seatName','resetResultNames']
const resultNames=['公開する本人',null,'<b>&"\'',null]
function naming(bindings={}){
 return browser(namingFunctions,{
  seats,soloMatch:false,resultNamesVisible:false,judgement:{resultNames:[...resultNames]},...bindings
 })
}

test('received names stay hidden until the final result and anonymous seats match',()=>{
 const context=naming()
 for(let i=0;i<4;i++){
  assert.equal(context.displayName(i),seats[i])
  assert.equal(context.seatName(i),seats[i])
 }
 context.resultNamesVisible=true
 assert.equal(context.displayName(0),resultNames[0])
 assert.equal(context.displayName(1),'（非公開）')
 assert.equal(context.displayName(2),resultNames[2])
 assert.equal(context.displayName(3),'（非公開）')
 assert.equal(context.displayName(4),'墓地')
 assert.equal(context.displayName(5),'墓地')
 const markup=context.seatName(2)
 assert.ok(markup.includes('&lt;b&gt;&amp;'))
 assert.doesNotMatch(markup,/<b>&/)
 assert.doesNotMatch(markup,/<small>/)
 assert.ok(markup.includes('&quot;'))
 assert.ok(markup.includes('&#39;')||markup.includes('&#039;')||markup.includes('&apos;'))
 assert.deepEqual(seats,['You','A','B','C','墓地','墓地'])
})

test('missing old-server names and offline CPU names safely remain private',()=>{
 const context=naming({soloMatch:true,resultNamesVisible:true,judgement:{}})
 for(let i=0;i<4;i++){
  assert.equal(context.displayName(i),'（非公開）')
  assert.doesNotMatch(context.seatName(i),/CPU|AI/)
 }
})

test('only public names receive valid public point totals',()=>{
 const context=naming({resultNamesVisible:true,judgement:{resultNames:['公開する人',null,'ゼロの人',null],resultPoints:[123,999,0,456]}})
 assert.equal(context.displayName(0),'公開する人（123pt）')
 assert.equal(context.displayName(1),'（非公開）')
 assert.equal(context.displayName(2),'ゼロの人（0pt）')
 assert.equal(context.displayName(3),'（非公開）')
 for(const points of [-1,1.5,Infinity,NaN,'123',null,undefined,Number.MAX_SAFE_INTEGER+1]){
  context.judgement.resultPoints[0]=points
  assert.equal(context.displayName(0),'公開する人')
 }
 context.judgement.resultPoints[0]=Number.MAX_SAFE_INTEGER
 assert.equal(context.displayName(0),'公開する人（'+Number.MAX_SAFE_INTEGER+'pt）')
 context.resultNamesVisible=false
 assert.equal(context.displayName(0),'You')
})

test('new online, offline, home, and resumed views discard the previous names',()=>{
 for(const operation of ['start','joinMatch','home','renderMatch']){
  const node=element(),main=element()
  const context=browser([...namingFunctions,operation],{
   seats,players:[0,1,2,3],soloMatch:false,resultNamesVisible:true,
   judgement:{resultNames:[...resultNames]},net:null,main,dlg:{open:false},
   retryPortraits(){},endReview(){},disconnect(){},stopClock(){},effect(){},storeSession(){},
   showNight(){},syncMatch(){},waitButton(){},showNameRevealNotice(){},setTimeout(){},
   $:()=>node,ids:[0,1,2,3,4,5],card:()=>'',button:()=>'',rank:i=>Math.min(i,4)
  })
  if(operation==='joinMatch')context.joinMatch({token:'saved-session'})
  else if(operation==='renderMatch')context.renderMatch({phase:0,card:0})
  else context[operation]()
  assert.equal(context.resultNamesVisible,false,operation+' must hide old result names')
  assert.equal(context.judgement,null,operation+' must discard the old result')
  for(let i=0;i<4;i++)assert.equal(context.displayName(i),seats[i],operation+' seat '+i)
 }
})

function verdictHarness(){
 const rows=Array.from({length:4},element),board=element(),title=element(),actions=element(),label=element()
 const nodes={'.board':board,'main h2':title,'.actions':actions,'.turnHelp':element(),'#exit':element()}
 board.querySelectorAll=()=>rows
 board.querySelector=()=>label
 const waits=[]
 const judgement={votes:[1,2,3,0],out:[2],won:true,outcome:'村人サイドの勝利',tied:false,resultNames:[...resultNames],resultPoints:[123,999,0,456]}
 const context=browser([...namingFunctions,'showVerdict'],{
  seats,players:[0,1,2,3],soloMatch:false,resultNamesVisible:false,judgement,
  claims:[0,1,2,3],final:[0,1,2,3,4,5],coLabels:['エマ','ココ','ミリア','シェリー','ナノカ','ヒロ'],
  N:['村人','占い師','怪盗','墓荒らし','人狼'],rank:i=>Math.min(i,4),
  $:selector=>nodes[selector],img:i=>'<img data-role="'+i+'">',effect(){},showScore(){},
  button:label=>'<button>'+label+'</button>',pause:()=>new Promise(resolve=>waits.push(resolve))
 })
 return {context,judgement,waits,rows,board,title,label}
}

test('the ballot and verdict animations keep seat labels until victory is shown',async()=>{
 const {context,judgement,waits,rows,title}=verdictHarness()
 const finished=context.showVerdict(judgement)
 let stages=0
 while(waits.length){
  assert.equal(context.resultNamesVisible,false)
  assert.notEqual(title.textContent,'あなたの勝利')
  for(const [i,row] of rows.entries()){
   assert.match(row.innerHTML,new RegExp('<em>'+seats[i]))
   assert.ok(!row.innerHTML.includes(resultNames[0]))
   assert.doesNotMatch(row.innerHTML,/非公開|&lt;b&gt;|123pt|999pt|0pt|456pt/)
  }
  waits.shift()()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(++stages<20,'The result animation must finish')
 }
 await finished
 assert.ok(stages>=4,'The test must exercise the ballot reveal steps')
 assert.equal(title.textContent,'あなたの勝利')
 assert.equal(context.resultNamesVisible,true)
 assert.ok(rows[0].innerHTML.includes(resultNames[0]+'<span class="resultPoints">（123pt）</span>'))
 assert.match(rows[1].innerHTML,/（非公開）/)
 assert.ok(rows[2].innerHTML.includes('&lt;b&gt;&amp;'))
 assert.ok(rows[2].innerHTML.includes('（0pt）'))
 assert.match(rows[3].innerHTML,/（非公開）/)
 assert.ok(rows.every(row=>row.disabled===false))
})

test('an obsolete verdict cannot reveal names again after the view is reset',async()=>{
 const {context,judgement,waits,board,label}=verdictHarness()
 const finished=context.showVerdict(judgement)
 let reset=false,stages=0
 while(waits.length){
  if(label.textContent==='本当の役職'){
   context.resetResultNames()
   board.isConnected=false
   reset=true
  }
  waits.shift()()
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(++stages<20)
 }
 await finished
 assert.equal(reset,true,'Reset the view during the last asynchronous reveal step')
 assert.equal(context.resultNamesVisible,false)
 assert.equal(context.judgement,null)
})

test('finished details and speaker headings use safe names while logs keep their original seats',()=>{
 let output=''
 const context=browser([...namingFunctions,'seatRow','speakerLog','voteDetails'],{
  seats,players:[0,1,2,3],soloMatch:false,resultNamesVisible:true,
  judgement:{resultNames:[...resultNames],resultPoints:[123,999,0,456],votes:[1,2,3,0],out:[2],won:true,outcome:'村人サイドの勝利',tied:false},
  claims:[0,1,2,3],first:[0,1,2,3,4,5],final:[0,1,2,3,4,5],
  logs:[['Aはエマ','Bはエマ','Aはココ','Cはミリア']],rounds:['夜の報告'],speechTone:()=>'',
  N:['村人','占い師','怪盗','墓荒らし','人狼'],rank:i=>Math.min(i,4),img:()=>'<img>',
  button:label=>'<button>'+label+'</button>',modal:body=>{output=body},page:(phase,title,body)=>{output=body}
 })
 context.speakerLog(2)
 assert.ok(output.includes('&lt;b&gt;&amp;'))
 assert.ok(output.includes('（0pt）'))
 assert.doesNotMatch(output,/<b>&/)
 assert.ok(output.includes('Aはココ'),'Historical statements must keep their original seat coordinates')
 context.speakerLog(1)
 assert.match(output,/（非公開）/)
 assert.doesNotMatch(output,/999pt/)
 context.voteDetails()
 assert.ok(output.includes(resultNames[0]+'<span class="resultPoints">（123pt）</span>'))
 assert.ok(output.includes('&lt;b&gt;&amp;'))
 assert.doesNotMatch(output,/<b>&/)
 assert.doesNotMatch(output,/999pt|456pt/)
 assert.ok((output.match(/（非公開）/g)||[]).length>=2)
 assert.ok(output.includes('墓地'))
})

test('the finished network view keeps names and points after disconnecting',()=>{
 let shown
 const context=browser([...namingFunctions,'renderMatch'],{
  seats,players:[0,1,2,3],soloMatch:false,resultNamesVisible:true,judgement:{resultNames:['前回の名前']},net:{phase:7},
  rank:i=>Math.min(i,4),claimLabels:['村人','占い師','怪盗','墓荒らし','人狼','人狼'],
  predictionLine:()=>'',appealText:()=>'',tally:votes=>({votes}),
  disconnect(){context.net=null},trial(){assert.equal(context.resultNamesVisible,false)},stopClock(){},
  showVerdict:result=>{shown=result}
 })
 const data={phase:8,card:0,claims:[0,1,2,3],lines:['行動なし','Aはエマ','Bと交換','墓地と交換'],
  guesses:Array.from({length:4},()=>({values:[7,7,7,7],star:null})),plans:[[1,2],[2,3],[3,0],[0,1]],
  first:[0,1,2,3,4,5],final:[0,1,2,3,4,5],record:[],votes:[1,2,3,0],
  resultNames:[...resultNames],resultPoints:[123,null,0,null]}
 context.renderMatch(data)
 assert.equal(context.net,null)
 assert.equal(context.judgement,shown)
 assert.deepEqual(Array.from(shown.resultNames),resultNames)
 assert.deepEqual(Array.from(shown.resultPoints),[123,null,0,null])
 assert.equal(context.displayName(0),'You','Receiving the result must not reveal it before the animation')
 context.renderMatch({...data,resultNames:undefined,resultPoints:undefined})
 assert.deepEqual(Array.from(shown.resultNames),[null,null,null,null])
 assert.deepEqual(Array.from(shown.resultPoints),[null,null,null,null])
})

function noticeHarness(storage=new Map(),initial={}){
 const messages=[],dialog={open:false}
 const context=browser(['nameRevealNoticeKey','showNameRevealNotice'],{
  nameRevealNoticeShown:false,net:null,dlg:dialog,onTitle:true,
  $:()=>context.onTitle?{}:null,
  localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
  modal(body,controls){messages.push({body,controls});dialog.open=true},
  button:(label,action)=>label+' '+action,...initial
 })
 return {context,messages,dialog,storage}
}

test('the optional disclosure notice appears once and describes only the requested feature',()=>{
 const h=noticeHarness()
 h.context.showNameRevealNotice()
 assert.equal(h.messages.length,1)
 const {body,controls}=h.messages[0]
 assert.match(body,/名前とポイント/)
 assert.match(body,/任意/)
 assert.match(body,/プロフィール/)
 assert.match(body,/自動で保存/)
 assert.doesNotMatch(body,/チェックを入れて「保存」/)
 assert.match(body,/You・A・B・C/)
 assert.doesNotMatch(body,/CPU|AI|補充|数合わせ/)
 assert.match(controls,/showProfile\(\)/)
 h.dialog.open=false
 h.context.showNameRevealNotice()
 assert.equal(h.messages.length,1)
 const reloaded=noticeHarness(h.storage)
 reloaded.context.showNameRevealNotice()
 assert.equal(reloaded.messages.length,0)
})

test('the notice never interrupts a game, another dialog, or a non-title screen',()=>{
 for(const blocked of ['game','dialog','screen']){
  const h=noticeHarness()
  if(blocked==='game')h.context.net={recovering:true}
  if(blocked==='dialog')h.dialog.open=true
  if(blocked==='screen')h.context.onTitle=false
  h.context.showNameRevealNotice()
  assert.equal(h.messages.length,0,blocked)
  assert.equal(h.storage.size,0,'A blocked notice must remain available later')
  h.context.net=null
  h.dialog.open=false
  h.context.onTitle=true
  h.context.showNameRevealNotice()
  assert.equal(h.messages.length,1,blocked+' can show after returning home')
 }
})
