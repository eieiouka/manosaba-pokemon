import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installButtonSounds} from '../src/sounds.js';
test('one click sound for enabled buttons across screens, none for disabled or other elements',t=>{
 const original=globalThis.Audio;let audio,handler,plays=0;
 globalThis.Audio=class{constructor(src){this.src=src;audio=this;}play(){plays++;return Promise.resolve()}pause(){}};
 t.after(()=>{if(original===undefined)delete globalThis.Audio;else globalThis.Audio=original});
 const root={addEventListener(type,fn,capture){assert.equal(type,'click');assert(capture);handler=fn},removeEventListener(type,fn,capture){assert.equal(fn,handler);handler=null}};
 const stop=installButtonSounds(root);
 assert.equal(audio.src,'/sounds/ui/button-click-v2.mp3');
 const button={disabled:false,getAttribute:()=>null};
 handler({target:{closest:()=>button}});handler({target:{closest:()=>button}});
 handler({target:{closest:()=>({...button,disabled:true})}});handler({target:{closest:()=>({...button,getAttribute:()=> 'true'})}});handler({target:{closest:()=>null}});
 assert.equal(plays,2);assert.equal(audio.currentTime,0);stop();assert.equal(handler,null);
});
