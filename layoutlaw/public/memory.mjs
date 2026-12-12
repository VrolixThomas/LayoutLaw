import { agentContext, standards, suggestions } from './standards.mjs';
import { compile } from './constraints.mjs';
import { read } from './puzzle.mjs';

const $ = id=>document.getElementById(id);
const example = {standards:{target:48},learning:true,failures:{'layout-repaired':2}};

export function connectMemory({profile,lookup,canRecall,recall,changeSize}) {
  let demo = location.hash==='#memory-demo' || !profile;
  let generation = 0;
  let live;
  const panel = $('memory');
  const list = $('preferenceList');

  function value(label,px) {
    const row = document.createElement('div');
    const number = document.createElement('strong');
    number.textContent = px+' px';
    row.append(label,number);
    list.append(row);
  }

  function renderProfile() {
    if (!panel.open) return;
    const state = demo ? example : profile();
    const context = agentContext(state);
    const top = context.suggestions[0];
    const count = Object.keys(context.standards).length;
    $('repeatHeading').textContent = top ? 'Suggested after '+top.failures+' failures' : 'Recurring bugs';
    $('repeatSummary').textContent = top ? top.summary :
      state.learning ? 'A check becomes a suggestion after two failures.' : 'Turn on learning to spot repeat failures.';
    $('reviewRepeat').textContent = top ? 'Review suggestions' : state.learning ? 'Learning settings' : 'Set up learning';
    $('agentScope').textContent = demo ? 'Live preview' : 'Read-only';
    $('reviewRepeat').hidden = $('reviewAgent').hidden = demo;
    if (demo) {
      if (live) measure(...live);
    } else {
      const checks = count + context.suggestions.filter(s=>!Object.hasOwn(context.standards,s.key)).length;
      $('agentSummary').textContent = checks ? checks+' check'+(checks===1?'':'s')+' to share from your standards and recurring bugs.' :
        'Share saved standards and recurring checks across projects.';
      $('reviewAgent').textContent = Date.parse(state.agentUntil)>Date.now() ? 'Manage agent access' : 'Connect an agent';
    }
  }

  // Only measure the visible preview. Never submit demo data to a user profile.
  const checks = [
    ['Tap size',compile(standards.target.tokens(String(example.standards.target)))],
    ['Footer overlap',compile(suggestions(example.standards,example.failures)[0].tokens)],
  ];
  function measure(doc,size) {
    live = [doc,size];
    if (!demo || !panel.open) return;
    const result = $('agentSummary');
    if (!doc.querySelector('.verify') || !doc.querySelector('footer')) {
      result.textContent = 'Preview unavailable';
      return;
    }
    result.replaceChildren(...checks.map(([name,rule])=>{
      const row = document.createElement('div');
      const verdict = document.createElement('strong');
      const passed = rule.evaluate(read(doc,size,rule.fields));
      verdict.textContent = passed ? 'Pass' : 'Fail';
      verdict.className = passed ? 'good' : 'bad';
      row.append(name,verdict);
      return row;
    }));
    $('switchPreview').textContent = size.width===390 ? 'Try desktop size' : 'Try phone size';
  }

  async function refresh() {
    const id = ++generation;
    if (!panel.open) return;
    $('myMemory').setAttribute('aria-pressed',String(!demo));
    $('demoMemory').setAttribute('aria-pressed',String(demo));
    $('memoryMode').textContent = demo && !profile ? 'Demo profile' : '';
    $('memoryControls').hidden = demo;
    $('usePreference').hidden = true;
    $('demoActions').hidden = !demo;
    $('recallTitle').textContent = demo ? 'Remembered preference' : 'From Coere';
    list.replaceChildren();
    renderProfile();
    if (demo) {
      value('Minimum tap size',example.standards.target);
      return;
    }
    list.textContent = 'Looking up your preferences…';
    try {
      const {height,candidates} = await lookup();
      if (id!==generation) return;
      list.replaceChildren();
      if (height!=null) value('Minimum button height',height);
      for (const [key,n] of Object.entries(candidates)) {
        if (key==='target' && height===n) continue;
        value(standards[key].label,n);
      }
      if (!list.childElementCount) list.textContent = 'No matching pixel preferences yet.';
      $('usePreference').hidden = !canRecall;
      $('usePreference').textContent = height==null ? 'Try a 48 px preference' : 'Use my preferred height';
      $('usePreference').onclick = ()=>recall(height==null ? 0 : 1);
    } catch {
      if (id===generation) list.textContent = 'Coere unavailable. Reopen to retry.';
    }
  }

  function openSettings(id) {
    $('personal').open = true;
    $(id).open = true;
    $(id).querySelector('summary').focus({preventScroll:true});
    $('personal').scrollIntoView({block:'start'});
  }
  $('reviewAgent').onclick = ()=>openSettings('agentSettings');
  $('reviewRepeat').onclick = ()=>openSettings('learningSettings');
  $('switchPreview').onclick = ()=>changeSize(live?.[1].width===390 ? 'Desktop' : 'Phone');
  $('memoryViews').hidden = !profile;
  $('memoryOverview').hidden = panel.hidden = false;
  $('myMemory').onclick = ()=>{ demo=false; refresh(); };
  $('demoMemory').onclick = ()=>{ demo=true; refresh(); };
  let wasOpen = panel.open;
  panel.ontoggle = ()=>{
    if (wasOpen===panel.open) return;
    wasOpen = panel.open;
    refresh();
    if (panel.open) panel.scrollIntoView({block:'nearest'});
  };
  if (panel.open) refresh();
  if (location.hash==='#memory-demo') {
    panel.open = true;
    panel.scrollIntoView({block:'start'});
  }
  return {measure,renderProfile,clear(){
    generation++;
    list.replaceChildren();
    $('usePreference').hidden = true;
    if (panel.open) refresh();
  }};
}
