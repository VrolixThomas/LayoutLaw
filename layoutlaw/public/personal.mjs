import { agentContext, parseStandards, rulesFor, standards, suggestions } from './standards.mjs';

const $ = id=>document.getElementById(id);
const empty = ()=>({standards:{},failures:{},learning:false});
export function connectStandards({account,memory,busy,check,onUpdate}) {
  let state = empty();
  let active = false;
  const outcomes = new Map();
  const notice = text=>{ $('personalStatus').textContent = text; };
  const show = ()=>{
    $('personal').open = true;
    $('personal').scrollIntoView({block:'start'});
  };
  async function request(operation,value) {
    const response = await fetch('./profile',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({account,operation,value})});
    if (!response.ok) throw Error(await response.text());
    return response.json();
  }
  async function task(work) {
    if (busy() || active) return;
    active = true;
    try { await work(); }
    catch (error) { notice(error.message); show(); }
    finally { active=false; }
  }
  function button(label,action) {
    const el = document.createElement('button');
    el.textContent = label;
    el.onclick = ()=>task(action);
    return el;
  }
  const fields = {};
  for (const [key,def] of Object.entries(standards)) {
    const label = document.createElement('label');
    const title = document.createElement('span');
    const sub = document.createElement('small');
    sub.textContent = def.subject;
    title.append(def.label+' (px)',sub);
    fields[key] = Object.assign(document.createElement('input'),{type:'number',step:1,min:0,max:9999,placeholder:def.example});
    label.append(title,fields[key]);
    $('standardFields').append(label);
  }
  function fill(values) {
    for (const [key,field] of Object.entries(fields)) field.value = values[key] ?? '';
  }
  function draft() {
    const entries = Object.entries(fields).filter(([,field])=>field.value!=='');
    if (!entries.length) throw Error('Fill the fields before saving.');
    const values = Object.fromEntries(entries.map(([key,field])=>[key,field.valueAsNumber]));
    rulesFor(values);
    return values;
  }
  const labels = {proved:'Proved',sampled:'Passed samples',failed:'Failed',inconclusive:'Inconclusive'};
  async function runOne(item) {
    const result = await check({...item,standard:Object.hasOwn(standards,item.key)?item.key:undefined});
    if (result) outcomes.set(item.key,result);
    render();
    return result;
  }
  function render() {
    const rules = rulesFor(state.standards);
    const recurring = state.learning ? suggestions(state.standards,state.failures) : [];
    $('personalCount').textContent = rules.length+' saved'+(recurring.length?' · '+recurring.length+' suggested':'');
    $('learning').checked = state.learning;
    const editing = !$('standardEditor').hidden;
    $('learningState').textContent = state.learning ? 'On' : 'Off';
    $('standardIntro').hidden = editing || rules.length>0;
    $('checkStandards').disabled = false;
    $('checkStandards').hidden = !rules.length || editing;
    $('editStandards').disabled = false;
    $('editStandards').classList.toggle('primary',!rules.length && !editing);
    $('editStandards').setAttribute('aria-expanded',String(editing));
    $('editStandards').textContent = editing ? 'Close editor' : rules.length ? 'Edit' : 'Add standards';
    $('standardRules').hidden = editing;
    $('standardRules').replaceChildren(...rules.map(item=>{
      const result = outcomes.get(item.key);
      const el = button(item.summary,()=>runOne(item));
      if (result) {
        const tag = document.createElement('small');
        tag.textContent = labels[result];
        el.append(tag);
        el.dataset.outcome = result;
      }
      return el;
    }));
    $('recommendations').replaceChildren(...recurring.map(item=>button(
      item.failures+' failures · '+item.summary,()=>runOne(item))));
    if (recurring.length) {
      const title = document.createElement('h3');
      title.textContent = 'Suggested checks';
      $('recommendations').prepend(title);
    }
    onUpdate();
    $('downloadProfile').href = 'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(agentContext(state),null,2));
    const valid = Date.parse(state.agentUntil)>Date.now();
    $('revokeAgent').hidden = !valid;
    $('issueAgent').textContent = valid?'Replace key':'Create key';
    $('agentExpiry').textContent = valid ? 'Expires '+new Date(state.agentUntil).toLocaleDateString() : '';
  }
  function dismiss() {
    $('agentKey').value = '';
    $('issued').hidden = true;
  }
  function load(data) {
    state = data;
    fill(state.standards);
    $('standardEditor').hidden = true;
    outcomes.clear();
    render();
  }
  function preview(text) {
    $('standardEditor').hidden = false;
    $('standardsText').value = text;
    fill(parseStandards(text));
    notice('Review these values before saving.');
    render();
  }
  function runAll() {
    return task(async()=>{
      show();
      const rules = rulesFor(state.standards);
      if (!rules.length) throw Error('Save standards before checking them.');
      outcomes.clear();
      let count = 0;
      for (const item of rules) {
        notice('Checking '+(count+1)+' of '+rules.length+'…');
        if (!await runOne(item)) break;
        count++;
      }
      notice(count+' of '+rules.length+' checked. Select a result to inspect it or save it as a test.');
      show();
    });
  }
  $('personal').hidden = false;
  $('checkStandards').disabled = true;
  $('editStandards').onclick = ()=>{
    $('standardEditor').hidden = !$('standardEditor').hidden;
    fill(state.standards);
    render();
  };
  $('parseStandards').onclick = ()=>task(()=>preview($('standardsText').value || $('standardsText').placeholder));
  $('importStandards').hidden = !memory;
  $('importStandards').onclick = ()=>task(async()=>{
    notice('Looking up your preferences…');
    const {candidates} = await request('import');
    if (Object.keys(candidates).length) {
      $('standardEditor').hidden = false;
      render();
    }
    for (const [key,n] of Object.entries(candidates)) fields[key].value=n;
    notice(Object.keys(candidates).length?'Review the imported values. Button height becomes the minimum for both dimensions.':'No matching pixel preferences in recent Coere memories.');
  });
  $('storeStandards').onclick = ()=>task(async()=>{
    const values = draft();
    notice('Saving…');
    load(await request('standards',values));
    $('standardsText').value = '';
    notice('Standards saved.'+(state.sync==='submitted'?' Sent to Coere.':state.sync?' Coere sync unavailable.':''));
  });
  $('checkStandards').onclick = runAll;
  $('learning').onchange = ()=>{
    const enabled = $('learning').checked;
    $('learning').checked = state.learning;
    task(async()=>{
      state=await request('learning',enabled);
      render();
      notice(enabled?'Learning enabled.':'Learning paused.');
    });
  };
  $('issueAgent').onclick = ()=>task(async()=>{
    if (!$('revokeAgent').hidden && !confirm('Replace the current key? Existing agents will lose access.')) return;
    const {token,...data} = await request('issue');
    state=data;
    $('agentKey').value = token;
    $('issued').hidden = false;
    render();
  });
  $('copyAgent').onclick = ()=>task(async()=>{
    await navigator.clipboard.writeText($('agentKey').value);
    notice('Key copied. Store it in your agent’s secret manager.');
  });
  $('hideAgent').onclick = dismiss;
  $('revokeAgent').onclick = ()=>task(async()=>{
    if (!confirm('Revoke the current read-only key?')) return;
    state = await request('revoke');
    dismiss();
    render();
    notice('Access revoked.');
  });
  $('agentSettings').ontoggle = ()=>{ if (!$('agentSettings').open) dismiss(); };
  task(async()=>{
    load(await request('read'));
    if (location.hash==='#standards') show();
  });
  return {
    profile:()=>state,
    lookup:()=>request('import'),
    match(tokens) {
      return rulesFor(state.standards).find(item=>JSON.stringify(item.tokens)===JSON.stringify(tokens))?.key;
    },
    interpret(text) {
      if (/^(?:check|run|apply)\b.*\bmy (?:usual |design |usual design )?standards[.!?]?$/i.test(text)) {
        runAll();
      } else if (/\b(?:standards|always|prefer|want)\b/i.test(text) && (text.match(/\d+\s*(?:px|pixels?)\b/gi)||[]).length>1) {
        show();
        task(()=>preview(text));
      } else return false;
      return true;
    },
    async failed(key) {
      if (!state.learning) return;
      try {
        state = await request('failed',key);
        render();
        if (state.promote) {
          $('personal').open = true;
          notice('Repeated failure. A new check is suggested below.'+(state.sync==='unavailable'?' Coere sync unavailable.':''));
        }
      } catch { notice('Could not record this failure.'); }
    },
    reset() {
      dismiss();
      $('standardsText').value = '';
      load(empty());
      notice('Design memory cleared.');
    },
  };
}
