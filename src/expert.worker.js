import {expertAction} from './expert-cpu.js';
self.onmessage=({data})=>self.postMessage(expertAction(data,1,Math.random,{masked:true}));
