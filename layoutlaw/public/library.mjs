import { accountName, accountRequest, announceSession, displayAccount, focusAccountSection, watchSession } from './account.mjs';
import { challenges } from './puzzle.mjs';

const $ = id => document.getElementById(id);
export async function connectLibrary({snapshot,rerun,busy}) {
  const online = document.documentElement.hasAttribute('data-hosted');
  $('emailLogin').hidden = $('emailNote').hidden = online;
  let profile = {hosted:online};
  $('loginSite').textContent = 'This browser · '+location.host;
  let queued;
  let running = false;
  const notice = text => {
    $('library').open = true;
    $('testStatus').textContent = text;
  };

  async function request(action,fields={}) {
    profile = await accountRequest(action,{account:profile.id,...fields});
    render();
  }

  async function execute(tests) {
    if (busy() || running) return;
    running = true;
    const counts = {proved:0,failed:0,sampled:0,inconclusive:0};
    try {
      for (const [index,test] of tests.entries()) {
        notice('Checking ' + (index+1) + ' of ' + tests.length + '…');
        const status = await rerun(test);
        if (!status) { notice('Run cancelled.'); return; }
        counts[status]++;
        await request('record',{id:test.id,status});
      }
      notice(Object.entries(counts).filter(([,n])=>n).map(([label,n])=>n+' '+label).join(' · '));
    } catch (error) { notice(error.message); }
    finally { running = false; }
  }

  function render() {
    const {name,rules=[]} = profile;
    $('access').hidden = Boolean(profile.hosted);
    $('cloud').hidden = !profile.hosted;
    $('github').hidden = !profile.github;
    if (online && !name && !profile.github) $('accessStatus').textContent = 'GitHub sign-in is unavailable. Reload to try again.';
    $('identity').textContent = name ? rules.length+' saved for '+accountName(profile) :
      'Guest mode · Sign in to save and rerun your tests.';
    $('memoryOwner').textContent = 'Coere remembers custom rules and replies for '+
      (name ? accountName(profile) : 'this browser')+'.';
    $('tests').replaceChildren();
    $('suite').hidden = !rules.length;
    for (const rule of rules) {
      const row = document.createElement('article');
      const run = document.createElement('button');
      run.textContent = rule.summary;
      run.title = 'Run saved test';
      run.onclick = () => execute([rule]);
      const info = document.createElement('small');
      const variants = challenges.filter(c=>rule.repairs.includes(c.key)).map(c=>c.title);
      info.textContent = [variants.length ? 'Fixes applied · ' + variants.join(', ') : 'Original CSS',
        rule.runs ? rule.status + ' · ' + rule.runs + (rule.runs === 1 ? ' run · ' : ' runs · ') + new Date(rule.lastRun).toLocaleString() : 'Not run yet'].join('\n');
      const remove = document.createElement('button');
      remove.className = 'quiet';
      remove.textContent = 'Remove';
      remove.onclick = async () => {
        if (busy() || running || !confirm('Remove this saved test?')) return;
        try { await request('remove',{id:rule.id}); notice('Test removed.'); }
        catch (error) { notice(error.message); }
      };
      row.append(run,info,remove);
      $('tests').append(row);
    }
    const suite = {version:1,rules:rules.map(({summary,tokens,repairs})=>({name:summary,tokens,repairs}))};
    $('export').href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(suite,null,2));
  }
  $('runAll').onclick = () => execute(profile.rules);
  $('saveTest').onclick = async () => {
    if (busy() || running) return;
    const test = snapshot();
    if (!test) return;
    if (!profile.id) {
      queued = test;
      $('accessStatus').textContent = 'Sign in or create an account to save this test.';
      $('accounts').showModal();
      return;
    }
    try {
      await request('save',test);
      notice('Test saved. Select it to rerun this CSS variant.');
      $('library').scrollIntoView({block:'nearest'});
    } catch (error) { notice(error.message); }
  };
  let signedIn = false;
  let submitting = false;
  const pendingKey = 'layoutlaw.pending-test';
  async function begin(provider) {
    if (submitting) return;
    submitting = true;
    $('accessStatus').textContent = 'Starting sign-in…';
    try {
      const response = await fetch('./auth/start',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({provider,email:provider === 'email' ? $('email').value : undefined})});
      if (!response.ok) throw Error(await response.text());
      const result = await response.json();
      try {
        if (queued) localStorage.setItem(pendingKey,JSON.stringify({test:queued,expires:Date.now()+3600000}));
        else localStorage.removeItem(pendingKey);
      } catch { /* Sign-in still works if browser storage is unavailable. */ }
      if (result.location) location.assign(result.location);
      else $('accessStatus').textContent = 'Check your email for the sign-in link.';
    } catch (error) { $('accessStatus').textContent = error.message; }
    finally { submitting = false; }
  }
  $('github').onclick = () => begin('github');
  $('emailLogin').onsubmit = event => { event.preventDefault(); begin('email'); };
  $('accounts').addEventListener('cancel',e => {
    if (submitting || !$('keyInfo').hidden) e.preventDefault();
  });
  for (const action of ['create','login']) {
    $(action).onsubmit = async event => {
      event.preventDefault();
      if (signedIn || submitting) return;
      submitting = true;
      for (const button of $('accounts').querySelectorAll('button')) button.disabled = true;
      try {
        await request(action,action === 'create' ? {name:$('profileName').value} : {key:$('accessKey').value.trim()});
        signedIn = true;
        announceSession();
        $('accessKey').value = '';
        $('access').hidden = true;
        $('accessStatus').textContent = '';
        if (profile.key) {
          $('newKey').textContent = profile.key;
          $('accounts').querySelector('form[method="dialog"] button').hidden = true;
          $('keyInfo').hidden = false;
        }
        if (queued) {
          await request('save',queued);
          $('accessStatus').textContent = 'Test saved.';
        }
        if (action === 'login') $('accounts').close();
      } catch (error) { $('accessStatus').textContent = error.message; }
      finally {
        submitting = false;
        for (const button of $('accounts').querySelectorAll('button')) button.disabled = false;
      }
    };
  }
  $('continue').onclick = () => $('accounts').close();
  $('accounts').onclose = () => {
    if (signedIn) location.assign('./checker');
    queued = null;
    $('accessStatus').textContent = '';
  };
  try { await request('list'); }
  catch {
    displayAccount(null);
    notice('Account unavailable. Retry the account check to reconnect.');
    $('saveTest').disabled = true;
    return {};
  }
  displayAccount(profile,{signIn:()=>$('accounts').showModal(),busy:()=>busy() || running});
  watchSession(profile);
  const login = new URLSearchParams(location.search).get('login');
  if (login) history.replaceState(null,'','./checker');
  if (login === 'start' || login === 'failed') {
    if (profile.id) $('accountToggle').click();
    else {
      if (login === 'failed') $('accessStatus').textContent = 'Sign-in did not finish. Please try again in this browser.';
      $('accounts').showModal();
    }
  }
  if (login === 'ok' && profile.id) {
    announceSession();
    notice('Signed in as '+accountName(profile)+'.');
    try {
      const pending = JSON.parse(localStorage.getItem(pendingKey) || 'null');
      localStorage.removeItem(pendingKey);
      if (pending?.expires > Date.now() && confirm('Save this test to ' + profile.name + '?\n' + pending.test.summary)) {
        await request('save',pending.test);
        notice('Test saved.');
      }
    } catch { notice('Signed in. Run your test again to save it.'); }
  }
  if (location.hash === '#library') focusAccountSection('library');
  if (location.hash === '#memory' && profile.id && profile.memory) focusAccountSection('memory');
  return {id:profile.id,ai:profile.ai,memory:profile.memory,cloud:profile.hosted};
}
