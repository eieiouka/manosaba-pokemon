import {limitRatingLoss} from './rating-policy.js';
import {winRewardV3} from './rating-policy-v3.js';
export const CPU_RATING=1000;
// CPU has a fixed rating, never changes it, and draws award no points.
export function cpuRatingChange(own,winner){
 if(winner===0)return Math.round(winRewardV3(own,CPU_RATING)/2);
 if(winner===2)return 0;
 if(winner!==1)throw Error('Invalid CPU result');
 let loss=limitRatingLoss(-Math.max(1,Math.round(32/(1+10**((CPU_RATING-own)/1400)))));
 if(CPU_RATING>own)loss=-Math.round(-loss*2/3);
 return loss;
}
