const browserNotifications = (() => {
  let account, syncedAccount, registration, busy = false, status = '', enabled = false;
  const originalTitle = document.title;
  const badgeCounts = {activity:0,messages:0};
  const supported = () => isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

  async function api(data) {
    const response = await fidleConnection.request('/api/push',data ? {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
    } : undefined);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Couldn’t update browser notifications.');
    return result;
  }

  async function worker(create = false) {
    if (!supported()) return null;
    registration = await navigator.serviceWorker.getRegistration(new URL('./',location.href));
    if (!registration && create) registration = await navigator.serviceWorker.register('./sw.js',{scope:'./'});
    if (registration && !registration.active) registration = await navigator.serviceWorker.ready;
    return registration;
  }

  async function tellWorker(user) {
    const reg = await worker();
    reg?.active?.postMessage({type:'fidle-account',userId:user || null});
  }

  async function syncAccount(user) {
    if (account === user && syncedAccount === user) return;
    account = user;
    enabled = false;
    try {
      const reg = await worker();
      if (account !== user) return;
      await tellWorker(user);
      if (user && reg && Notification.permission === 'granted') {
        const subscription = await reg.pushManager.getSubscription();
        if (subscription) {
          if (account !== user) return;
          await api({action:'subscribe',userId:user,subscription:subscription.toJSON()});
          if (account === user) enabled = true;
        }
      }
      if (account === user) syncedAccount = user;
    } catch { status = 'Open notification settings to reconnect this browser.'; }
  }

  function copy() {
    if (!account) return 'Sign in to receive browser notifications.';
    if (ios() && !standalone()) return 'On iPhone or iPad, add Fidle to your Home Screen, open it there, then enable notifications.';
    if (!supported()) return 'This browser does not support background notifications. The Messages badge still shows unread messages.';
    if (Notification.permission === 'denied') return 'Notifications are blocked. Allow notifications for Fidle in your browser’s site settings, then try again.';
    if (enabled) return 'Enabled on this browser. New messages can notify you even when the Fidle tab is closed. Browser and system settings control delivery.';
    return 'Allow notifications to hear about new messages when the Fidle tab is closed.';
  }

  function panel() {
    const canEnable = account && supported() && !(ios() && !standalone());
    return '<section class="browser-notification-settings"><h3>Browser notifications</h3><p>' + escape(copy()) + '</p>'
      + (canEnable ? '<div class="request-actions">'
        + (enabled ? '<button class="button subtle" type="button" data-push-action="test">Send test notification</button><button class="button subtle" type="button" data-push-action="disable">Turn off on this browser</button>'
          : '<button class="button primary" type="button" data-push-action="enable">Enable browser notifications</button>') + '</div>' : '')
      + '<p class="push-status" role="status">' + escape(status) + '</p></section>';
  }

  async function open() {
    openDialog('Notification settings',panel());
    try {
      const reg = await worker();
      enabled = !!(reg && await reg.pushManager.getSubscription() && Notification.permission === 'granted');
      redraw();
    } catch {}
  }

  function redraw() {
    const current = dialog.querySelector('.browser-notification-settings');
    if (current) current.outerHTML = panel();
    for (const button of dialog.querySelectorAll('[data-push-action]')) button.disabled = busy;
  }

  async function action(name) {
    if (busy || !account) return;
    const user = account;
    busy = true; status = ''; redraw();
    try {
      if (name === 'enable') {
        // Permission must be requested directly from the user's click.
        const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (permission !== 'granted') throw new Error(permission === 'denied' ? 'Allow notifications in your browser’s site settings to continue.' : 'Permission was not granted. You can try again when ready.');
        const config = await api();
        if (!config.enabled) throw new Error('Browser notifications are not configured yet.');
        const reg = await worker(true);
        const key = Uint8Array.from(atob(config.publicKey.replace(/-/g,'+').replace(/_/g,'/')),c => c.charCodeAt(0));
        const subscription = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
        if (account !== user) throw new Error('Your account changed. Open notification settings again.');
        await api({action:'subscribe',userId:user,subscription:subscription.toJSON()});
        if (account !== user) return;
        await tellWorker(user);
        enabled = true;
        status = 'Notifications enabled. Use Send test notification to check your browser and system settings.';
      } else {
        const reg = await worker();
        const subscription = await reg?.pushManager.getSubscription();
        if (!subscription) { enabled = false; throw new Error('Enable notifications on this browser first.'); }
        if (name === 'disable') {
          await api({action:'unsubscribe',endpoint:subscription.endpoint});
          await subscription.unsubscribe();
          enabled = false;
          await tellWorker(null);
          status = 'Browser notifications turned off.';
        } else if (name === 'test') {
          await api({action:'test',endpoint:subscription.endpoint});
          status = 'Test sent. If nothing appears, check your browser’s notification permission and your device’s Do Not Disturb settings.';
        }
      }
    } catch (error) { status = error.message || 'Couldn’t enable notifications on this browser.'; }
    finally { busy = false; redraw(); }
  }

  async function signOut() {
    await tellWorker(null).catch(() => {});
    const reg = await worker().catch(() => null);
    const subscription = await reg?.pushManager.getSubscription();
    if (subscription) {
      await api({action:'unsubscribe',endpoint:subscription.endpoint}).catch(() => {});
      await subscription.unsubscribe().catch(() => {});
    }
    enabled = false;
  }

  function badge(value,source = 'activity') {
    badgeCounts[source] = value;
    const count = badgeCounts.activity + badgeCounts.messages;
    document.title = count ? '(' + count + ') ' + originalTitle : originalTitle;
    const favicon = document.querySelector('#fidle-favicon');
    if (favicon) favicon.href = count ? './icon-unread.svg' : './icon.svg';
    try {
      const promise = count ? navigator.setAppBadge?.(count) : navigator.clearAppBadge?.();
      promise?.catch(() => {});
    } catch {}
  }

  document.addEventListener('click',event => {
    const button = event.target.closest('[data-push-action]');
    if (button) action(button.dataset.pushAction);
  });
  return {syncAccount,open,signOut,badge};
})();
