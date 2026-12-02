// Optional browser preferences never gate reading or the existing review client.
const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* session-only */ } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* session-only */ } },
};
let client = storage.get('spec-review-client');
if (!client) {
  client = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  storage.set('spec-review-client', client);
}
const page = location.pathname.replace(/\/index\.html$|\.html$/, '').replace(/\/+$/, '') || '/';
const preferenceKey = (name) => `spec-review-${name}:${client}:${page}`;

const tutorial = document.querySelector('.commenting-tutorial');
const help = document.querySelector('.commenting-help');
const title = document.querySelector('h1');
if (tutorial && help && title) {
  const motion = tutorial.querySelector('.tutorial-motion');
  const still = tutorial.querySelector('.tutorial-still');
  const replay = tutorial.querySelector('.tutorial-replay');
  const close = tutorial.querySelector('.tutorial-close');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const key = preferenceKey('tutorial');
  title.before(tutorial);
  title.after(help);
  function stop() {
    motion.removeAttribute('src');
    motion.hidden = true;
    still.hidden = false;
  }
  function play() {
    still.hidden = true;
    motion.hidden = false;
    motion.src = `${motion.dataset.src}?replay=${Date.now()}`;
  }
  motion.addEventListener('error', stop);
  function show() {
    tutorial.hidden = false;
    help.hidden = true;
    storage.set(key, 'seen');
    if (reduced.matches) stop();
    else play();
  }
  close.hidden = replay.hidden = false;
  close.addEventListener('click', () => {
    stop();
    tutorial.hidden = true;
    help.hidden = false;
    help.focus();
  });
  replay.addEventListener('click', play);
  help.addEventListener('click', () => { show(); close.focus(); });
  reduced.addEventListener('change', () => { if (reduced.matches) stop(); });
  if (storage.get(key) === 'seen') {
    tutorial.hidden = true;
    help.hidden = false;
  } else show();
}

function readWidths(key) {
  try {
    const value = JSON.parse(storage.get(key));
    return Array.isArray(value) && value.every((n) => Number.isFinite(n) && n > 0) ? value : null;
  } catch { return null; }
}
// Clamp remembered proportions without erasing the reader's wider-screen preference.
function fit(weights, available, minimum) {
  const result = Array(weights.length).fill(0);
  let remaining = weights.map((_, i) => i);
  let budget = available;
  while (remaining.length) {
    const total = remaining.reduce((sum, i) => sum + weights[i], 0);
    const fixed = remaining.filter((i) => budget * weights[i] / total < minimum);
    if (!fixed.length) {
      remaining.forEach((i) => { result[i] = budget * weights[i] / total; });
      break;
    }
    fixed.forEach((i) => { result[i] = minimum; budget -= minimum; });
    remaining = remaining.filter((i) => !fixed.includes(i));
  }
  return result;
}

