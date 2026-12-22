// Shared by solo and online matches. Only the observer's card, night result
// and public statements enter the inference, never the actual hidden deal.
globalThis.OneNightAI=(()=>{
 const seats=[0,1,2,3],labels=['You','A','B','C','墓地']
 const names=['エマ','ココ','ミリア','シェリー','ナノカ','ヒロ']
 const others=i=>seats.filter(j=>j!==i)
 const pick=values=>values[Math.floor(Math.random()*values.length)]
 const best=(values,score)=>{
  const ranked=values.map(j=>[j,score(j)+Math.random()*.001])
  return ranked.sort((a,b)=>b[1]-a[1])[0][0]
 }
 const deals=[]
 function deal(cards,left){
  if(!left.length){deals.push(cards);return}
  for(const id of left)deal([...cards,id],left.filter(x=>x!==id))
 }
 deal([], [0,1,2,3,4,5])
 function consistent(line,i,cards,thief,grave){
  const id=cards[i]
  if(id===0)return line==='行動なし'
  if(id===1){
   if(line.startsWith('墓地は'))return line==='墓地は'+names[cards[4]]+'と'+names[cards[5]]||line==='墓地は'+names[cards[5]]+'と'+names[cards[4]]
   return others(i).some(j=>line===labels[j]+'は'+names[cards[j]])
  }
  if(id>=4){
   const mate=others(i).find(j=>cards[j]>=4)
   return line===(mate===undefined?'仲間は墓地':labels[mate]+'は'+names[cards[mate]])
  }
  const t=id===2?thief:grave
  return line===labels[Math.min(4,t)]+'と交換して'+names[cards[t]]+'になった'
 }
 function infer(me,id,info,claims,lines){
  const mass=seats.map(()=>Array(6).fill(0)),stolen=seats.map(()=>0)
  let total=0
  for(const cards of deals){
   if(cards[me]!==id)continue
   const thief=cards.indexOf(2),grave=cards.indexOf(3)
   const steals=thief<4?others(thief):[-1],digs=grave<4?[4,5]:[-1]
   for(const t of steals)for(const d of digs){
    if(!consistent(info,me,cards,t,d))continue
    let weight=1/(steals.length*digs.length)
    for(const j of seats){
     if(j===me)continue
     const start=cards[j],match=claims[j]===start
     const trueLine=consistent(lines[j],j,cards,t,d)
     if(start>=4)weight*=match ? (trueLine ? .12 : .03) : claims[j]<4 ? .22 : .015
     else if((start===2&&cards[t]>=4)||(start===3&&cards[d]>=4)){
      // A player who took a wolf often admits the swap but hides the result.
      const sameTarget=lines[j].startsWith(labels[start===2?t:4]+'と交換して')
      weight*=match ? (trueLine ? .09 : sameTarget ? .64 : .19) : .06
     }else weight*=match ? (trueLine ? .96 : .035) : trueLine ? .025 : .008
    }
    total+=weight
    for(const j of seats){
     // The gravedigger still acts at their original seat after a theft.
     const current=j===grave?cards[d]:j===thief?cards[t]:j===t?2:cards[j]
     mass[j][current]+=weight
     if(j===t&&cards[j]>=4)stolen[j]+=weight
    }
   }
  }
  const prob=mass.map(row=>row.map(x=>x/(total||1)))
  return {prob,risk:prob.map(row=>row[4]+row[5]),stolen:stolen.map(x=>x/(total||1))}
 }
 function decide(me,belief,guesses,plans){
  const {risk,prob,stolen}=belief,black=risk[me]>.5,options=others(me)
  const value=j=>black?1-risk[j]:risk[j]
  if(!guesses){
   const star=best(options,value)
   const values=seats.map(j=>{
    if(j===me)return 7
    if(j===star){
     if(!black&&risk[j]>.5&&prob[j][4]>.8)return 4
     if(!black&&risk[j]>.5&&prob[j][5]>.8)return 5
     return 6
    }
    if(!black&&stolen[j]>.65)return 8
    if(!black&&risk[j]>.6)return 6
    const white=best(seats,k=>prob[j][k])
    return prob[j][white]>.52?white:7
   })
   return {values,star}
  }
  const suspicion=j=>options.reduce((sum,k)=>{
   const a=guesses[k]
   const credibility=black?1:1-risk[k]
   return sum+credibility*(a.star===j?1:[4,5,6,9].includes(a.values[j]) ? .5 : 0)
  },0)
  if(!plans){
   const target=best(options,j=>value(j)+suspicion(j)*.17)
   const trust=best(options.filter(j=>j!==target),j=>1-risk[j]-suspicion(j)*.15)
   return {target,trust}
  }
  // Project the announced votes, including both 2-2 and 1-1-1-1.
  return best(options,j=>{
   const counts=seats.map(()=>0)
   for(const k of seats)counts[k===me?j:plans[k].target]++
   const out=seats.filter(k=>counts[k]===Math.max(...counts))
   const two=Math.min(1,Math.max(0,risk.reduce((a,b)=>a+b,0)-1))
   const win=out.length===4?0:out.length===1?risk[out[0]]:two*(1-(1-risk[out[0]])*(1-risk[out[1]]))
   return value(j)+.95*(black?1-win:win)+suspicion(j)*.08+(plans[me].target===j ? .16 : 0)
  })
 }
 function bluff(me,claims,info,options){
  const claim=claims[me]
  if(!claim||claim>=4)return pick(options)
  const prefix=info.includes('と交換して')?info.split('と交換して')[0]:''
  const safe=options.filter(line=>!/交換して(ヒロ|ナノカ)/.test(line))
  const plausible=safe.filter(line=>{
   if(prefix&&!line.startsWith(prefix+'と交換して'))return false
   if(line.startsWith('墓地'))return claims.every(c=>!line.includes(names[c]))
   const j=labels.findIndex(x=>line.startsWith(x))
   return j>=0&&(line.endsWith('は'+names[claims[j]])||line.endsWith('して'+names[claims[j]]+'になった'))
  })
  const same=safe.filter(line=>line.startsWith(prefix))
  return pick(plausible.length?plausible:same.length?same:safe)
 }
 return {infer,decide,bluff}
})()
