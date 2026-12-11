import {roster,items,colors,types} from './data.js';
import {normalizeTeamLoadouts,configuredMoves} from './build-loadout.js';
import {normalizeTraining} from './training.js';

export function buildImageEntries(party){
 const ids=(party.ids??[]).filter(id=>roster.some(c=>c.id===id)).slice(0,6);
 const loadouts=normalizeTeamLoadouts(ids,party.loadouts??{});
 return Array.from({length:6},(_,i)=>{
  const c=roster.find(c=>c.id===ids[i]);
  if(!c)return null;
  const loadout=loadouts[c.id],training=normalizeTraining(c,party.training?.[c.id]);
  return {id:c.id,name:c.name,color:c.color,types:c.types,ability:loadout.ability,
   item:items[loadout.item]?.name??'持ち物なし',
   moves:configuredMoves(c,loadout).map(m=>m?{name:m.name,type:m.type}:null),
   points:training.points,nature:training.nature};
 });
}
const OUTPUT_SCALE=2;
const buildLayoutSize=mobile=>mobile?{width:1600,height:900}:{width:1500,height:1000};
export const buildImageSize=mobile=>{
 const {width,height}=buildLayoutSize(mobile);
 return {width:width*OUTPUT_SCALE,height:height*OUTPUT_SCALE};
};
const fontFamily='"Hiragino Sans","Yu Gothic","Meiryo","Noto Sans JP",sans-serif';
function rect(ctx,x,y,w,h,r){
 r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
}
function panel(ctx,x,y,w,h,r,fill,stroke){
 rect(ctx,x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke()}
}
function text(ctx,value,x,y,maxWidth,size,color='#f3effa',weight=700,align='left'){
 const str=String(value??'');ctx.textAlign=align;ctx.textBaseline='middle';
 let actual=size;ctx.font=weight+' '+actual+'px '+fontFamily;
 while(actual>12&&ctx.measureText(str).width>maxWidth){actual--;ctx.font=weight+' '+actual+'px '+fontFamily}
 ctx.fillStyle=color;ctx.fillText(str,x,y,maxWidth);
}
function loadPortrait(id){
 return new Promise((resolve,reject)=>{
  const image=new Image(),timer=setTimeout(()=>reject(Error('キャラクター画像の読み込みがタイムアウトしました')),12000);
  image.onload=()=>{clearTimeout(timer);resolve(image)};
  image.onerror=()=>{clearTimeout(timer);reject(Error('キャラクター画像を読み込めませんでした'))};
  image.src='/characters/'+encodeURIComponent(id)+'.png';
 });
}
function portrait(ctx,img,x,y,w,h){
 const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
 const dw=img.naturalWidth*scale,dh=img.naturalHeight*scale;
 ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
}
function card(ctx,entry,image,x,y,w,h,index){
 const accent=entry?.color||'#645a7e';
 const bg=ctx.createLinearGradient(x,y,x+w,y+h);bg.addColorStop(0,accent+'24');bg.addColorStop(1,'#191626');
 panel(ctx,x,y,w,h,15,bg,accent+'b3');
 if(!entry){
  text(ctx,'0'+(index+1),x+20,y+27,w-40,16,'#998caf');
  text(ctx,'未選択',x+w/2,y+h/2,w-40,25,'#9389a8',600,'center');return;
 }
 const pad=17,inner=w-2*pad,top=y+pad;
 text(ctx,entry.name,x+pad,top+15,inner-38,30);
 text(ctx,'0'+(index+1),x+w-pad,top+15,32,17,accent,700,'right');
 let tx=x+pad;
 for(const type of entry.types){
  const tw=84;panel(ctx,tx,top+36,tw,25,6,colors[type]||'#665c7c');text(ctx,types[type]||type,tx+tw/2,top+48.5,tw-6,15,'#fff',700,'center');tx+=tw+5;
 }
 const bodyY=top+73,trainingY=y+h-65,bodyH=trainingY-bodyY-10;
 const portraitW=Math.round(inner*.36),rightX=x+pad+portraitW+10,rightW=inner-portraitW-10;
 const glow=ctx.createRadialGradient(x+pad+portraitW/2,bodyY+bodyH*.55,0,x+pad+portraitW/2,bodyY+bodyH*.55,portraitW*.75);
 glow.addColorStop(0,accent+'45');glow.addColorStop(1,accent+'00');
 ctx.fillStyle=glow;ctx.fillRect(x+pad,bodyY,portraitW,bodyH);
 portrait(ctx,image,x+pad,bodyY,portraitW,bodyH);
 text(ctx,'特性',rightX,bodyY+10,48,16,'#b5a9cb');
 text(ctx,entry.ability,rightX+49,bodyY+10,rightW-49,21);
 text(ctx,'持ち物',rightX,bodyY+39,48,15,'#b5a9cb');
 text(ctx,entry.item,rightX+49,bodyY+39,rightW-49,20,'#f3d280');
 const moveY=bodyY+58,moveH=Math.min(35,(bodyH-58-3*5)/4);
 for(let i=0;i<4;i++){
  const move=entry.moves[i],my=moveY+i*(moveH+5);
  panel(ctx,rightX,my,rightW,moveH,5,'#29243a');
  panel(ctx,rightX,my,5,moveH,2,move?colors[move.type]||'#74698c':'#514961');
  text(ctx,move?.name??'未設定',rightX+14,my+moveH/2,rightW-24,21,move?'#f3effa':'#9389a8',move?700:500);
 }
 const lineY=trainingY;ctx.strokeStyle='#6c608950';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x+pad,lineY);ctx.lineTo(x+w-pad,lineY);ctx.stroke();
 const labels=['H','A','B','C','D','S'];
 text(ctx,'育成',x+pad,lineY+20,46,15,'#b5a9cb');
 const cellW=(inner-51)/6;
 for(let i=0;i<6;i++){
  const cx=x+pad+51+cellW*(i+.5),nature=entry.nature[i],mark=nature===110?'▲':nature===90?'▼':'';
  const tint=nature===110?'#ffabb4':nature===90?'#91c5ff':'#b5a9cb';
  text(ctx,labels[i]+mark,cx,lineY+16,cellW-2,15,tint,700,'center');
  text(ctx,entry.points[i],cx,lineY+39,cellW-2,23,'#f3effa',800,'center');
 }
}
export async function renderBuildImage({name,party,mobile=false}){
 const entries=buildImageEntries(party);
 const images=await Promise.all(entries.map(e=>e?loadPortrait(e.id):null));
 if(document.fonts?.ready)await document.fonts.ready;
 const {width,height}=buildLayoutSize(mobile);
 const output=buildImageSize(mobile);
 const canvas=document.createElement('canvas');canvas.width=output.width;canvas.height=output.height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('画像を作成できませんでした');
 ctx.scale(OUTPUT_SCALE,OUTPUT_SCALE);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 const bg=ctx.createLinearGradient(0,0,width,height);bg.addColorStop(0,'#28203b');bg.addColorStop(.52,'#14111f');bg.addColorStop(1,'#21192d');ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
 ctx.fillStyle='#ffffff0a';for(let x=10;x<width;x+=18)for(let y=10;y<height;y+=18)ctx.fillRect(x,y,2,2);
 const pad=28,gap=14,top=82,bottom=42;
 text(ctx,name||'構築',pad,43,width-2*pad-440,34);
 text(ctx,'まのさばポケモン',width-pad,42,420,25,'#cbb8f3',700,'right');
 const w=(width-2*pad-2*gap)/3,h=(height-top-bottom-gap)/2;
 entries.forEach((entry,i)=>card(ctx,entry,images[i],pad+(i%3)*(w+gap),top+Math.floor(i/3)*(h+gap),w,h,i));
 text(ctx,'育成 H / A / B / C / D / S　　▲ 性格上昇　▼ 性格下降',pad,height-19,width-2*pad,16,'#b5a9cb',500);
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNGの生成に失敗しました')),'image/png'));
}
