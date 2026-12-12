import { replay, model, disjoint, samples, presets } from './model.mjs';

import { interpretRule } from './rule.mjs';
import { dependencies, describeNode, resolveElements, selectorHints } from './resolve.mjs';

const $ = id => document.getElementById(id);
const preview = $('preview');
let fixed = false;
let busy = false;
let site;
const screens = { ...presets, largeText: replay };
let screen = presets.desktop;
let measuredWidth = 0;
$('check').disabled = true;
try {
  const response = await fetch('./site');
  if (!response.ok) throw new Error('Could not load the checkout configuration.');
  site = await response.json();
  $('open-site').href = site.page;
  if (!site.project) {
    $('rule').value = 'Nothing may overlap the Buy button.';
    $('scope').textContent = 'Check Buy against the promo banner. Touching edges are allowed.';
    $('preset').value = 'largeText';
    screen = replay;
  }
  preview.src = site.page;
  $('check').disabled = false;
} catch (error) {
  $('message').textContent = error.message;
}

function styleCheckout(frame, fixedLayout, scale) {
  const root = frame.contentDocument.documentElement;
  root.classList.toggle(site.project ? 'layout-repaired' : 'fixed', fixedLayout);
  root.style.fontSize = (16 * scale / 100) + 'px';
}
function paintReplay() {
  preview.parentElement.style.aspectRatio = screen.width + '/' + screen.height;
  preview.parentElement.style.width = 'min(100%, ' + Math.min(780, screen.width) + 'px)';
  preview.style.width = screen.width + 'px';
  preview.style.height = screen.height + 'px';
  if (measuredWidth) preview.style.transform = 'scale(' + measuredWidth / screen.width + ')';
  const doc = preview.contentDocument;
  if (!doc?.documentElement || !site) return;
  styleCheckout(preview, fixed, screen.scale);
  preview.getBoundingClientRect();
  try {
    const rule = interpretRule($('rule').value, site.project);
    if (!rule) throw new Error('Unsupported rule.');
    const { buy, banner } = resolveElements(doc, rule);
    const gap = banner.getBoundingClientRect().top - buy.getBoundingClientRect().bottom;
    $('gap').textContent = Math.abs(gap).toFixed(1).replace(/\.0$/, '') + (gap < 0 ? ' px vertical overlap' : ' px clearance');
  } catch { $('gap').textContent = ''; }
}
function selectScreen(key) {
  $('preset').value = key;
  screen = screens[key];
  paintReplay();
}
$('preset').addEventListener('change', () => selectScreen($('preset').value));
preview.addEventListener('load', paintReplay);
paintReplay();
new ResizeObserver(([entry]) => {
  measuredWidth = entry.contentRect.width;
  preview.style.transform = 'scale(' + measuredWidth / screen.width + ')';
}).observe(preview.parentElement);

async function validate(fixedLayout, geometry, settings, rule, bindings) {
  const probe = document.createElement('iframe');
  probe.className = 'probe';
  probe.setAttribute('aria-hidden', 'true');
  probe.tabIndex = -1;
  probe.src = site.page;
  const loaded = new Promise((resolve, reject) => {
    probe.onload = resolve;
    probe.onerror = () => reject(new Error('Checkout could not load.'));
  });
  document.body.append(probe);
  try {
    await loaded;

    for (const sample of settings) {
      probe.style.width = sample.width + 'px';
      probe.style.height = sample.height + 'px';
      styleCheckout(probe, fixedLayout, sample.scale);
      // Flush the parent layout before reading the child viewport.
      probe.getBoundingClientRect();
      const doc = probe.contentDocument;
      const elements = dependencies(resolveElements(doc, rule));
      const keySet = Object.keys(elements);
      if (keySet.length !== Object.keys(bindings).length || keySet.some(key =>
        !bindings[key] || selectorHints(elements[key]).join() !== bindings[key].join())) {
        throw new Error('The resolved elements or positioning parent changed at width ' + sample.width + '.');
      }
      const boxes = Object.fromEntries(keySet.map(key => [key, elements[key].getBoundingClientRect()]));
      const expected = model(sample, geometry);
      if (Boolean(boxes.parent) !== Boolean(expected.parent)) throw new Error('The parent differs from the CSS model.');
      const sameEdges = Object.entries(expected).every(([name, edges]) =>
        Object.entries(edges).every(([edge, value]) => Math.abs(boxes[name][edge] - value) <= 0.05));
      const sameRule = disjoint(boxes.buy, boxes.banner) === disjoint(expected.buy, expected.banner);
      if (!sameEdges || !sameRule) throw new Error('Model mismatch at ' + sample.width + ' × ' + sample.height + ', ' + sample.scale + '%.');

    }

  } finally { probe.remove(); }
}

