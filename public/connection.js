const fidleConnection = (() => {
  const pages = location.origin === 'https://shaanali821.github.io' && /^\/Fidle(?:\/(?:index\.html)?)?$/.test(location.pathname);
  const origin = pages ? 'https://fidle-writing.shaanali8213.chatgpt.site' : location.origin;
  const sessionKey = 'fidle.pages.session';
  const verifierKey = 'fidle.pages.signin';

  function encode(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }

  async function request(path,options) {
    if (!pages) return fetch(path,options);
    const headers = new Headers(options?.headers);
    const token = sessionStorage.getItem(sessionKey);
    if (token) headers.set('Authorization','Bearer ' + token);
    const response = await fetch(new URL(path,origin),{...options,headers,credentials:'omit'});
    const next = response.headers.get('X-Fidle-Session');
    if (next) sessionStorage.setItem(sessionKey,next);
    return response;
  }

  function post(path,value) {
    return request(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
  }

  async function signIn(provider) {
    const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    const response = await post('/api/pages/oauth',{challenge});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    sessionStorage.setItem(verifierKey,verifier);
    location.assign(origin+'/auth/'+provider+'/start?'+new URLSearchParams({pages:data.ticket}));
  }

  async function resume() {
    if (!pages) return;
    const code = location.hash.match(/^#signin\/([0-9a-f-]{36})$/)?.[1];
    if (!code) return;
    const verifier = sessionStorage.getItem(verifierKey);
    try {
      if (!verifier) throw new Error('Missing sign-in attempt');
      const response = await post('/api/pages/exchange',{code,verifier});
      if (!response.ok) throw new Error('Could not finish sign-in');
      history.replaceState(null,'','#profile');
    } catch {
      history.replaceState(null,'','?auth=handoff#signin');
    } finally {
      sessionStorage.removeItem(verifierKey);
    }
  }

  return {pages,origin,request,signIn,resume};
})();
