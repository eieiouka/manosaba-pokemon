import {roster} from './data.js';
import {damageRange,makeTeam} from './battle.js';
// The opponent's hidden training, held item and unrevealed moves never enter
// this estimate. Reconstruct only public species and battle information.
export function onlineDamageRange(state,m){
 const b=state?.battle,a=b?.own?.[b.ownActive],p=b?.enemy;
 const unknown={label:'',min:null,max:null};
 if(!a||!p||!m)return unknown;
 if(m.freezeStatus&&(p.status||p.types?.includes('ice')||p.substitute))return {label:'失敗',min:0,max:0};
 if(m.category==='status')return {label:'変化',min:null,max:null};
 const species=roster.find(c=>c.id===p.id);
 if(!species)return unknown;
 const [d]=makeTeam([species.id]);
 d.ability=p.ability??(species.ability==='せんりがん'?'せんりがん':null);d.revealedAbility=!!p.ability;
 d.item=p.activeItem??null;d.revealedItem=d.item;
 d.types=p.types??species.types;d.stages=p.stages??[0,0,0,0,0,0];
 d.status=p.status??null;d.reflect=p.reflect??b.reflect?.[1-state.side]??0;d.lightScreen=p.lightScreen??b.lightScreen?.[1-state.side]??0;
 d.airborneMove=p.airborne?0:null;d.subHp=p.substitute?Math.floor(d.maxHp/4):0;d.itemsSuppressed=!!b.magicRoom;d.faintCount=p.faintCount??0;d.hp=Math.ceil(d.maxHp*(p.hpPercent??100)/100);
 if(m.endeavor&&d.fixedHp==null){if(p.types?.includes('ghost')&&a.ability!=='むこせい'&&d.ability!=='むこせい')return {label:'無効',min:0,max:0};return {label:'HP差',min:null,max:null};}
 const enemyTeam=[d,...(b.enemySeen??[]).filter(c=>c.id!==p.id).map(c=>({hp:c.fainted?0:1}))];
 const teams=state.side===1?[enemyTeam,b.own]:[b.own,enemyTeam];
 const field={teams,active:state.side===1?[0,b.ownActive]:[b.ownActive,0],psychicTerrain:b.psychicTerrain??0,mistyTerrain:b.mistyTerrain??0,grassyTerrain:b.grassyTerrain??0,electricTerrain:b.electricTerrain??0,stickyWeb:b.stickyWeb??[false,false],spikes:b.spikes??[0,0],toxicSpikes:b.toxicSpikes??[0,0],deathCount:b.deathCount,magicRoom:b.magicRoom??0,gravity:b.gravity??0,trickRoom:b.trickRoom??0,stealthRock:b.stealthRock??[false,false]};
 return damageRange(field,a,d,m);
}


