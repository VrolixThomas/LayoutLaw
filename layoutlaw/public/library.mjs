import { challenges } from './puzzle.mjs';

const $ = id => document.getElementById(id);
export async function connectLibrary({snapshot,rerun,busy}) {
  let profile = {};
  let queued;
  let running = false;
  const notice = text => { $('testStatus').textContent = text; };

  async function request(action,fields={}) {
    const response = await fetch('./library',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,account:profile.id,...fields})});
    if (!response.ok) throw Error(await response.text());
    profile = await response.json();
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
    $('account').textContent = name ? 'Sign out' : 'Sign in';
    $('identity').textContent = name ? name + ' · ' + rules.length + ' saved' : 'Save your rules in a local account and rerun them after changes.';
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
  $('account').onclick = async () => {
    if (busy() || running) return;
    if (!profile.id) { $('accounts').showModal(); return; }
    try { await request('logout'); location.assign('./checker'); }
    catch (error) { notice(error.message); }
  };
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
  catch { notice('Test storage unavailable. Reload to reconnect.'); }
  return profile.id;
}
