import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {handlePush,notifyMessage,pushEndpoint} from '../push.mjs';
import {sessionKey} from '../accounts.mjs';

async function fixture(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  for (const file of ['0000_fidle','0001_auth_limits','0007_browser_push']) {
    sqlite.exec(await readFile(new URL('../drizzle/'+file+'.sql',import.meta.url),'utf8'));
  }
  class Statement {
    constructor(sql,args=[]) { this.sql=sql; this.args=args; }
    bind(...args) { return new Statement(this.sql,args); }
    first() { return sqlite.prepare(this.sql).get(...this.args) ?? null; }
    all() { return {results:sqlite.prepare(this.sql).all(...this.args)}; }
    run() { return {meta:{changes:sqlite.prepare(this.sql).run(...this.args).changes}}; }
  }
  const DB = {prepare:sql=>new Statement(sql),batch:statements=>{
    sqlite.exec('BEGIN');
    try { const result=statements.map(s=>s.run()); sqlite.exec('COMMIT'); return result; }
    catch(error) { sqlite.exec('ROLLBACK'); throw error; }
  }};
  const account = async () => {
    const id=crypto.randomUUID(),token=crypto.randomUUID();
    const put=sqlite.prepare('INSERT INTO fidle_records(kind,id,value) VALUES(?,?,?)');
    put.run('user',id,JSON.stringify({id,name:'Test writer'}));
    put.run('account','username:'+id,JSON.stringify({userId:id}));
    put.run('session',await sessionKey(token),JSON.stringify({userId:id,expires:Date.now()+60000}));
    return {id,credentials:{token,accountCookie:true}};
  };
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const jwk=await crypto.subtle.exportKey('jwk',keys.privateKey);
  const env={DB,VAPID_PUBLIC_KEY:Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('base64url'),VAPID_PRIVATE_KEY:jwk.d};
  const clientKeys=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
  const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',expirationTime:null,keys:{
    p256dh:Buffer.from(await crypto.subtle.exportKey('raw',clientKeys.publicKey)).toString('base64url'),
    auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url')}};
  const api=(person,data)=>handlePush(new Request('https://fidle.test/api/push',data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : undefined),env,person.credentials);
  return {sqlite,env,subscription,account,api};
}

test('browser push is authenticated, uses the push service, and retires expired subscriptions',async t=>{
  const f=await fixture(t), owner=await f.account(), other=await f.account();
  await assert.rejects(f.api({credentials:{}},{action:'subscribe',subscription:f.subscription}),/Sign in/);
  await assert.rejects(f.api(owner,{action:'subscribe',userId:other.id,subscription:f.subscription}),/account changed/);
  assert.equal((await f.api(owner)).body.publicKey,f.env.VAPID_PUBLIC_KEY);
  assert.equal((await f.api(owner,{action:'subscribe',subscription:f.subscription})).body.subscribed,true);
  await f.api(other,{action:'unsubscribe',endpoint:f.subscription.endpoint});
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS count FROM fidle_push_subscriptions').get().count,1);
  await assert.rejects(f.api(other,{action:'test',endpoint:f.subscription.endpoint}),/Enable notifications/);
  let sends=0;
  await notifyMessage(f.env,{recipientId:owner.id,senderId:other.id,request:false},async (endpoint,options)=>{
    sends++;
    assert.equal(endpoint,f.subscription.endpoint);
    assert.equal(options.redirect,'error');
    assert.equal(options.method,'POST');
    assert.ok(options.body.byteLength > 0);
    const headers=new Headers(options.headers);
    assert.equal(headers.get('Content-Encoding'),'aes128gcm');
    assert.match(headers.get('Authorization'),/^vapid /);
    return new Response(null,{status:201});
  });
  assert.equal(sends,1);
  f.sqlite.prepare("UPDATE fidle_records SET value=json_set(value,'$.expires',0) WHERE kind='session' AND id=?").run(await sessionKey(owner.credentials.token));
  await notifyMessage(f.env,{recipientId:owner.id,senderId:other.id},async ()=>{sends++; return new Response(null,{status:201});});
  assert.equal(sends,1);
  f.sqlite.prepare("UPDATE fidle_records SET value=json_set(value,'$.expires',?) WHERE kind='session' AND id=?").run(Date.now()+60000,await sessionKey(owner.credentials.token));
  await notifyMessage(f.env,{recipientId:owner.id,senderId:other.id},async ()=>new Response(null,{status:410}));
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS count FROM fidle_push_subscriptions').get().count,0);
});

