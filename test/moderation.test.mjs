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