async function run(nextFixed) {
  if (busy) return;
  busy = true;
  $('check').disabled = $('toggle').disabled = $('rule').disabled = true;
  $('report').hidden = true;
  $('message').textContent = 'Resolving elements, checking Lean, and measuring the page…';
  try {
    const rule = interpretRule($('rule').value, site.project);
    if (!rule) throw new Error('Try “The footer must never cover the Verify button.”');
    const doc = preview.contentDocument;
    styleCheckout(preview, nextFixed, screen.scale);
    let elements;
    try {
      elements = dependencies(resolveElements(doc, rule));
    } finally { styleCheckout(preview, fixed, screen.scale); }
    const bindings = Object.fromEntries(Object.entries(elements).map(([key, el]) => [key, selectorHints(el)]));
    const response = await fetch('./check', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rule: $('rule').value, fixed: nextFixed, bindings }) });
    if (!response.ok) throw new Error(await response.text());
    const result = await response.json();
    fixed = nextFixed;
    const replayKey = Object.keys(screens).find(key => {
      const w = result.witness;
      return w && ['width', 'height', 'scale'].every(field => screens[key][field] === w[field]);
    });
    if (replayKey) selectScreen(replayKey);
    else paintReplay();
    $('report').dataset.state = result.status;
    $('verdict').textContent = { proved: 'Proved for the layout model', counterexample: 'Overlap found', inconclusive: 'Proof inconclusive' }[result.status];
    const w = result.witness;
    $('description').textContent = result.status === 'proved'
      ? ('The “' + rule.control + '” control clears the ' + rule.other) + ' for every integer width from 320–3840 px, height from 480–2160 px, and root font scale from 100–200%.'
      : result.status === 'counterexample' ? `Lean verified a counterexample at ${w.width} × ${w.height} and ${w.scale}% root font scale.` : result.detail;
    $('proof-rule').textContent = result.interpretation;
    $('resolution').textContent = 'disjoint(' + describeNode(elements.buy) + ', ' + describeNode(elements.banner) + ')';
    $('parents').textContent = elements.parent
      ? 'Viewport → ' + describeNode(elements.parent) + ' → ' + describeNode(elements.buy) + '. The footer is anchored to the viewport.'
      : 'Both resolved boxes are anchored to the viewport.';
    $('sheet-path').textContent = site.stylesheet;
    $('layout-css').textContent = result.css;
    $('theorem').textContent = result.theorem || 'No theorem generated.';
    $('source').textContent = result.source || '';
    $('checker-output').textContent = result.detail;
    $('download').hidden = !result.source;
    $('download').href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(result.source || '');
    $('toggle').textContent = fixed ? 'Restore original spacing' : 'Apply spacing fix and recheck';
    try {
      if (!result.geometry) throw new Error('Unsupported layout CSS.');
      const bounds = result.geometry.flatMap(region =>
        [region.min, region.max].flatMap(width => [100, 200].map(scale => ({ width, height: 900, scale }))));
      const candidates = [...samples, ...Object.values(presets), ...bounds, ...(w ? [w] : [])];
      const settings = [...new Map(candidates.map(s => [[s.width, s.height, s.scale].join('/'), s])).values()];
      await validate(fixed, result.geometry, settings, rule, bindings);
      $('browser').textContent = 'Browser matched the predicted edges and overlap at ' + settings.length + ' settings.';
    } catch (error) {
      $('verdict').textContent = 'Browser validation inconclusive';
      $('report').dataset.state = 'inconclusive';
      $('browser').textContent = error.message;
    }
    $('report').hidden = false;
    $('message').textContent = '';
  } catch (error) { $('message').textContent = error.message; }
  finally {
    busy = false;
    $('check').disabled = $('toggle').disabled = $('rule').disabled = false;
  }
}
$('checker').addEventListener('submit', event => { event.preventDefault(); run(fixed); });
$('toggle').addEventListener('click', () => run(!fixed));
$('rule').addEventListener('input', () => { $('report').hidden = true; $('message').textContent = ''; });
