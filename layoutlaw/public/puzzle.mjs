import { presets, samples } from './model.mjs';
import { targets } from './constraints.mjs';

export const navigation = {
  key:'repair-nav', title:'Colliding navigation',
  hint:'Compare the gap between the two links on a phone and a tablet.',
  rule:'Keep both links visible at every width. “How it works” must stay left of “Rule checker” without overlapping.',
  tokens:['how','shown','checker','shown','and','how','checker','leftOf','and'],
  fix:'Remove the horizontal offset from How it works.',
};

export const challenges = [
  {
    key:'layout-repaired', title:'Covered action',
    hint:'Watch the bottom of the phone screen. Can you still tap the whole button?',
    rule:'The footer must never cover the Verify button.',
    tokens:['verify','footer','disjoint'],
    fix:'Position Verify 8 px above each responsive footer height.',
  },
  {
    key:'repair-figure', title:'Escaping diagram',
    hint:'Look at the right edge of the illustration on a wide phone.',
    rule:'The figure should stay inside the screen horizontally.',
    tokens:['figure','viewport','insideX'],
    fix:'Let the illustration shrink to the available column width.',
  },
  {
    key:'repair-target', title:'Tiny tap target',
    hint:'A navigation link looks fine on a tablet, but its hit area shrinks.',
    rule:'The Rule checker link must be at least 44 px tall.',
    tokens:['checker.height','44','>='],
    fix:'Keep a 44 px minimum height on the Rule checker link.',
  },
  {
    key:'repair-copy', title:'Clipped description',
    hint:'On a small laptop, can you read the entire paragraph below the heading?',
    rule:'The hero description must fit without clipping.',
    tokens:['lead','fits'],
    fix:'Let the paragraph grow to its full content height.',
  },
  {
    key:'repair-link', title:'Missing link',
    hint:'Short landscape screens lose a link below the introduction.',
    rule:'The Follow a rule link must stay visible.',
    tokens:['follow','shown'],
    fix:'Keep the link rendered on short screens.',
  },
  navigation,
  {
    key:'repair-padding', title:'Cramped equation',
    hint:'Check the left inset on the equation strip just above phone widths.',
    rule:'The formula strip needs at least 16 px of left padding.',
    tokens:['formula.paddingLeft','16','>='],
    fix:'Restore the original 20 px of left padding.',
  },
  {
    key:'repair-mark', title:'Off-center logo',
    hint:'Compare the orange mark with its square frame on a small desktop.',
    rule:'The logo mark must be horizontally centered in its frame.',
    tokens:['mark','markFrame','centeredX'],
    fix:'Remove the offset and let the grid center the mark.',
  },
  {
    key:'repair-label', title:'Clipped button label',
    hint:'Enlarge the text on a small laptop. Does the button allow enough room for its label?',
    rule:'The Verify label must be no wider than its allotted space.',
    tokens:['verifyLabel.width','labelSlot.width','<='],
    fix:'Let the label area scale with the text.',
  },
  {
    key:'repair-edge', title:'Five-pixel escape',
    hint:'The presets all look fine. Check whether Action A escapes the illustrated viewport between breakpoints.',
    rule:'Action A must stay horizontally inside the illustrated viewport.',
    tokens:['actionA','wire','insideX'],
    fix:'Remove the offset so the action stays inside the diagram.',
  },
];

export const devices = [
  ['Desktop',1440,900], ['Phone',390,844], ['Wide phone',480,900], ['Tablet',744,900],
  ['Portrait',900,1080], ['Laptop',1080,768], ['Landscape',844,500], ['Large text',375,667,150],
].map(([label,width,height,scale=100]) => ({label,width,height,scale}));

export const settingKey = s => [s.width,s.height,s.scale].join('/');
const edges = [320,419,420,430,431,515,516,639,640,767,768,849,850,960,961,1023,1024,1130,1131,3840];
export const settings = [...new Map([
  ...devices, ...samples,
  ...edges.flatMap(width => [100,200].map(scale => ({width,height:900,scale}))),
  ...[600,601].map(height => ({width:900,height,scale:100})),
].map(s => [settingKey(s),s])).values()];

export function apply(frame, setting, repairs) {
  const doc = frame.contentDocument;
  frame.style.width = setting.width + 'px';
  frame.style.height = setting.height + 'px';
  for (const {key} of challenges) doc.documentElement.classList.toggle(key, repairs.has(key));
  doc.documentElement.style.fontSize = setting.scale * 0.16 + 'px';
  frame.getBoundingClientRect();
}

export function read(doc, setting, fields, peers) {
  const values = {};
  const view = doc.defaultView;
  const nodes = new Map();
  for (const key of fields) {
    if (key === 'scale') { values.scale = setting.scale * 64; continue; }
    const [id, metric] = key.split('.');
    if (id === 'peer') {
      values[key] = Math.round(peers[0].box[metric]*64);
      continue;
    }
    if (!nodes.has(id)) {
      const node = id === 'viewport' ? doc.documentElement : doc.querySelector(targets[id][0]);
      if (!node) throw new Error('Could not locate ' + id + ' on the page.');
      nodes.set(id,node);
    }
    const node = nodes.get(id);
    const box = id === 'viewport' ? new DOMRect(0,0,view.innerWidth,view.innerHeight) : node.getBoundingClientRect();
    let value;
    if (metric === 'visible') value = Number(node.checkVisibility({opacityProperty:true,visibilityProperty:true}) && box.width > 0 && box.height > 0);
    else if (metric === 'fontSize' || metric.startsWith('padding')) value = parseFloat(view.getComputedStyle(node)[metric]);
    else if (metric in box) value = box[metric];
    else value = node[metric];
    values[key] = Math.round(value * 64);
  }
  return values;
}

// Enumerate painted content at the current scroll position. A link, footer or
// illustration counts once, even when it contains its own labels and icons.
export function scanPeers(doc, id) {
  const subject = doc.querySelector(targets[id][0]);
  const visible = node => node.checkVisibility({opacityProperty:true,visibilityProperty:true});
  if (!subject || !visible(subject)) throw new Error('The target is hidden at a tested size. Try a visibility rule.');
  const a = subject.getBoundingClientRect();
  const view = doc.defaultView;
  const peers = [];
  const groups = 'button,a[href],footer,figure,svg,video,img,canvas,input,textarea,select,[role="button"]';
  for (const node of doc.body.querySelectorAll('*')) {
    if (node.contains(subject) || subject.contains(node) || !visible(node)) continue;
    const owner = node.parentElement.closest(groups);
    if (owner && !owner.contains(subject)) continue;
    const style = view.getComputedStyle(node);
    const content = [...node.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!node.matches(groups) && !content && style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
        style.backgroundImage === 'none' && style.borderTopWidth === '0px') continue;
    const b = node.getBoundingClientRect();
    if (!b.width || !b.height || b.right <= 0 || b.bottom <= 0 || b.left >= view.innerWidth || b.top >= view.innerHeight) continue;
    const gap = Math.max(a.left-b.right, b.left-a.right, a.top-b.bottom, b.top-a.bottom);
    const name = node.localName + (node.id ? '#' + node.id : node.classList[0] ? '.' + node.classList[0] : '');
    peers.push({node, name, gap, box:b});
  }
  if (!peers.length) throw new Error('No visible peers to compare at this size.');
  // The smallest signed separation is negative iff at least one peer intersects.
  return peers.sort((left,right) => left.gap-right.gap);
}
