import {encode,limitRequests,randomKey} from './accounts.mjs';
import {pagesAttempt,pagesUrl} from './pages.mjs';
import {fail} from './fidle.mjs';

const google = {
  authorize:'https://accounts.google.com/o/oauth2/v2/auth',
  token:'https://oauth2.googleapis.com/token',
  profile:'https://openidconnect.googleapis.com/v1/userinfo',
  subject:'sub',
  scope:'openid profile',
  pkce:true
};
const facebook = {
  authorize:'https://www.facebook.com/v24.0/dialog/oauth',
  token:'https://graph.facebook.com/v24.0/oauth/access_token',
  profile:'https://graph.facebook.com/v24.0/me?fields=id,name',
  subject:'id',
  scope:'public_profile'
};

function providerConfig(provider,env) {
  const providerKeys = {
    google:[google,env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET],
    facebook:[facebook,env.FACEBOOK_APP_ID,env.FACEBOOK_APP_SECRET]
  };
  if (!Object.hasOwn(providerKeys,provider)) return null;
  const [settings,id,secret] = providerKeys[provider];
  return id && secret ? {...settings,id,secret} : null;
}

export function providers(env) {
  return {google:Boolean(providerConfig('google',env)),facebook:Boolean(providerConfig('facebook',env))};
}

function callback(url,provider) {
  return new URL('/auth/' + provider + '/return',url.origin).href;
}

function attemptCookie(value,maxAge) {
  return '__Host-fidle-oauth=' + value + '; Path=/; Max-Age=' + maxAge + '; HttpOnly; Secure; SameSite=Lax';
}

function redirect(destination,cookies = []) {
  const headers = new Headers({Location:destination,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  for (const cookie of cookies) headers.append('Set-Cookie',cookie);
  return new Response(null,{status:303,headers});
}

function getAttempt(request,url) {
  const name = url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname) ? '(?:__Host-)?fidle-oauth' : '__Host-fidle-oauth';
  const encoded = (request.headers.get('cookie') ?? '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'))?.[1];
  try {
    return encoded ? JSON.parse(decodeURIComponent(encoded)) : null;
  } catch {
    return null;
  }
}

async function start(url,provider,config,ticket,android) {
  const state = randomKey();
  const verifier = randomKey();
  const destination = new URL(config.authorize);
  destination.search = new URLSearchParams({
    client_id:config.id,redirect_uri:callback(url,provider),response_type:'code',scope:config.scope,state,
    ...(provider === 'google' ? {prompt:'select_account'} : {})
  });
  if (config.pkce) {
    const challenge = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
    destination.searchParams.set('code_challenge',encode(new Uint8Array(challenge)));
    destination.searchParams.set('code_challenge_method','S256');
  }
  const cookie = encodeURIComponent(JSON.stringify({state,verifier,provider,ticket,android,expires:Date.now()+600000}));
  return redirect(destination.href,[attemptCookie(cookie,600)]);
}

class ProviderError extends Error {
  constructor(reason,stage,status) {
    super(reason);
    this.stage = stage;
    this.status = status;
  }
}

async function providerJson(url,options,stage) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),10000);
  try {
    const response = await fetch(url,{...options,redirect:'manual',signal:controller.signal});
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) {
      const reason = ['invalid_client','unauthorized_client','invalid_grant'].includes(body?.error)
        ? body.error : 'provider_rejected';
      throw new ProviderError(reason,stage,response.status);
    }
    return body;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError(controller.signal.aborted ? 'provider_timeout' : 'provider_unreachable',stage);
  } finally {
    clearTimeout(timeout);
  }
}

async function providerIdentity(provider,config,url,attempt) {
  const form = new URLSearchParams({
    client_id:config.id,client_secret:config.secret,redirect_uri:callback(url,provider),grant_type:'authorization_code',
    code:url.searchParams.get('code'),...(config.pkce ? {code_verifier:attempt.verifier} : {})
  });
  const {access_token:accessToken} = await providerJson(config.token,{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
    body:form.toString()
  },'token');
  if (typeof accessToken !== 'string' || !accessToken) throw new ProviderError('provider_rejected','token');
  const profileUrl = new URL(config.profile);
  if (provider === 'facebook') {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw',encoder.encode(config.secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const proof = await crypto.subtle.sign('HMAC',key,encoder.encode(accessToken));
    profileUrl.searchParams.set('appsecret_proof',Array.from(new Uint8Array(proof),byte => byte.toString(16).padStart(2,'0')).join(''));
  }
  const profile = await providerJson(profileUrl,{headers:{Authorization:'Bearer ' + accessToken}},'profile');
  if (typeof profile[config.subject] !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(profile[config.subject])) {
    throw new ProviderError('provider_rejected','profile');
  }
  return {id:provider + ':' + profile[config.subject],name:String(profile.name ?? '').trim().slice(0,40)};
}

export async function handleOAuth(request,url,env,complete) {
  const [, , provider, step, extra] = url.pathname.split('/');
  if (request.method !== 'GET' || extra || !['start','return'].includes(step) || !['google','facebook'].includes(provider)) fail(404,'Page not found.');
  const config = providerConfig(provider,env);
  const pagesDestination = path => new URL(path,pagesUrl).href;
  if (step === 'start') {
    const ticket = url.searchParams.get('pages');
    if (!config) return redirect(ticket ? pagesDestination('?auth=unavailable#signin') : '/?auth=unavailable#signin');
    await limitRequests(env.DB,request,'oauth');
    const pending = ticket && await pagesAttempt(env.DB,ticket);
    if (ticket && !pending) return redirect(pagesDestination('?auth=expired#signin'));
    return start(url,provider,config,ticket,pending?.android);
  }
  const attempt = getAttempt(request,url);
  const clear = attemptCookie('',0);
  const home = path => attempt?.android ? 'io.github.shaanali821.fidle://signin' + path
    : attempt?.ticket ? pagesDestination(path.slice(1)) : path;
  if (!config) return redirect(home('/?auth=unavailable#signin'),[clear]);
  if (!attempt || attempt.provider !== provider || !Number.isSafeInteger(attempt.expires) || attempt.expires <= Date.now() || attempt.state !== url.searchParams.get('state')) {
    return redirect(home('/?auth=expired#signin'),[clear]);
  }
  if (!url.searchParams.get('code')) return redirect(home('/?auth=cancelled#signin'),[clear]);
  try {
    const pages = attempt.ticket ? await pagesAttempt(env.DB,attempt.ticket,true) : undefined;
    if (attempt.ticket && !pages) return redirect(home('/?auth=expired#signin'),[clear]);
    const identity = await providerIdentity(provider,config,url,attempt);
    const result = await complete(identity,pages);
    if (pages?.android) return redirect('io.github.shaanali821.fidle://signin/' + result.code,[clear]);
    if (pages) return redirect(pagesDestination('#signin/' + result.code),[clear]);
    return redirect('/#profile',[clear,...result.cookies]);
  } catch (error) {
    let reason = 'failed';
    if (error instanceof ProviderError) {
      console.warn('Fidle OAuth',provider,error.stage,error.message,error.status ?? '');
      if (['invalid_client','unauthorized_client'].includes(error.message)) reason = 'configuration';
      else if (error.message === 'invalid_grant') reason = 'expired';
      else reason = 'provider';
    } else {
      console.warn('Fidle OAuth',provider,'session',error.status ?? 500);
    }
    return redirect(home('/?auth=' + reason + '#signin'),[clear]);
  }
}
