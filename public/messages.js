const directMessages = (() => {
  let view;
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
      + '<a class="icon-button" href="#search" aria-label="Find a writer" title="Find a writer">' + icon('search') + '</a></div>'
      + '<div class="direct-thread-list"><p class="direct-status" role="status">Loading conversations…</p></div></aside>'
      + (person
        ? '<section class="direct-thread" aria-label="Conversation with ' + escape(person.name) + '">'
          + '<header class="direct-header"><a class="icon-button direct-back" href="#messages" aria-label="Back to messages">'
          + icon('back') + '</a><a class="direct-person" href="' + writerLink(person) + '">' + avatar(person,'small')
          + '<span><strong>' + escape(person.name) + '</strong><small>@' + escape(person.handle) + '</small></span></a></header>'
          + '<div class="direct-scroll"><button type="button" class="button subtle direct-older" data-action="older-messages" hidden>Load earlier messages</button>'
          + '<p class="direct-status" role="status">Loading messages…</p><div class="direct-log" role="log" aria-label="Messages"></div></div>'
          + '<form class="direct-compose" data-direct-form><textarea name="text" rows="1" maxlength="1000" required aria-label="Message" placeholder="Write a message…"></textarea>'
          + '<button type="submit" class="button primary" aria-label="Send message">' + icon('send') + '</button>'
          + '<p class="form-error" role="alert"></p></form></section>'
        : '<div class="direct-placeholder">' + icon('inbox') + '<h2>Start a conversation</h2>'
          + '<p>Choose Message on a writer’s profile to say hello.</p><a class="button subtle" href="#search">Find writers</a></div>')
      + '</section>';
    const root = main.querySelector('.direct-messages');
    view = {key,root,peer,ids:new Set(),initialized:false,inboxSignature:'',lastInbox:0};
    poll();
  }

  async function api(params,options) {
    const response = await fidleConnection.request('/api/messages' + (params ? '?' + new URLSearchParams(params) : ''),options);
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'Couldn’t load messages.');
    return value;
  }

  async function loadInbox(current) {
    if (current.inboxLoading) return;
    current.inboxLoading = true;
    current.lastInbox = Date.now();
    const list = current.root.querySelector('.direct-thread-list');
    try {
      const {threads} = await api();
      if (!list.isConnected) return;
      const signature = threads.map(thread => thread.id + ':' + (writer(thread.peer)?.name ?? '')).join(',');
      if (current.inboxSignature === signature && list.dataset.loaded) return;
      const focused = list.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
      list.dataset.loaded = 'true';
      current.inboxSignature = signature;
      list.innerHTML = threads.length ? threads.map(thread => {
        const person = writer(thread.peer);
        const name = person?.name ?? 'Fidle writer';
        return '<a class="direct-thread-link" href="#messages/' + escape(thread.peer) + '"'
          + (thread.peer === current.peer ? ' aria-current="page"' : '') + '>'
          + (person ? avatar(person,'small') : '<span class="avatar small">' + icon('users') + '</span>')
          + '<span class="direct-preview"><strong>' + escape(name) + '</strong><small>'
          + (thread.senderId === state.user.id ? 'You: ' : '') + escape(thread.text) + '</small></span>'
          + '<time datetime="' + new Date(thread.time).toISOString() + '">' + escape(relativeTime(thread.time)) + '</time></a>';
      }).join('') : '<p class="direct-status">No conversations yet.</p>';
      if (focused) Array.from(list.querySelectorAll('a')).find(link => link.getAttribute('href') === focused)?.focus({preventScroll:true});
      if (threads.some(thread => !writer(thread.peer))) refresh().catch(() => {});
    } catch (error) {
      if (!list.dataset.loaded) list.querySelector('.direct-status').textContent = error.message;
    } finally {
      current.inboxLoading = false;
    }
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
      if (!earlier) current.cursor = result.messages[result.messages.length-1]?.id ?? current.cursor;
      showEntries(current,result.messages,{earlier,scroll:!current.initialized});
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
    if (document.hidden || !view?.root.isConnected) return;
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
      const {message} = await api(null,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({peer:current.peer,text,clientId:form.dataset.clientId})
      });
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
      button.disabled = false;
    }
  }

  return {render,poll,send,older:() => {if (view) loadThread(view,true);}};
})();
