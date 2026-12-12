const root = document.getElementById('accountBox');
const $ = id=>document.getElementById(id);
const local = ['127.0.0.1','localhost','[::1]'].includes(location.hostname);

export async function accountRequest(action,fields={}) {
  const response = await fetch('./library',{method:'POST',headers:{'Content-Type':'application/json'},
    cache:'no-store',body:JSON.stringify({action,...fields})});
  if (!response.ok) throw Error(await response.text());
  return response.json();
}

export function accountName(profile) {
  return profile.provider === 'github' && !profile.name.includes('@') ? '@'+profile.name : profile.name;
}

export function announceSession() {
  // Notify other tabs without sharing any identity or credential.
  try { localStorage.setItem('layoutlaw.session-change',String(Date.now())); } catch { /* Recheck on focus. */ }
}

function time(value) {
  return new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
}

async function showSessions(profile) {
  const message = $('sessionStatus');
  try {
    const {device,sessions} = await accountRequest('sessions',{account:profile.id});
    const current = sessions.find(s=>s.current_browser);
    const others = sessions.filter(s=>!s.current_browser);
    $('deviceName').textContent = device;
    $('started').textContent = current ? 'Signed in '+time(current.started_at) : '';
    message.textContent = current || others.length ? '' : 'Session details unavailable.';
    $('otherLogins').replaceChildren();
    for (const other of others) {
      const row = document.createElement('li');
      const date = document.createElement('small');
      date.textContent = time(other.started_at);
      row.append(other.device || 'Unknown browser',date);
      $('otherLogins').append(row);
    }
    $('otherSummary').textContent = 'Other sessions ('+others.length+')';
    $('otherDevices').hidden = !others.length;
    if (current && !others.length) message.textContent = 'No other sessions.';
  } catch { message.textContent = 'Other sessions unavailable.'; }
}

export function focusAccountSection(section) {
  const target = $(section);
  target.open = true;
  if (section === 'memory') {
    target.tabIndex = -1;
    target.setAttribute('aria-label','Coere memory');
    target.hidden = false;
  }
  target.focus({preventScroll:true});
  target.scrollIntoView({block:'center'});
}

