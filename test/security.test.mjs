import test from 'node:test';
import {sessionKey} from '../accounts.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';

test('sessions, privacy, follower lists, messages, and request limits',async t => {
  const dir = await mkdtemp(join(tmpdir(),'fidle-test-'));
  const providerStub = `
    const fetchProvider = globalThis.fetch;
    globalThis.fetch = (url, options) => {
      if (String(url) === 'https://oauth2.googleapis.com/token') {
        const form = new URLSearchParams(options.body);
        if (form.get('code') === 'bad-client') return Response.json({error:'invalid_client'},{status:401});
        return Response.json({access_token:'local-test-access'});
      }
      if (String(url) === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return Response.json({sub:'local-pages-writer',name:'Pages Writer'});
      }
      return fetchProvider(url,options);
    };
  `;
  const child = spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(providerStub),'server.mjs'],{env:{...process.env,PORT:'0',FIDLE_DATA_DIR:dir,GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-only'},stdio:['ignore','pipe','inherit']});
  const closed = once(child,'exit');
  t.after(async () => {child.kill(); await closed; await rm(dir,{recursive:true,force:true});});
  const lines = createInterface({input:child.stdout});
  const [line] = await once(lines,'line');
  const origin = 'http://127.0.0.1:' + line.match(/port (\d+)/)[1];
  const db = new DatabaseSync(join(dir,'fidle.sqlite'));
  t.after(() => db.close());

  function client() {
    const cookies = new Map();
    return {cookies,async api(path,body,headers = {}) {
      const response = await fetch(origin+'/api/'+path,{
        method:body === undefined ? 'GET' : 'POST',
        headers:{cookie:Array.from(cookies,([k,v]) => k+'='+v).join('; '),'Content-Type':'application/json',...headers},
        body:JSON.stringify(body)
      });
      for (const header of response.headers.getSetCookie()) {
        const [name,value] = header.split(';')[0].split('=');
        if (value) cookies.set(name,value);
        else cookies.delete(name);
      }
      return {status:response.status,body:response.status === 204 ? null : await response.json(),headers:response.headers};
    }};
  }

  const owner = client(), member = client(), visitor = client();
  const first = await owner.api('state');
  assert.equal(first.status,200);
  assert.ok(first.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
  const originalId = first.body.user.id;
  const oldGuest = owner.cookies.get('fidle-guest');
  assert.ok(oldGuest);
  const saved = db.prepare("SELECT id FROM fidle_records WHERE kind='session'").get();
  assert.match(saved.id,/^sha256:/);
  assert.notEqual(saved.id,oldGuest);

  // Model a returning visitor whose profile and room history predate this release.
  const legacy = crypto.randomUUID();
  db.prepare("UPDATE fidle_records SET id=?,value=? WHERE kind='session' AND id=?").run(legacy,JSON.stringify(originalId),saved.id);
  owner.cookies.clear();
  owner.cookies.set('fidle',legacy);
  assert.equal((await owner.api('state')).body.user.id,originalId);
  assert.ok(owner.cookies.has('fidle-guest') && !owner.cookies.has('fidle'));
  assert.equal(db.prepare("SELECT id FROM fidle_records WHERE id=?").get(legacy),undefined);
  const username = 'testwriter', password = crypto.randomUUID();
  const signup = await owner.api('auth/signup',{name:'Writer',username,password});
  assert.equal(signup.body.user.id,originalId);
  assert.equal(signup.body.user.signedIn,true);
  assert.equal(signup.body.user.username,username);
  assert.equal(signup.body.user.handle,username);
  assert.equal(signup.body.user.needsUsername,false);
  const sessionToken = owner.cookies.get('fidle-account');
  const community = (await owner.api('community',{name:'Workshop',description:'Private writing'})).body.communityId;
  assert.ok(community);
  const post = await owner.api('post',{communityId:community,type:'Poetry',text:'A private draft',openToFeedback:'on'});
  assert.equal(post.body.posts.find(item => item.text === 'A private draft').openToFeedback,true);
  const postId = post.body.posts[0].id;
  const outsider = await visitor.api('state');
  assert.equal((await visitor.api("post",{type:"Thought",text:"Guest draft"})).status,401);
  assert.equal((await visitor.api("report",{id:postId,reason:"Spam"})).status,404);
  const publicId = outsider.body.posts[0].id;
  for (const note of ["first","private note"]) {
    const reported = await visitor.api("report",{id:publicId,reason:"Spam",note});
    assert.equal(reported.status,200);
    assert.ok(!JSON.stringify(reported.body).includes("reports"));
  }
  const storedPost = db.prepare("SELECT value FROM fidle_records WHERE kind=? AND id=?").get("post",publicId);
  assert.equal(JSON.parse(storedPost.value).reports.length,1);
  assert.equal(JSON.parse(storedPost.value).reports[0].note,"private note");
  assert.ok(!outsider.body.posts.some(p => p.id === postId));
  assert.ok(!outsider.body.recommendedPostIds.includes(postId));
  assert.ok(!outsider.body.communities.some(g => g.id === community));
  assert.equal((await visitor.api('chat?room='+community)).status,404);
  assert.equal((await visitor.api('reply',{id:postId,text:'hello'})).status,404);
  assert.equal((await visitor.api('invite',{id:community})).status,404);
  const invitation = (await owner.api('invite',{id:community})).body.inviteToken;
  assert.ok(invitation);
  const storedInvitation = db.prepare("SELECT id,value FROM fidle_records WHERE kind='invite'").get();
  assert.ok(!JSON.stringify(storedInvitation).includes(invitation));
  assert.equal((await member.api('accept-invite',{token:invitation})).body.communityId,community);
  assert.equal((await visitor.api('accept-invite',{token:invitation})).status,404);
  const expired = (await owner.api('invite',{id:community})).body.inviteToken;
  db.prepare("UPDATE fidle_records SET value=json_set(value,'$.expires',0) WHERE kind='invite' AND id=?").run(await sessionKey(expired));
  assert.equal((await visitor.api('accept-invite',{token:expired})).status,404);

  const oldMessages = Array.from({length:103},(_,i) => ({id:String(i),userId:originalId,text:'Earlier message '+i,time:1}));
  db.prepare("INSERT INTO fidle_records(kind,id,value) VALUES('chat',?,?)").run(community,JSON.stringify(oldMessages));
  assert.equal((await member.api('chat?room='+community)).body.messages.length,100);
  const chat = await member.api('chat',{room:community,cursor:100,text:'New message'});
  assert.equal(chat.body.messages.length,4);
  assert.deepEqual((await owner.api('chat?room='+community+'&after=100')).body.messages.map(m=>m.text),chat.body.messages.map(m=>m.text));
  assert.equal((await owner.api('profile',{name:'Changed'},{Origin:'https://other.example'})).status,403);
  assert.equal((await owner.api('state')).body.user.name,'Writer');
  db.prepare('INSERT INTO fidle_push_subscriptions(endpoint,user_id,session_key,subscription,created_at,updated_at) VALUES(?,?,?,?,?,?)')
    .run('https://fcm.googleapis.com/test-signout',originalId,await sessionKey(sessionToken),'{}',1,1);
  assert.equal((await owner.api('auth/signout',{})).body.user.signedIn,false);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM fidle_push_subscriptions').get().count,0);
  assert.ok(!owner.cookies.has('fidle-account'));
  const retired = client(); retired.cookies.set('fidle-account',sessionToken);
  assert.equal((await retired.api('state')).body.user.signedIn,false);
  assert.equal((await owner.api('auth/signin',{username,password})).body.user.id,originalId);

  const oauth = await fetch(origin+'/auth/google/start',{redirect:'manual'});
  assert.equal(oauth.status,303);
  const provider = new URL(oauth.headers.get('location'));
  assert.equal(provider.origin,'https://accounts.google.com');
  assert.equal(provider.searchParams.get('code_challenge_method'),'S256');
  assert.equal(provider.searchParams.get('redirect_uri'),origin+'/auth/google/return');
  const abandoned = await fetch(origin+'/auth/google/return',{redirect:'manual'});
  assert.equal(abandoned.headers.get('location'),'/?auth=expired#signin');
  const pages = 'https://shaanali821.github.io';
  const preflight = await fetch(origin+'/api/post',{method:'OPTIONS',headers:{
    Origin:pages,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'
  }});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),pages);
  const browser = client();
  const pagesGuest = await browser.api('state',undefined,{Origin:pages});
  const bearer = pagesGuest.headers.get('X-Fidle-Session');
  assert.ok(bearer);
  assert.equal(browser.cookies.size,0);
  const headers = {Origin:pages,Authorization:'Bearer '+bearer};
  assert.equal((await browser.api('state',undefined,headers)).body.user.id,pagesGuest.body.user.id);

  const verifier = 'x'.repeat(43);
  const challenge = (await sessionKey(verifier)).slice('sha256:'.length);
  const {body:{ticket}} = await browser.api('pages/oauth',{challenge},headers);
  assert.ok(ticket);
  const launch = await fetch(origin+'/auth/google/start?pages='+ticket,{redirect:'manual'});
  const state = new URL(launch.headers.get('Location')).searchParams.get('state');
  const oauthCookie = launch.headers.getSetCookie()[0].split(';')[0];
  const callback = await fetch(origin+'/auth/google/return?'+new URLSearchParams({state,code:'local-test'}),{
    headers:{cookie:oauthCookie},redirect:'manual'
  });
  const returnUrl = new URL(callback.headers.get('Location'));
  assert.equal(returnUrl.origin,pages);
  assert.equal(returnUrl.pathname,'/Fidle/');
  assert.match(returnUrl.hash,/^#signin\/[0-9a-f-]{36}$/);
  const code = returnUrl.hash.split('/')[1];
  assert.equal((await browser.api('pages/exchange',{code,verifier:'a'.repeat(43)},headers)).status,401);
  const exchanged = await browser.api('pages/exchange',{code,verifier},headers);
  assert.equal(exchanged.status,204);
  assert.equal((await browser.api('pages/exchange',{code,verifier},headers)).status,401);
  const accountHeaders = {...headers,Authorization:'Bearer '+exchanged.headers.get('X-Fidle-Session')};
  const pagesAccount = await browser.api('state',undefined,accountHeaders);
  assert.equal(pagesAccount.body.user.signedIn,true);
  assert.equal(pagesAccount.body.user.id,pagesGuest.body.user.id);
  assert.equal(pagesAccount.body.user.needsUsername,true);
  assert.equal((await browser.api('post',{type:'Poetry',text:'Draft'},accountHeaders)).status,403);
  assert.equal((await browser.api('auth/username',{username:'bad-name'},accountHeaders)).status,400);
  assert.equal((await browser.api('auth/username',{username:username.toUpperCase()},accountHeaders)).status,409);
  const claimed = await browser.api('auth/username',{username:'Pages_Writer7'},accountHeaders);
  assert.equal(claimed.status,200);
  assert.equal(claimed.body.user.handle,'pages_writer7');
  assert.equal(claimed.body.user.needsUsername,false);

  // Native sign-in returns a disposable code to the app. Its private cookie
  // stays in the WebView throughout the system provider tab's lifetime.
  const app = client(), otherApp = client();
  await app.api('state');
  await otherApp.api('state');
  const appHeaders = {Origin:origin};
  assert.equal((await app.api('android/oauth',{},{Origin:'https://elsewhere.example'})).status,403);
  const appStart = await app.api('android/oauth',{},appHeaders);
  assert.match(appStart.headers.get('set-cookie'),/fidle-proof=.*HttpOnly/);
  const appLaunch = await fetch(origin+'/auth/google/start?pages='+appStart.body.ticket,{redirect:'manual'});
  const appState = new URL(appLaunch.headers.get('location')).searchParams.get('state');
  const appReturn = await fetch(origin+'/auth/google/return?state='+appState+'&code=local-test',{
    headers:{cookie:appLaunch.headers.getSetCookie()[0].split(';')[0]},redirect:'manual'
  });
  const appUri = new URL(appReturn.headers.get('location'));
  assert.equal(appUri.protocol,'io.github.shaanali821.fidle:');
  assert.equal(appUri.host,'signin');
  const payload = {code:appUri.pathname.slice(1)};
  await otherApp.api('android/oauth',{},appHeaders);
  assert.equal((await otherApp.api('android/exchange',payload,appHeaders)).status,401);
  const appLogin = await app.api('android/exchange',payload,appHeaders);
  assert.equal(appLogin.status,204);
  assert.equal(appLogin.headers.get('X-Fidle-Session'),null);
  assert.equal((await app.api('state')).body.user.id,pagesAccount.body.user.id);
  assert.equal((await app.api('android/exchange',payload,appHeaders)).status,401);

  const peer = pagesAccount.body.user.id;
  const threadPath = 'messages?peer=' + peer;
  assert.equal((await visitor.api('messages')).status,401);
  assert.equal((await visitor.api('messages?notifications=1')).status,401);
  assert.equal((await owner.api('messages',{peer:originalId,text:'me',clientId:crypto.randomUUID()})).status,404);
  const message = {peer,text:'A private note from the website',clientId:crypto.randomUUID()};
  const firstSend = await owner.api('messages',message);
  assert.equal(firstSend.status,200);
  const firstMessage = firstSend.body.message;
  assert.equal(firstMessage.senderId,originalId);
  assert.equal(firstMessage.recipientId,peer);
  assert.equal((await owner.api('messages',message)).body.message.id,firstMessage.id);
  assert.equal((await owner.api('messages',{...message,text:'different'})).status,409);
  assert.equal((await browser.api('messages?peer='+originalId,undefined,accountHeaders)).body.messages[0].text,message.text);
  assert.equal(firstSend.body.request.status,'pending');
  const requestAlert = (await browser.api('messages?notifications=1',undefined,accountHeaders)).body.items[0];
  assert.equal(requestAlert.kind,'message-request');
  assert.equal(requestAlert.peer,originalId);
  assert.equal(requestAlert.preview,message.text);
  assert.equal(requestAlert.read,false);
  assert.deepEqual((await owner.api('messages?notifications=1')).body.items,[]);
  assert.equal((await browser.api('messages',{peer:originalId,action:'read',upTo:firstMessage.id},accountHeaders)).status,200);
  assert.equal((await browser.api('messages?notifications=1',undefined,accountHeaders)).body.items[0].read,true);
  assert.equal((await browser.api('messages',{peer:originalId,action:'read',upTo:firstMessage.id+1000},accountHeaders)).status,400);
  assert.equal((await owner.api('messages',{peer,action:'read',upTo:firstMessage.id})).status,400);
  assert.equal((await owner.api(threadPath)).body.request.requesterId,originalId);
  const requested = (await browser.api('messages',undefined,accountHeaders)).body;
  assert.equal(requested.threads.length,0);
  assert.equal(requested.requests[0].peer,originalId);
  assert.equal((await browser.api('messages?requests=count',undefined,accountHeaders)).body.count,1);
  assert.equal((await owner.api('messages?requests=count')).body.count,0);
  assert.ok(!(await owner.api('messages')).body.threads.some(thread => thread.unread));
  assert.equal((await owner.api('messages',{peer,text:'More before acceptance',clientId:crypto.randomUUID()})).status,403);
  assert.equal((await browser.api('messages',{peer:originalId,text:'Reply before acceptance',clientId:crypto.randomUUID()},accountHeaders)).status,403);
  for (const action of ['accept','decline']) assert.equal((await owner.api('messages',{peer,action})).status,409);
  assert.equal((await browser.api('messages',{peer:originalId,action:'accept'},accountHeaders)).body.request.status,'accepted');
  assert.equal((await browser.api('messages',{peer:originalId,action:'accept'},accountHeaders)).status,200);
  assert.equal((await browser.api('messages?requests=count',undefined,accountHeaders)).body.count,0);
  assert.equal((await browser.api('messages',undefined,accountHeaders)).body.threads[0].peer,originalId);
  assert.equal((await browser.api('messages',{peer:originalId,text:'Reply from Pages',clientId:crypto.randomUUID()},accountHeaders)).status,200);
  const incoming = await owner.api(threadPath+'&after='+firstMessage.id);
  assert.deepEqual(incoming.body.messages.map(item=>item.text),['Reply from Pages']);
  const incomingId = incoming.body.messages[0].id;
  const messageAlert = (await owner.api('messages?notifications=1')).body.items[0];
  assert.equal(messageAlert.kind,'message');
  assert.equal(messageAlert.messageId,incomingId);
  assert.equal(messageAlert.read,false);
  assert.equal((await owner.api('messages')).body.threads[0].unread,1);
  assert.equal((await owner.api('messages?requests=count')).body.count,1);
  assert.equal((await owner.api('messages',{peer,action:'read',upTo:incomingId})).status,200);
  assert.equal((await owner.api('messages?notifications=1')).body.items[0].read,true);
  assert.equal((await owner.api('messages?requests=count')).body.count,0);
  assert.ok(!(await owner.api('messages')).body.threads.some(thread => thread.unread));
  const laterMessage = await browser.api('messages',{peer:originalId,text:'A new unread message',clientId:crypto.randomUUID()},accountHeaders);
  assert.equal(laterMessage.status,200);
  assert.equal((await owner.api('messages?notifications=1')).body.items[0].read,false);
  assert.equal((await owner.api('messages',{peer,action:'read',upTo:laterMessage.body.message.id})).status,200);
  await owner.api('messages',{peer,action:'read',upTo:incomingId});
  assert.equal((await owner.api('messages?notifications=1')).body.items[0].read,true);
  assert.equal((await owner.api('messages?requests=count')).body.count,0);
  assert.ok(!(await owner.api('messages')).body.threads.some(thread => thread.unread));
  assert.equal((await owner.api(threadPath+'&before='+incoming.body.messages[0].id)).body.messages[0].id,firstMessage.id);
  assert.equal((await owner.api(threadPath+'&after=-1')).status,400);
  assert.equal((await owner.api('messages',message,{Origin:'https://untrusted.example'})).status,403);
  const third = client();
  const thirdSignup = await third.api('auth/signup',{name:'Another writer',username:'third_writer',password});
  assert.equal(thirdSignup.status,200);
  assert.deepEqual((await third.api(threadPath)).body.messages,[]);
  assert.deepEqual((await third.api('messages')).body.threads,[]);
  assert.deepEqual((await third.api('messages?notifications=1')).body.items,[]);
  assert.equal((await third.api('messages',{peer,action:'read',upTo:incomingId})).status,400);
  assert.ok(!JSON.stringify((await third.api('state')).body).includes(message.text));
  assert.ok(!JSON.stringify((await owner.api('state')).body).includes(message.text));

  const thirdId = thirdSignup.body.user.id;
  assert.equal((await third.api('messages',{peer:originalId,action:'accept'})).status,409);
  const intro = {peer,text:'Please read my draft',clientId:crypto.randomUUID()};
  const simultaneous = await Promise.all([third.api('messages',intro),third.api('messages',{...intro,clientId:crypto.randomUUID()})]);
  assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,403]);
  assert.equal((await third.api(threadPath)).body.messages.length,1);
  assert.equal((await browser.api('messages',{peer:thirdId,action:'decline'},accountHeaders)).body.request.status,'declined');
  assert.equal((await browser.api('messages',{peer:thirdId,action:'decline'},accountHeaders)).status,200);
  assert.equal((await third.api('messages',{...intro,clientId:crypto.randomUUID()})).status,403);
  assert.equal((await browser.api('messages',{peer:thirdId,action:'accept'},accountHeaders)).status,409);
  assert.equal((await browser.api('messages?requests=count',undefined,accountHeaders)).body.count,0);
  assert.ok(!(await third.api('messages')).body.threads.length);
  assert.equal((await third.api(threadPath)).body.request.status,'declined');
  assert.ok(!(await browser.api('messages?notifications=1',undefined,accountHeaders)).body.items.some(item => item.peer === thirdId));

  // A retry identifier cannot create an empty request for a different recipient.
  assert.equal((await owner.api('messages',{...message,peer:thirdId})).status,409);
  assert.equal((await third.api('messages?requests=count')).body.count,0);
  assert.equal((await third.api('messages?peer='+originalId)).body.request.status,'new');

  // Existing conversations do not gain an acceptance requirement on upgrade.
  db.prepare('INSERT INTO fidle_direct_messages(sender_id,recipient_id,text,sent_at,client_id) VALUES (?,?,?,?,?)')
    .run(originalId,thirdId,'An older conversation',1,crypto.randomUUID());
  assert.equal((await third.api('messages?peer='+originalId)).body.request.status,'accepted');
  assert.equal((await third.api('messages',{peer:originalId,text:'Still chatting',clientId:crypto.randomUUID()})).body.request.status,'accepted');

  const addExample = db.prepare('INSERT INTO fidle_direct_messages(sender_id,recipient_id,text,sent_at,client_id) VALUES (?,?,?,?,?)');
  for (let index = 0; index < 51; index++) addExample.run(originalId,peer,'Message '+index,Date.now()+index,crypto.randomUUID());
  const latest = (await owner.api(threadPath)).body;
  assert.equal(latest.messages.length,50);
  assert.equal(latest.more,true);
  assert.equal(latest.messages.at(-1).text,'Message 50');
  const older = (await owner.api(threadPath+'&before='+latest.messages[0].id)).body;
  assert.equal(older.more,false);
  assert.equal(older.messages.length,4);
  assert.equal(older.messages[0].id,firstMessage.id);

  const setting = (action,enabled=true) => owner.api('messages',{peer:thirdId,action,enabled});
  const fromThird = () => third.api('messages',{peer:originalId,text:'Hello again',clientId:crypto.randomUUID()});
  for (const action of ['pin','favorite','mute']) assert.equal((await setting(action)).status,200);
  const top = (await owner.api('messages')).body.threads[0];
  assert.equal(top.peer,thirdId);
  assert.equal(top.favorite,1);
  assert.equal(top.pinned,1);
  assert.equal(top.muted,1);
  assert.equal((await owner.api('messages?requests=count')).body.count,0);
  assert.ok(!(await owner.api('messages?notifications=1')).body.items.some(item=>item.peer===thirdId));
  assert.ok(!(await third.api('messages?peer='+originalId)).body.settings.muted);
  await setting('block');
  assert.equal((await fromThird()).status,403);
  assert.equal((await owner.api('messages',{peer:thirdId,text:'Blocked',clientId:crypto.randomUUID()})).status,403);
  await setting('block',false);
  await setting('mute',false);
  assert.equal((await setting('delete')).status,200);
  assert.deepEqual((await owner.api('messages?peer='+thirdId)).body.messages,[]);
  assert.ok(!(await owner.api('messages')).body.threads.some(item=>item.peer===thirdId));
  assert.equal((await third.api('messages?peer='+originalId)).body.messages.length,2);
  assert.equal((await fromThird()).status,200);
  assert.equal((await owner.api('messages?peer='+thirdId)).body.messages.length,1);

  const following = await owner.api('follow',{id:peer});
  assert.equal(following.body.writers[peer].followers,1);
  assert.deepEqual((await owner.api('connections?id='+originalId)).body.following,[peer]);
  assert.deepEqual((await browser.api('connections?id='+peer,undefined,accountHeaders)).body.followers,[originalId]);
  await owner.api('follow',{id:peer});
  assert.deepEqual((await third.api('connections?id='+peer)).body.followers,[]);
  assert.equal((await visitor.api('auth/signin',{username:'pages_writer7',password})).status,401);
  assert.equal((await visitor.api('auth/signup',{name:'Another writer',username:'PAGES_WRITER7',password})).status,409);
  assert.equal((await browser.api('chat?room='+community,undefined,accountHeaders)).status,404);
  const inviteForPages = (await owner.api('invite',{id:community})).body.inviteToken;
  assert.ok(inviteForPages);
  assert.equal((await browser.api('accept-invite',{token:inviteForPages},accountHeaders)).status,200);
  assert.equal((await browser.api('chat?room='+community,undefined,accountHeaders)).status,200);
  db.prepare("UPDATE fidle_auth_limits SET attempts=30 WHERE bucket LIKE 'create:%'").run();
  const limited = await owner.api('post',{type:'Thought',text:'Another draft'});
  assert.equal(limited.status,429);
  assert.ok(limited.headers.get('retry-after'));
  const directLaunch = await fetch(origin+'/auth/google/start',{redirect:'manual'});
  const directState = new URL(directLaunch.headers.get('Location')).searchParams.get('state');
  const directCookie = directLaunch.headers.getSetCookie()[0].split(';')[0];
  const invalid = await fetch(origin+'/auth/google/return?'+new URLSearchParams({state:directState,code:'bad-client'}),{
    headers:{cookie:directCookie},redirect:'manual'
  });
  assert.equal(invalid.headers.get('Location'),'/?auth=configuration#signin');
  const returning = await fetch(origin+'/auth/google/return?'+new URLSearchParams({state:directState,code:'local-test'}),{
    headers:{cookie:directCookie},redirect:'manual'
  });
  assert.equal(returning.headers.get('Location'),'/#profile');
  const returningAccount = returning.headers.getSetCookie().find(cookie => cookie.startsWith('fidle-account=')).split(';')[0];
  const returningState = await fetch(origin+'/api/state',{headers:{cookie:returningAccount}});
  assert.equal((await returningState.json()).user.username,'pages_writer7');
  const sw = await fetch(origin+'/sw.js');
  assert.equal(sw.status,200);
  assert.match(sw.headers.get('Content-Type'),/javascript/);
  assert.match(sw.headers.get('Content-Security-Policy'),/worker-src 'self'/);
  assert.equal((await fetch(origin+'/icon-unread.svg')).status,200);
  const page = await (await fetch(origin)).text();
  assert.match(page,/<script defer src="\.\/app.js">/);
});
