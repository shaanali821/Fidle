import test from 'node:test';
import assert from 'node:assert/strict';
import {notifications,recordActivity} from '../notifications.mjs';

test('writer activity respects visibility, self reactions, unlikes and read state',()=>{
  const a={id:'a'}, b={id:'b',name:'Reader'};
  const post={id:'p',userId:'a',text:'Poem',likes:['b'],replies:[{id:'r',text:'Reply'}],
    suggestions:[{id:'s',text:'Edit'}],reports:[{id:'flag',reason:'Spam',time:1}]};
  const state={users:{a,b},usernames:new Map([['a','alice'],['b','bob']]),communities:[],posts:[post]};
  const inbox=(user,ids)=>notifications(state,user,true,{FIDLE_OWNER_ID:'b'},ids?'POST':'GET',{ids}).body.items;
  recordActivity(state,a,'like','p');
  assert.deepEqual(inbox(a),[]);
  for (const kind of ['like','reply','suggestion']) recordActivity(state,b,kind,'p');
  assert.equal(inbox(a).length,3);
  assert.ok(!inbox(a).some(x=>x.kind==='report'));
  assert.deepEqual(inbox(b).map(x=>x.kind),['report']);
  inbox(a,['r']);
  assert.deepEqual(inbox(a).filter(x=>x.read).map(x=>x.id),['r']);
  post.likes=[];
  recordActivity(state,b,'like','p');
  assert.equal(inbox(a).length,2);
  post.communityId='private';
  assert.deepEqual(inbox(a),[]);
  state.posts=[];
  assert.deepEqual(inbox(b),[]);
  assert.throws(()=>notifications(state,a,false,{},'GET'),/Sign in/);
});
