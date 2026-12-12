const $ = id => document.getElementById(id);
function draw() {
  const width = Number($('width').value);
  const outside = width >= 913 && width <= 917 && $('fix').getAttribute('aria-pressed') === 'false';
  $('experiment').classList.toggle('failing',outside);
  $('experiment').style.setProperty('--delta', (width - 915) + 'px');
  $('size').textContent = width + ' px';
  $('width').setAttribute('aria-valuetext',width + ' pixels');
  $('result').textContent = outside ? '25 px outside' : '13 px inside';
}
$('width').oninput = draw;
$('fix').onclick = () => {
  const fixed = $('fix').getAttribute('aria-pressed') !== 'true';
  $('fix').setAttribute('aria-pressed',String(fixed));
  $('fix').textContent = fixed ? 'Undo fix' : 'Preview fix';
  $('instruction').textContent = fixed
    ? 'Removing the offset keeps the button inside its frame at every width shown.'
    : 'Try 913–917 px. These are the only five widths where the button sticks out.';
  draw();
};
draw();

const filters = document.querySelectorAll('[data-group]');
const scenarios = document.querySelectorAll('[data-kind]');
for (const filter of filters) {
  filter.onclick = () => {
    const group = filter.dataset.group;
    for (const button of filters) button.setAttribute('aria-pressed',String(filter === button));
    for (const link of scenarios) link.hidden = group !== 'all' && link.dataset.kind !== group;
    $('count').textContent = [...scenarios].filter(link => !link.hidden).length + ' bugs';
  };
}
document.querySelector('.filters').hidden = false;