const groups = document.querySelectorAll('.scope, .moves, .card-grid, .op-previews, [data-resizable-sections]');
groups.forEach((root) => {
  const sections = [...root.children];
  if (sections.length < 2) return;
  const name = root.id || sections.map((section) => section.querySelector('h2,h3,.card-title,strong')?.textContent || section.textContent.slice(0, 50)).join(' ');
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const key = preferenceKey(`widths:${slug}`);
  const tools = document.createElement('div');
  tools.className = 'review-ui section-width-tools no-annotate';
  tools.hidden = true;
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset widths';
  tools.append(reset);
  root.before(tools);
  let saved = readWidths(key);
  let widths = [];
  let handles = [];
  let gap = 0;
  let minimum = 0;
  let drag = null;
  let lastWidth = -1;

  function apply() {
    root.style.gridTemplateColumns = widths.map((width) => `minmax(0, ${width}fr)`).join(' ');
    let offset = 0;
    handles.forEach((handle, i) => {
      offset += widths[i];
      handle.style.insetInlineStart = `${offset + gap * i}px`;
      const pair = widths[i] + widths[i + 1];
      handle.setAttribute('aria-valuenow', String(Math.round(100 * widths[i] / pair)));
      handle.setAttribute('aria-valuemin', String(Math.ceil(100 * minimum / pair)));
      handle.setAttribute('aria-valuemax', String(Math.floor(100 * (pair - minimum) / pair)));
      handle.setAttribute('aria-valuetext', `${Math.round(widths[i])} pixels for the section before this divider`);
    });
    dispatchEvent(new Event('spec-layout-change'));
  }
  function remember() {
    saved = widths.map((width) => width / widths.reduce((a, b) => a + b, 0));
    storage.set(key, JSON.stringify(saved));
  }
  function adjust(index, change) {
    const pair = widths[index] + widths[index + 1];
    widths[index] = Math.max(minimum, Math.min(pair - minimum, widths[index] + change));
    widths[index + 1] = pair - widths[index];
    apply();
  }
  function endDrag(event) {
    if (!drag || (event && event.pointerId !== drag.pointer)) return;
    const active = drag;
    drag = null;
    if (active.handle.hasPointerCapture(active.pointer)) active.handle.releasePointerCapture(active.pointer);
    document.documentElement.classList.remove('is-resizing');
    remember();
  }
  function makeHandle(index) {
    const handle = document.createElement('div');
    handle.className = 'section-divider review-ui no-annotate';
    handle.tabIndex = 0;
    handle.role = 'separator';
    handle.setAttribute('aria-orientation', 'vertical');
    const first = sections[index].querySelector('h2,h3,.card-title,strong')?.textContent || sections[index].textContent.slice(0, 45);
    const second = sections[index + 1].querySelector('h2,h3,.card-title,strong')?.textContent || sections[index + 1].textContent.slice(0, 45);
    handle.setAttribute('aria-label', `Resize ${first.trim()} and ${second.trim()}`);
    handle.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const direction = getComputedStyle(root).direction === 'rtl' ? -1 : 1;
      adjust(index, (event.key === 'ArrowRight' ? 1 : -1) * direction * (event.shiftKey ? 40 : 10));
      remember();
    });
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      handle.focus();
      handle.setPointerCapture(event.pointerId);
      drag = { handle, pointer: event.pointerId, x: event.clientX };
      document.documentElement.classList.add('is-resizing');
    });
    handle.addEventListener('pointermove', (event) => {
      if (!drag || drag.handle !== handle || drag.pointer !== event.pointerId) return;
      const direction = getComputedStyle(root).direction === 'rtl' ? -1 : 1;
      adjust(index, (event.clientX - drag.x) * direction);
      drag.x = event.clientX;
    });
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);
    handle.addEventListener('lostpointercapture', endDrag);
    root.append(handle);
    return handle;
  }
  function layout() {
    if (drag) endDrag();
    handles.forEach((handle) => handle.remove());
    handles = [];
    root.classList.remove('sections-stacked');
    root.style.removeProperty('grid-template-columns');
    const style = getComputedStyle(root);
    if (style.display !== 'grid' || !root.getClientRects().length) { tools.hidden = true; return; }
    // auto-fit includes collapsed zero-width tracks; they are not sections.
    const tracks = style.gridTemplateColumns.split(/\s+/).map(parseFloat).filter((width) => Number.isFinite(width) && width > 0);
    gap = parseFloat(style.columnGap) || 0;
    // Measure the relative CSS minimum in its actual font and browser preference context.
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:var(--section-min,20rem)';
    root.append(probe);
    minimum = probe.getBoundingClientRect().width;
    probe.remove();
    const available = root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - gap * (tracks.length - 1);
    if (tracks.length < 2 || available < minimum * tracks.length) {
      root.classList.add('sections-stacked');
      tools.hidden = true;
      return;
    }
    const preferred = saved?.length === tracks.length ? saved : tracks;
    widths = fit(preferred, available, minimum);
    handles = tracks.slice(1).map((_, i) => makeHandle(i));
    tools.hidden = false;
    apply();
  }
  reset.addEventListener('click', () => { saved = null; storage.remove(key); layout(); reset.focus(); });
  new ResizeObserver(() => {
    if (Math.abs(root.clientWidth - lastWidth) < .5) return;
    lastWidth = root.clientWidth;
    layout();
  }).observe(root);
  document.fonts?.ready.then(layout);
  layout();
});