test('push subscriptions reject arbitrary destinations and invalid browser keys',async t=>{
  const f=await fixture(t), owner=await f.account();
  for (const endpoint of ['http://fcm.googleapis.com/test','https://localhost/test','https://127.0.0.1/','https://fcm.googleapis.com.evil.test/','https://user:pass@fcm.googleapis.com/','https://fcm.googleapis.com:8443/']) {
    assert.throws(()=>pushEndpoint(endpoint));
  }
  await assert.rejects(f.api(owner,{action:'subscribe',subscription:{...f.subscription,keys:{auth:'bad',p256dh:'bad'}}}),/Invalid notification/);
  for (let n=0;n<12;n++) await f.api(owner,{action:'subscribe',subscription:{...f.subscription,endpoint:f.subscription.endpoint+n}});
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS count FROM fidle_push_subscriptions').get().count,10);
});

test('background service worker displays notifications without a page and opens the conversation',async()=>{
  const handlers={}, cache=new Map(),shown=[],opened=[];
  const self={location:{origin:'https://fidle.test'},registration:{scope:'https://fidle.test/',
    showNotification:async (title,options)=>shown.push({title,...options}),getNotifications:async()=>[]},
    navigator:{setAppBadge:async()=>{},clearAppBadge:async()=>{}},
    clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url),claim:async()=>{}},
    addEventListener:(type,handler)=>handlers[type]=handler,skipWaiting:()=>{}};
  const caches={open:async()=>({put:async(k,v)=>cache.set(k,await v.text()),match:async k=>cache.has(k)?new Response(cache.get(k)):undefined})};
  const context=vm.createContext({self,caches,Response,URL});
  vm.runInContext(await readFile(new URL('../public/sw.js',import.meta.url),'utf8'),context);
  const fire=async(type,data)=>{let pending; handlers[type]({...data,waitUntil:p=>{pending=p;}}); await pending;};
  await fire('message',{source:{url:'https://fidle.test/'},data:{type:'fidle-account',userId:'writer'}});
  await fire('push',{data:{json:()=>({userId:'writer',title:'New message',url:'#messages/peer'})}});
  assert.equal(shown.length,1);
  assert.equal(shown[0].data.url,'https://fidle.test/#messages/peer');
  await fire('notificationclick',{notification:{...shown[0],close(){}}});
  assert.deepEqual(opened,['https://fidle.test/#messages/peer']);
  await fire('message',{source:{url:'https://fidle.test/'},data:{type:'fidle-account',userId:null}});
  await fire('push',{data:{json:()=>({userId:'writer',title:'Old account',url:'#messages/peer'})}});
  assert.equal(shown.length,1);
});

test('Messages indicator follows unread count even outside the messaging page',async()=>{
  const badges=[];
  const links=[{badge:null,querySelector(){return this.badge;},append(b){this.badge=b;badges.push(b);},setAttribute(){}}];
  let count=2;
  const context=vm.createContext({Intl,URLSearchParams,Date,document:{hidden:false,querySelectorAll:()=>links,
    createElement:()=>({hidden:true,setAttribute(){}})},state:{user:{signedIn:true,id:'writer'}},
    browserNotifications:{badge(){}},fidleConnection:{request:async()=>({ok:true,json:async()=>({count})})}});
  vm.runInContext(await readFile(new URL('../public/messages.js',import.meta.url),'utf8'),context);
  vm.runInContext('directMessages.poll()',context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(badges[0].hidden,false);
  count=0;
  // Account change clears the old badge immediately and fetches the current count.
  vm.runInContext("state.user.id='other';directMessages.poll()",context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(badges[0].hidden,true);
});