export function displayAccount(profile,{signIn,busy=()=>false}={}) {
  if (!profile) {
    root.innerHTML = '<button type="button" class="account-toggle">Retry account check</button>';
    root.firstChild.onclick = ()=>location.reload();
    return;
  }
  if (!profile.id) {
    root.innerHTML = '<span class="guest-label">Guest</span><button type="button" class="account-toggle">Sign in</button>';
    root.querySelector('button').onclick = signIn || (()=>location.assign('./checker?login=start'));
    return;
  }
  const provider = {github:'GitHub',email:'email',supabase:'Supabase'}[profile.provider] || 'local key';
  const name = accountName(profile);
  root.innerHTML = `
    <button class="account-toggle" id="accountToggle" type="button" aria-expanded="false" aria-controls="accountPanel">
      <span class="account-avatar" aria-hidden="true"></span>
      <span class="account-label"><small>Signed in</small><strong dir="auto"></strong></span>
      <span class="account-arrow" aria-hidden="true"></span>
    </button>
    <section class="account-panel" id="accountPanel" aria-label="LayoutLaw account" hidden>
      <div class="account-info"><small id="signedVia"></small><strong dir="auto" id="signedName"></strong></div>
      <div class="account-info">
        <small class="device-heading">This browser</small>
        <strong id="deviceName">Current session</strong>
        <div id="accountSite"></div><div id="started"></div>
        <span id="sessionStatus" role="status">Checking other sessions…</span>
        <details id="otherDevices" hidden><summary id="otherSummary">Other sessions</summary><ul id="otherLogins"></ul></details>
      </div>
      <div class="account-info">
        <a id="openStandards" href="./checker#standards">Design standards &amp; agents <span aria-hidden="true">↗</span></a>
        <a id="openTests" href="./checker#library">My saved tests <span aria-hidden="true">↗</span></a>
        <div id="dataScope"></div>
      </div>
      <div class="account-info">
        <a id="openMemory" href="./checker#memory">Coere memory <span aria-hidden="true">↗</span></a>
        <div id="memoryScope"></div>
      </div>
      <button type="button" id="signOut">Sign out of LayoutLaw here</button>
      <div role="alert" id="signOutError"></div>
    </section>`;
  const toggle = $('accountToggle');
  $('openStandards').hidden = !profile.hosted;
  if ($('personal')) $('openStandards').onclick = event=>{
    event.preventDefault();
    close();
    $('personal').open = true;
    $('personal').querySelector('summary').focus();
    $('personal').scrollIntoView({block:'start'});
  };
  const panel = $('accountPanel');
  toggle.querySelector('.account-avatar').textContent = Array.from(profile.name)[0]?.toUpperCase();
  toggle.querySelector('strong').textContent = name;
  toggle.setAttribute('aria-label','Signed in as '+name+' via '+provider+'. Account');
  $('signedName').textContent = name;
  $('signedVia').textContent = 'Signed in via '+provider;
  $('accountSite').textContent = (local ? 'Local site · ' : 'Live site · ')+location.host;
  $('dataScope').textContent = profile.hosted ? 'Saved tests sync across devices. Hunt progress stays in this browser.' :
    'Saved tests stay on this server. Hunt progress stays in this browser.';
  $('memoryScope').textContent = profile.memory ? 'Enabled for '+name+'. Use preferences or clear memory.' :
    'Disabled on this site.';
  if (!profile.memory) {
    $('openMemory').removeAttribute('href');
    $('openMemory').textContent = 'Coere memory';
  }
  function close() {
    toggle.setAttribute('aria-expanded','false');
    panel.hidden = true;
  }
  toggle.onclick = ()=>{
    if (!panel.hidden) return close();
    panel.hidden = false;
    toggle.setAttribute('aria-expanded','true');
    showSessions(profile);
  };
  document.addEventListener('click',event=>{ if (!root.contains(event.target)) close(); });
  document.addEventListener('focusin',event=>{ if (!root.contains(event.target)) close(); });
  root.addEventListener('keydown',event=>{
    if (event.key === 'Escape' && !panel.hidden) {
      close();
      toggle.focus();
    }
  });
  for (const [link,section] of [['openTests','library'],['openMemory','memory']]) {
    // The guide also has a #memory anchor, but only the checker has controls.
    if (!$('accounts') || !$(section) || !$(link).hasAttribute('href')) continue;
    $(link).onclick = event=>{
      event.preventDefault();
      close();
      focusAccountSection(section);
    };
  }
  $('signOut').onclick = async event=>{
    if (busy()) {
      $('signOutError').textContent = 'Finish or cancel the current check before signing out.';
      return;
    }
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await accountRequest('logout',{account:profile.id});
      announceSession();
      location.replace(location.pathname);
    } catch {
      $('signOutError').textContent = 'Could not sign out. Reload to check your account.';
      button.disabled = false;
    }
  };
}

// A different tab can sign in or out while the checker holds account-specific
// saved tests, hunt progress and AI controls. Hydrate all of them together.
export function watchSession(profile) {
  let checking = false;
  async function check() {
    if (checking || document.hidden || $('keyInfo')?.hidden === false) return;
    checking = true;
    try {
      const next = await accountRequest('session');
      if (next.id !== profile.id || next.name !== profile.name || next.provider !== profile.provider) location.reload();
    } catch { /* A network interruption does not imply a logout. */ }
    finally { checking = false; }
  }
  window.addEventListener('storage',e=>{ if (e.key === 'layoutlaw.session-change') check(); });
  window.addEventListener('pageshow',e=>{ if (e.persisted) check(); });
  window.addEventListener('focus',check);
  document.addEventListener('visibilitychange',check);
}

if (root && !$('accounts')) {
  const profile = await accountRequest('session').catch(()=>null);
  displayAccount(profile);
  if (profile) watchSession(profile);
}
