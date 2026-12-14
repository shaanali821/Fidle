(() => {
  const feed = document.querySelector('#main');
  const header = document.querySelector('.topbar');
  const dialog = document.querySelector('#dialog');
  const visible = new Set();
  const reported = new Map();
  const sampleMs = 500;
  const idleMs = 45000;
  let lastActivity = performance.now();
  let lastScroll = -Infinity;
  let lastSample = lastActivity;
  let reading;

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
  });
  function observePosts() {
    observer.disconnect();
    visible.clear();
    feed.querySelectorAll('[data-reading-post]').forEach(post => observer.observe(post));
  }
  new MutationObserver(observePosts).observe(feed,{childList:true});
  observePosts();

  function report(progress, minimumIncrease) {
    if (!progress || progress.ms < 1500) return;
    const activeMs = Math.floor(progress.ms);
    const previous = reported.get(progress.id) ?? 0;
    if (activeMs - previous < minimumIncrease) return;
    reported.set(progress.id,activeMs);
    fidleConnection.request('/api/read',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:progress.id,activeMs}),
      keepalive:true
    }).then(response => {
      if (!response.ok) throw new Error('Could not record reading time');
    }).catch(() => {
      if (reported.get(progress.id) === activeMs) reported.set(progress.id,previous);
    });
  }

  function stop() {
    report(reading,250);
    reading = undefined;
  }

  function visiblePost() {
    const top = Math.max(0,header.getBoundingClientRect().bottom);
    const height = window.innerHeight - top;
    if (height <= 0) return undefined;
    const center = top + height / 2;
    let closest;
    let closestDistance = Infinity;
    for (const element of visible) {
      if (!element.isConnected) continue;
      const rect = element.getBoundingClientRect();
      const start = Math.max(top,rect.top);
      const end = Math.min(window.innerHeight,rect.bottom);
      if (end - start < 0.6 * Math.min(rect.height,height)) continue;
      const distance = Math.abs(center - (start + end) / 2);
      if (distance < closestDistance) {
        closest = element.dataset.readingPost;
        closestDistance = distance;
      }
    }
    return closest;
  }

  function sample() {
    const now = performance.now();
    const elapsed = now - lastSample;
    lastSample = now;
    if (document.hidden || !document.hasFocus() || dialog.open || now - lastActivity > idleMs) {
      stop();
      return;
    }
    const id = visiblePost();
    if (reading?.id !== id) {
      stop();
      if (id) reading = {id,ms:0};
      return;
    }
    if (!reading || now - lastScroll < 200 || elapsed > sampleMs * 2) return;
    reading.ms = Math.min(600000,reading.ms + elapsed);
    report(reading,2000);
  }

  for (const event of ['pointermove','pointerdown','keydown','touchstart','focus']) {
    window.addEventListener(event,() => {lastActivity = performance.now();},{passive:true});
  }
  window.addEventListener('scroll',() => {
    lastActivity = lastScroll = performance.now();
  },{passive:true});
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) stop();
    else lastActivity = lastSample = performance.now();
  });
  for (const event of ['pagehide','blur','hashchange']) window.addEventListener(event,stop);
  setInterval(sample,sampleMs);
})();
