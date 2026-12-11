import {test} from 'node:test';
import assert from 'node:assert/strict';
import {opponentNickname} from './nickname-display.js';

test('opponent display removes both markers with any ASCII letter case',()=>{
 for(const bot of ['bot','Bot','BOT','bOt','boT','BOt','bOT','BoT']){
  assert.equal(opponentNickname('桜羽エマ名言'+bot,'通常の相手'),'桜羽エマ',bot);
  assert.equal(opponentNickname(bot+'桜羽エマ名言','通常の相手'),'桜羽エマ',bot);
 }
 assert.equal(opponentNickname('名言ROBOT','通常の相手'),'RO');
});

test('opponent display repeatedly removes multiple and nested markers',()=>{
 for(const nickname of [
  '桜羽エマ名Bot言',
  '桜羽エマ名BoBotT言',
  '桜羽エマBo名言t',
  '桜羽エマ名名言言BOT',
  'Bot桜羽名言エマBOT名言',
  '桜羽エマ名B名言ot言'
 ])assert.equal(opponentNickname(nickname,'通常の相手'),'桜羽エマ',nickname);
});

test('names with only one marker remain completely unchanged',()=>{
 for(const nickname of ['桜羽エマ','桜羽エマ名言','桜羽エマBot','桜羽BoBotT','桜羽名名言言エマ','名言','bot',''])
  assert.equal(opponentNickname(nickname,'通常の相手'),nickname);
});

test('both targeted players see the original opponent names',()=>{
 const nickname='桜羽エマ名BoBotT言';
 for(const viewer of ['黒部ナノカ名言Bot','別の名Bot言','別のBo名言t','名言BObotT'])
  assert.equal(opponentNickname(nickname,viewer),nickname,viewer);
 assert.equal(opponentNickname('名Bot言','名言bot'),'名Bot言');
 for(const viewer of ['名言','bot','名言ＢＯＴ'])
  assert.equal(opponentNickname(nickname,viewer),'桜羽エマ',viewer);
});

test('complete removal returns the empty string without a replacement name',()=>{
 for(const nickname of ['名言bot','名Bot言','名B名言ot言','BOT名言bot名言'])
  assert.equal(opponentNickname(nickname,'通常の相手'),'');
});

test('full-width or separated letters do not count as ASCII bot',()=>{
 for(const nickname of ['桜羽エマ名言ＢＯＴ','桜羽エマ名言Ｂot','桜羽エマ名言bｏt','桜羽エマ名言B o t'])
  assert.equal(opponentNickname(nickname,'通常の相手'),nickname);
});

test('unrelated characters, punctuation, spacing and letter case are preserved',()=>{
 assert.equal(opponentNickname('  ✨桜羽 エマ / 名言 bOt！  ','通常の相手'),'  ✨桜羽 エマ /  ！  ');
 assert.equal(opponentNickname('AbC名言Bot-XyZ','通常の相手'),'AbC-XyZ');
});

test('non-string opponent names pass through and non-string viewers are not targeted',()=>{
 for(const nickname of [undefined,null,0,false,{},[]])
  assert.equal(opponentNickname(nickname,'名言Bot'),nickname);
 for(const viewer of [undefined,null,0,false,{},[]])
  assert.equal(opponentNickname('桜羽エマ名Bot言',viewer),'桜羽エマ');
});
