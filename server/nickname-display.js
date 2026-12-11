function inspectNickname(nickname){
 let stripped=typeof nickname==='string'?nickname:'',sawBot=false,sawQuote=false;
 for(;;){
  const previous=stripped;
  stripped=stripped.replace(/bot/gi,()=>{sawBot=true;return ''})
   .replace(/名言/g,()=>{sawQuote=true;return ''});
  if(stripped===previous)return {targeted:sawBot&&sawQuote,stripped};
 }
}

export function opponentNickname(nickname,viewerNickname){
 if(typeof nickname!=='string')return nickname;
 const opponent=inspectNickname(nickname);
 return opponent.targeted&&!inspectNickname(viewerNickname).targeted?opponent.stripped:nickname;
}
