// Evaluate the fixed-position CSS model in CSS pixels.
export function model({ width, height, scale }, geometry) {
  const length = term => term.px + term.root * scale / 100;
  const boxes = {};
  for (const [name, style] of Object.entries(Array.isArray(geometry) ? geometry.find(r => width >= r.min && width <= r.max).boxes : geometry)) {
    const parent = style.position === 'absolute' ? boxes.parent : null;
    const bottom = (parent?.bottom ?? height) - length(style.bottom);
    const right = (parent?.right ?? width) - length(style.right);
    boxes[name] = {
      left: style.width ? right - length(style.width) : length(style.left), right,
      top: bottom - length(style.height), bottom,
    };
  }
  return boxes;
}

export function disjoint(a, b) {
  return a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
}

export const replay = { width: 375, height: 667, scale: 150 };
export const samples = [
  replay,
  ...[320, 3840].flatMap(width => [480, 2160].flatMap(height =>
    [100, 200].map(scale => ({ width, height, scale })))),
  ...[100, 109, 110, 200].map(scale => ({ ...replay, scale })),
];

export const presets = {
  desktop: { width: 1440, height: 900, scale: 100 },
  tablet: { width: 744, height: 900, scale: 100 },
  phone: { width: 390, height: 844, scale: 100 },
};

// Each certificate describes disjoint, inclusive integer boxes in W × H × Z.
// Refuse ambiguous input instead of displaying a double-counted total.
const domain = [[320,3840],[480,2160],[100,200]];
const volume = axes => axes.reduce((n,[a,b]) => n*(b-a+1),1);
export function coverage(bands) {
  const regions = bands.map(({min,max,low=480,high=2160,minScale=100,maxScale=200}) =>
    [[min,max],[low,high],[minScale,maxScale]]);
  for (const [i,axes] of regions.entries()) {
    if (axes.some(([a,b],k) => !Number.isInteger(a) || !Number.isInteger(b) ||
        a>b || a<domain[k][0] || b>domain[k][1])) throw new Error('Invalid proof interval.');
    if (regions.slice(0,i).some(other => axes.every(([a,b],k) =>
      a<=other[k][1] && b>=other[k][0]))) throw new Error('Overlapping proof intervals.');
  }
  const total = volume(domain);
  const failing = regions.reduce((n,axes) => n + volume(axes),0);
  return {total,passing:total-failing,failing};
}

export function inBand({width,height,scale}, {min,max,low=480,high=2160,minScale=100,maxScale=200}) {
  return width >= min && width <= max && height >= low && height <= high && scale >= minScale && scale <= maxScale;
}

export function replayFor({min,max,low=480,high=2160,minScale=100,maxScale=200}) {
  const within = (value,a,b) => Math.min(b,Math.max(a,value));
  return {width:Math.floor((min+max)/2),height:within(900,low,high),scale:within(100,minScale,maxScale)};
}
