import test from 'node:test';
import assert from 'node:assert/strict';
import {moderate} from '../moderation.mjs';
import {createService} from '../fidle.mjs';
test('only the signed-in owner can delete or suspend writers',()=>{
  const owner = {id:'me',saved:['p']};
  const writer = {id:'other',saved:['p'],name:'me'};
  const state = {users:{me:owner,other:writer},usernames:new Map([['me','owner'],['other','other']]),posts:[{id:'p'}],sessions:{
    account:{userId:'other',expires:Date.now()+60000},guest:{userId:'other',expires:Date.now()+60000,guest:true}
  }};
  const env = {FIDLE_OWNER_ID:'me'};
  const update = (operation,id) => moderate(state,owner,true,env,'POST',{operation,id});
  assert.throws(()=>moderate(state,owner,true,{},'GET'),/Owner/);
  assert.throws(()=>moderate(state,owner,false,env,'GET'),/Owner/);
  assert.throws(()=>moderate(state,writer,true,env,'POST',{operation:'delete',id:'p'}),/Owner/);
  assert.throws(()=>update('ban','me'),/owner/);
  update('ban','other');
  const service = createService(state);
  assert.throws(()=>service.authenticate('account',true),/banned/);
  assert.throws(()=>service.authenticate('guest'),/banned/);
  update('unban','other');
  assert.equal(service.authenticate('account',true).user.id,'other');
  update('delete','p');
  assert.deepEqual(state.posts,[]);
  assert.deepEqual(writer.saved,[]);
});
test('only the owner can remove a global message, preserving chat positions',()=>{
  const state = {usernames:new Map([['a','admin'],['b','reader']]),chatPage:{cursor:101},chats:{global:[{id:'m',text:'bad'},{id:'n',text:'next'}]}};
  const remove = (id,position=101)=>moderate(state,{id},true,{FIDLE_OWNER_ID:'a'},'POST',{operation:'remove-global',id:'m',position});
  assert.throws(()=>remove('b'),/Owner/);
  assert.throws(()=>remove('a',102),/available/);
  assert.equal(state.chats.global[0].text,'bad');
  remove('a');
  assert.equal(state.redaction.message.text,'');
  assert.equal(state.chats.global[1].text,'next');
  assert.throws(()=>remove('a'),/available/);
});
