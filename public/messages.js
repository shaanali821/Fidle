const directMessages = (() => {
  let view;
  let countUser, lastCount = 0, countLoading = false;
  const timeLabel = new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});

  function writer(id) {
    return Object.prototype.hasOwnProperty.call(state.writers,id) ? state.writers[id] : null;
  }

  function render(peer) {
    const person = peer && writer(peer);
    const key = state.user.id + ':' + (peer ?? '');
    if (view?.key === key && view.root.isConnected) return;
    if (!state.user.signedIn) {
      main.innerHTML = '<h1 class="section-title">Messages</h1><section class="empty messages-empty">'
        + icon('inbox') + '<h2>Keep the conversation going</h2><p>Sign in to message another writer privately.</p>'
        + '<a href="#signin" class="button primary">Sign in</a></section>';
      return;
    }
    if (peer && (!person?.canMessage || peer === state.user.id)) {
      main.innerHTML = '<h1 class="section-title">Messages</h1>'
        + empty('Conversation unavailable','Open a writer’s profile to start a conversation.')
        + '<a class="button subtle" href="#messages">Back to messages</a>';
      return;
    }
    main.innerHTML = '<h1 class="section-title messages-title">Messages</h1><section class="direct-messages' + (person ? ' has-thread' : '') + '">'
      + '<aside class="direct-inbox" aria-label="Conversations"><div class="direct-inbox-head"><h2>Inbox</h2>'
      + '<button class="dm-switch" aria-pressed="false">Requests</button>'
      + '<a class="icon-button" href="#search" aria-label="Find a writer" title="Find a writer">' + icon('search') + '</a></div>'
      + '<div class="direct-thread-list"><p class="direct-status" role="status">Loading conversations…</p></div></aside>'
      + (person
        ? '<section class="direct-thread" aria-label="Conversation with ' + escape(person.name) + '">'
          + '<header class="direct-header"><a class="icon-button direct-back" href="#messages" aria-label="Back to messages">'
          + icon('back') + '</a><a class="direct-person" href="' + writerLink(person) + '">' + avatar(person,'small')
          + '<span><strong>' + escape(person.name) + '</strong><small>@' + escape(person.handle) + '</small></span></a>'
          + '<details class="dm-menu" hidden><summary class="icon-button" aria-label="Conversation options">•••</summary><div></div></details></header>'
          + '<div class="direct-scroll"><button type="button" class="button subtle direct-older" data-action="older-messages" hidden>Load earlier messages</button>'
          + '<p class="direct-status" role="status">Loading messages…</p><div class="direct-log" role="log" aria-label="Messages"></div></div>'
          + '<div class="direct-request" aria-live="polite"><p>Checking conversation…</p></div>'
          + '<form class="direct-compose" data-direct-form hidden><textarea name="text" rows="1" maxlength="1000" required aria-label="Message" placeholder="Write a message…"></textarea>'
          + '<button type="submit" class="button primary" aria-label="Send message">' + icon('send') + '</button>'
          + '<p class="form-error" role="alert"></p></form></section>'
        : '<div class="direct-placeholder">' + icon('inbox') + '<h2>Start a conversation</h2>'
          + '<p>Choose Message on a writer’s profile to say hello.</p><a class="button subtle" href="#search">Find writers</a></div>')
      + '</section>';
    const root = main.querySelector('.direct-messages');
    view = {key,root,peer,ids:new Set(),initialized:false,inboxSignature:'',lastInbox:0};
    const menu = root.querySelector('.dm-menu');
    root.addEventListener('keydown',event => {
      if (menu?.open && event.key === 'Escape') {
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    });
    root.addEventListener('click',event => {
      if (menu && !event.target.closest('summary')) menu.open = false;
      if (event.target.closest('.dm-switch')) {
        view.requestsOnly = !view.requestsOnly;
        switchInbox(view);
      }
      const option = event.target.closest('[data-dm]');
      if (option) change(view,option.dataset.dm,option.dataset.peer || peer,option.dataset.enabled === 'true');
      const button = event.target.closest('[data-request-action]');
      if (button) respond(view,button.dataset.requestAction);
    });
    poll();
  }

  async function api(params,options) {
    const response = await fidleConnection.request('/api/messages' + (params ? '?' + new URLSearchParams(params) : ''),options);
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'Couldn’t load messages.');
    return value;
  }

  function switchInbox(current) {
    const toggle = current.root.querySelector('.dm-switch');
    toggle.textContent = current.requestsOnly ? 'Inbox' : 'Requests' + (current.total ? ' (' + current.total + ')' : '');
    toggle.setAttribute('aria-pressed',String(!!current.requestsOnly));
    current.root.querySelector('.direct-inbox-head h2').textContent = current.requestsOnly ? 'Requests' : 'Inbox';
    for (const section of current.root.querySelectorAll('[data-inbox]')) {
      section.hidden = (section.dataset.inbox === 'requests') !== !!current.requestsOnly;
    }
  }

  function options(current,settings) {
    const menu = current.root.querySelector('.dm-menu');
    const signature = JSON.stringify(settings);
    if (signature === menu.dataset.signature) return;
    menu.dataset.signature = signature;
    menu.hidden = false;
    const item = (action,on,label,undo) => '<button data-dm="' + action + '" data-enabled="' + !on + '">' + (on ? undo : label) + '</button>';
    menu.querySelector('div').innerHTML = item('pin',settings.pinned,'Pin','Unpin')
      + item('favorite',settings.favorite,'Add to favorites','Remove from favorites')
      + item('mute',settings.muted,'Mute','Unmute')
      + item('block',settings.blocked,'Block','Unblock') + item('delete',false,'Delete chat');
  }

  async function change(current,action,peer,enabled) {
    if (current.changing) return;
    if (action === 'delete' && !confirm('Delete this chat for you? The other writer keeps their copy. Any incoming request will be declined.')) return;
    if (action === 'block' && enabled && !confirm('Block this writer? Neither of you can send messages until you unblock them.')) return;
    current.changing = true;
    try {
      await api(null,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({peer,action,enabled})});
      if (!current.root.isConnected) return;
      lastCount = 0;
      if (action === 'delete' || (action === 'decline' && peer === current.peer)) {
        location.hash = 'messages';
        return;
      }
      if (action === 'accept') current.requestsOnly = false;
      current.lastInbox = 0;
      loadInbox(current);
      loadThread(current);
    } catch (error) {
      alert(error.message);
    } finally {
      current.changing = false;
    }
  }

  async function loadInbox(current) {
    if (current.inboxLoading) return;
    current.inboxLoading = true;
    current.lastInbox = Date.now();
    const list = current.root.querySelector('.direct-thread-list');
    try {
      const {threads,requests = [],count = 0} = await api();
      if (!list.isConnected) return;
      const all = [...requests,...threads];
      updateCount(count);
      current.total = requests.length;
      switchInbox(current);
      const signature = JSON.stringify(all) + all.map(thread => thread.id + ':' + thread.status + ':' + thread.unread + ':' + (writer(thread.peer)?.name ?? '')).join(',');
      if (current.inboxSignature === signature && list.dataset.loaded) return;
      const focused = list.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
      list.dataset.loaded = 'true';
      current.inboxSignature = signature;
      const row = thread => {
        const person = writer(thread.peer);
        const name = person?.name ?? 'Fidle writer';
        return '<a class="direct-thread-link" href="#messages/' + escape(thread.peer) + '"'
          + (thread.peer === current.peer ? ' aria-current="page"' : '') + '>'
          + (person ? avatar(person,'small') : '<span class="avatar small">' + icon('users') + '</span>')
          + '<span class="direct-preview"><strong>' + (thread.favorite ? '★ ' : '') + escape(name) + '</strong><small>'
          + (thread.pinned ? 'Pinned · ' : '') + (thread.muted ? 'Muted · ' : '') + (thread.blocked ? 'Blocked · ' : '')
          + (thread.status === 'pending' && thread.requesterId === state.user.id ? 'Request sent · ' : thread.senderId === state.user.id ? 'You: ' : '') + escape(thread.text) + '</small></span>'
          + (thread.unread && !thread.muted && !thread.blocked ? '<span class="thread-unread" role="img" aria-label="Unread messages"></span>' : '')
          + '<time datetime="' + new Date(thread.time).toISOString() + '">' + escape(relativeTime(thread.time)) + '</time></a>';
      };
      const invitation = thread => row(thread) + '<div class="dm-decisions">'
        + '<button class="button primary" data-dm="accept" data-peer="' + escape(thread.peer) + '">Accept</button>'
        + '<button class="button subtle" data-dm="decline" data-peer="' + escape(thread.peer) + '">Decline</button></div>';
      list.innerHTML = '<div data-inbox="requests">'
        + (requests.length ? requests.map(invitation).join('') : '<p class="direct-status">No message requests.</p>')
        + '</div><div data-inbox="threads">'
        + (threads.length ? threads.map(row).join('') : '<p class="direct-status">No conversations yet.</p>') + '</div>';
      switchInbox(current);
      if (focused) Array.from(list.querySelectorAll('a')).find(link => link.getAttribute('href') === focused)?.focus({preventScroll:true});
      if (all.some(thread => !writer(thread.peer))) refresh().catch(() => {});
    } catch (error) {
      if (!list.dataset.loaded) list.querySelector('.direct-status').textContent = error.message;
    } finally {
      current.inboxLoading = false;
    }
  }

  function updateCount(count) {
    browserNotifications.badge(count,'messages');
    for (const link of document.querySelectorAll('.nav-link[href="#messages"], .mobile-inbox')) {
      let badge = link.querySelector('.request-count');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'request-count';
        badge.setAttribute('aria-hidden','true');
        link.append(badge);
      }
      badge.textContent = count > 99 ? '99+' : count;
      badge.hidden = !count;
      link.setAttribute('aria-label',count ? 'Messages, ' + count + ' unread conversations or requests' : 'Messages');
    }
  }

  async function pollCount() {
    const user = state?.user.signedIn && !state.user.needsUsername ? state.user.id : null;
    if (countUser !== user) { countUser = user; lastCount = 0; updateCount(0); }
    if (!user || countLoading || Date.now() - lastCount < 4000) return;
    countLoading = true;
    lastCount = Date.now();
    try {
      const result = await api({requests:'count'});
      if (state?.user.id === user && state.user.signedIn) updateCount(result.count);
    } catch {} finally { countLoading = false; }
  }

  function showRequest(current,request) {
    if (!current.root.isConnected || !request) return;
    const signature = request.status + ':' + request.requesterId;
    current.request = request;
    if (current.requestSignature === signature) return;
    current.requestSignature = signature;
    const panel = current.root.querySelector('.direct-request');
    const form = current.root.querySelector('.direct-compose');
    const open = ['new','accepted'].includes(request.status);
    form.hidden = !open;
    form.querySelector('button').disabled = !open;
    form.querySelector('button').setAttribute('aria-label',request.status === 'new' ? 'Send message request' : 'Send message');
    form.querySelector('textarea').placeholder = request.status === 'new' ? 'Write a message request…' : 'Write a message…';
    panel.hidden = request.status === 'accepted';
    if (request.status === 'blocked') {
      panel.innerHTML = '<p>Messaging is unavailable in this conversation.</p>';
    } else if (request.status === 'new') {
      panel.innerHTML = '<p>Send one message to introduce yourself. You can continue chatting once your request is accepted.</p>';
    } else if (request.status === 'pending' && request.requesterId === state.user.id) {
      panel.innerHTML = '<strong>Request sent</strong><p>You can send more messages after this writer accepts your request.</p>';
    } else if (request.status === 'pending') {
      panel.innerHTML = '<strong>Message request</strong><p>This writer wants to message you. Accept to start chatting, or decline to prevent further messages.</p>'
        + '<div class="request-actions"><button type="button" class="button primary" data-request-action="accept">Accept</button>'
        + '<button type="button" class="button subtle" data-request-action="decline">Decline</button></div>'
        + '<p class="form-error" role="alert"></p>';
    } else if (request.status === 'declined') {
      panel.innerHTML = '<strong>Request declined</strong><p>This conversation is closed.</p>';
    }
  }

  async function respond(current,action) {
    if (current.responding || !current.root.isConnected) return;
    current.responding = true;
    const panel = current.root.querySelector('.direct-request');
    for (const button of panel.querySelectorAll('button')) button.disabled = true;
    try {
      const result = await api(null,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({peer:current.peer,action})});
      showRequest(current,result.request);
      current.lastInbox = 0;
      lastCount = 0;
      loadInbox(current);
      pollCount();
      if (action === 'accept' && current.root.isConnected) current.root.querySelector('textarea').focus();
    } catch (error) {
      const message = panel.querySelector('.form-error');
      if (message) message.textContent = error.message;
    } finally {
      current.responding = false;
      for (const button of panel.querySelectorAll('button')) button.disabled = false;
    }
  }

  async function markRead(peer,upTo) {
    return api(null,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({peer,action:'read',upTo})});
  }

  async function markVisibleRead(current) {
    if (document.hidden || dialog.open || !current.root.isConnected || current.reading || !current.receivedId
      || current.receivedId <= (current.readThrough || 0)) return;
    const pane = current.root.querySelector('.direct-scroll');
    if (pane.scrollHeight - pane.clientHeight - pane.scrollTop > 60) return;
    current.reading = true;
    const upTo = current.receivedId;
    try {
      await markRead(current.peer,upTo);
      current.readThrough = upTo;
      current.lastInbox = 0;
      loadInbox(current);
      lastCount = 0;
      pollCount();

    } catch {} finally { current.reading = false; }
  }

  function bubble(message) {
    const mine = message.senderId === state.user.id;
    const time = new Date(message.time);
    return '<article class="direct-bubble' + (mine ? ' own' : '') + '" data-message="' + message.id + '"><p>'
      + escape(message.text) + '</p><time datetime="' + time.toISOString() + '" aria-label="'
      + escape((mine ? 'You' : 'Received') + ', ' + time.toLocaleString()) + '">' + escape(timeLabel.format(time)) + '</time></article>';
  }

  function showEntries(current,messages,{earlier = false,scroll = false} = {}) {
    if (!current.root.isConnected) return;
    const pane = current.root.querySelector('.direct-scroll');
    const log = pane.querySelector('.direct-log');
    const previousHeight = pane.scrollHeight;
    const atBottom = previousHeight - pane.clientHeight - pane.scrollTop < 60;
    const fragment = document.createElement('template');
    for (const message of messages) {
      if (current.ids.has(message.id)) continue;
      current.ids.add(message.id);
      fragment.innerHTML = bubble(message);
      const latest = Number(log.lastElementChild?.dataset.message);
      const next = latest > message.id ? Array.from(log.children).find(element => Number(element.dataset.message) > message.id) : null;
      const entry = fragment.content.firstElementChild;
      log.insertBefore(fragment.content,next ?? null);
      if (current.initialized && !earlier && !next && (scroll || atBottom)) arrive(entry);
    }
    pane.querySelector('.direct-status').textContent = current.ids.size ? '' : 'Say hello to start the conversation.';
    if (earlier) pane.scrollTop += pane.scrollHeight - previousHeight;
    else if (scroll || atBottom) pane.scrollTop = pane.scrollHeight;
  }

  async function loadThread(current,earlier = false) {
    if (!current.peer || current.threadLoading || !current.root.isConnected) return;
    current.threadLoading = true;
    const older = current.root.querySelector('.direct-older');
    older.disabled = true;
    try {
      const params = {peer:current.peer};
      if (earlier) params.before = current.root.querySelector('.direct-log').firstElementChild?.dataset.message;
      else if (current.initialized) params.after = current.cursor || 0;
      const result = await api(params);
      if (!current.root.isConnected) return;
      options(current,result.settings);
      if (result.settings.cutoff > (current.cutoff || 0)) {
        current.cutoff = result.settings.cutoff;
        current.root.querySelector('.direct-log').replaceChildren();
        current.ids.clear();
        older.hidden = true;
      }
      showRequest(current,result.request);
      if (!earlier) current.cursor = result.messages[result.messages.length-1]?.id ?? current.cursor;
      showEntries(current,result.messages,{earlier,scroll:!current.initialized});
      const received = result.messages.filter(message => message.senderId === current.peer);
      if (received.length) current.receivedId = Math.max(current.receivedId || 0,received[received.length-1].id);
      if (!earlier) markVisibleRead(current);
      if (earlier || !current.initialized) older.hidden = !result.more;
      current.initialized = true;
    } catch (error) {
      current.root.querySelector('.direct-thread .direct-status').textContent = error.message;
    } finally {
      older.disabled = false;
      current.threadLoading = false;
    }
  }

  function poll() {
    if (document.hidden) return;
    pollCount();
    if (!view?.root.isConnected) return;
    if (Date.now() - view.lastInbox >= (view.peer ? 12000 : 4000)) loadInbox(view);
    loadThread(view);
  }

  function messageId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    return Array.from(bytes,(byte,i) => ([4,6,8,10].includes(i) ? '-' : '') + byte.toString(16).padStart(2,'0')).join('');
  }

  async function send(form) {
    const current = view;
    const input = form.elements.text;
    const button = form.querySelector('[type="submit"]');
    const error = form.querySelector('.form-error');
    const text = input.value.trim();
    if (!text || button.disabled || !current?.root.contains(form)) return;
    if (text !== form.dataset.lastText) {
      form.dataset.lastText = text;
      form.dataset.clientId = messageId();
    }
    button.disabled = true;
    error.textContent = '';
    try {
      const {message,request} = await api(null,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({peer:current.peer,text,clientId:form.dataset.clientId})
      });
      showRequest(current,request);
      showEntries(current,[message],{scroll:true});
      if (input.value.trim() === text) input.value = '';
      delete form.dataset.lastText;
      delete form.dataset.clientId;
      loadInbox(current);
      loadThread(current);
      if (form.isConnected && matchMedia('(pointer: fine)').matches) input.focus({preventScroll:true});
    } catch (problem) {
      error.textContent = problem.message || 'Couldn’t send your message. Try again.';
    } finally {
      button.disabled = !['new','accepted'].includes(current.request?.status);
    }
  }

  return {render,poll,send,markRead,notifications:() => api({notifications:1}),older:() => {if (view) loadThread(view,true);}};
})();
