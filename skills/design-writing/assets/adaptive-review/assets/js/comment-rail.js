// Each block owns a local reading measure and a nearby control, not a far-edge rail.
const ICON =
  '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2.75 3.75a1.5 1.5 0 0 1 1.5-1.5h7.5a1.5 1.5 0 0 1 1.5 1.5v5.5a1.5 1.5 0 0 1-1.5 1.5H7.2l-2.9 2.4a.35.35 0 0 1-.57-.27v-2.13h.52a1.5 1.5 0 0 1-1.5-1.5z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const squash = (s) => (s || '').replace(/\s+/g, '');
const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim();

function pageKey() {
  const path = decodeURIComponent(location.pathname)
    .replace(/\/index\.html$|\.html$/, '')
    .replace(/^\/+|\/+$/g, '');
  return path || 'index';
}

export function initCommentRail({ blocks }) {
  const content = document.querySelector('.sl-markdown-content');
  const host = content?.parentElement;
  if (!content || !host || !blocks.length) return;
  host.classList.add('has-comment-rail');
  const rail = document.createElement('div');
  rail.className = 'comment-rail no-annotate';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', 'Comments');
  host.append(rail);
  const items = [];
  const byTarget = new Map();
  for (const block of blocks) {
    const target = block.matches('td, th') ? block.closest('tr') : block;
    if (!target || byTarget.has(target)) continue;
    const firstLine = target.matches('tr') ? target.querySelector('td, th') : target;
    const under = target.matches('tr') ? target.lastElementChild : target;
    const text = tidy(target.textContent);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'comment-hint no-annotate';
    button.innerHTML = `${ICON}<span class="comment-count" hidden></span>`;
    const item = { target, firstLine, under, text, key: squash(text), button, count: 0 };
    target.classList.add('comment-block');
    label(item);
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => compose(item));
    const mark = (on) => target.classList.toggle('comment-target', on);
    button.addEventListener('pointerenter', () => mark(true));
    button.addEventListener('pointerleave', () => mark(false));
    button.addEventListener('focus', () => mark(true));
    button.addEventListener('blur', () => mark(false));
    items.push(item);
    byTarget.set(target, item);
  }
  function label(item) {
    const notes = item.count ? `, ${item.count} open note${item.count === 1 ? '' : 's'}` : '';
    item.button.setAttribute('aria-label', `Comment on: ${item.text.slice(0, 60)}${notes}`);
    item.button.title = item.count ? `${item.count} open note${item.count === 1 ? '' : 's'}. Add a comment` : 'Comment';
  }
  function compose(item) {
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(item.target);
    if (item.target.contains(item.button)) range.setEndBefore(item.button);
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    setTimeout(() => {
      const annotate = document.querySelector('.annot-select-button');
      if (annotate && !annotate.hidden) annotate.click();
    }, 30);
  }
  let hot = null;
  content.addEventListener('pointerover', (event) => {
    let el = event.target;
    while (el && el !== content && !byTarget.has(el)) el = el.parentElement;
    const item = el && el !== content ? byTarget.get(el) : null;
    if (item === hot) return;
    hot?.button.classList.remove('is-hot');
    hot = item;
    hot?.button.classList.add('is-hot');
  });
  host.addEventListener('pointerleave', () => { hot?.button.classList.remove('is-hot'); hot = null; });

  const observer = new MutationObserver(schedule);
  const watch = () => observer.observe(content, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['class', 'hidden', 'open', 'aria-hidden', 'aria-selected', 'aria-expanded'],
  });
  function visible(item) {
    if (!item.target.getClientRects().length) return false;
    return item.target.checkVisibility ? item.target.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : true;
  }
  function layout() {
    observer.disconnect();
    for (const item of items) {
      const parent = item.target.parentElement;
      const style = getComputedStyle(parent);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      // Grid items already reserve four rem for their rail. Recover the full
      // track before choosing a mode so the threshold cannot oscillate.
      const available = style.display.includes('grid') || style.display.includes('flex')
        ? item.target.getBoundingClientRect().width + (item.target.classList.contains('comment-block-under') ? 0 : 4 * rem)
        : parent.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const below = item.target.matches('tr') || available < 32 * rem;
      item.target.classList.toggle('comment-block-under', below);
      item.button.classList.toggle('is-under', below);
      if (below) {
        if (item.button.parentElement !== item.under) item.under.append(item.button);
        item.button.style.top = item.button.style.left = '';
      } else if (item.button.parentElement !== rail) rail.append(item.button);
      item.below = below;
      item.button.hidden = !visible(item);
    }
    const hostBox = host.getBoundingClientRect();
    for (const item of items) {
      if (item.below || item.button.hidden) continue;
      const style = getComputedStyle(item.firstLine);
      const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.6;
      const box = item.firstLine.getBoundingClientRect();
      const top = box.top - hostBox.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth) + line / 2 - item.button.offsetHeight / 2;
      item.button.style.top = `${Math.round(top)}px`;
      item.button.style.left = `${Math.round(box.right - hostBox.left + 12)}px`;
    }
    observer.takeRecords();
    watch();
  }
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; layout(); });
  }
  const resize = new ResizeObserver(schedule);
  resize.observe(content);
  items.forEach((item) => resize.observe(item.target));
  new Set(items.map((item) => item.target.parentElement)).forEach((parent) => resize.observe(parent));
  addEventListener('resize', schedule);
  addEventListener('spec-layout-change', schedule);
  document.addEventListener('transitionend', schedule);
  document.addEventListener('animationend', schedule);
  document.addEventListener('toggle', schedule, true);
  document.fonts?.ready.then(schedule);
  layout();

  // Keep the existing quote matching, open-note count and annotation API contract.
  function locate(target) {
    const quote = target.selector || target;
    const exact = squash(quote.exact);
    if (!exact) return null;
    const near = squash((quote.prefix || '').slice(-24)) + exact;
    return items.find((item) => item.key.includes(near)) ||
      items.find((item) => item.key.includes(exact)) ||
      items.find((item) => item.key.includes(exact.slice(0, 40))) ||
      items.find((item) => item.key.length > 12 && exact.includes(item.key.slice(0, 30))) || null;
  }
  const read = window.fetch.bind(window);
  async function refresh() {
    try {
      const response = await read(`/_annotations/api?page=${encodeURIComponent(pageKey())}`, { credentials: 'same-origin' });
      if (!response.ok) return;
      const { annotations = [] } = await response.json();
      const counts = new Map();
      for (const note of annotations) {
        if (note.replyTo || note.resolved || !note.target) continue;
        const item = locate(note.target);
        if (item) counts.set(item, (counts.get(item) || 0) + 1);
      }
      for (const item of items) {
        item.count = counts.get(item) || 0;
        const badge = item.button.querySelector('.comment-count');
        badge.textContent = item.count ? String(item.count) : '';
        badge.hidden = !item.count;
        item.button.classList.toggle('has-notes', item.count > 0);
        label(item);
      }
      schedule();
    } catch { /* An unavailable API must not block reading or composing. */ }
  }
  window.fetch = async (input, init) => {
    const response = await read(input, init);
    const url = typeof input === 'string' ? input : input?.url || '';
    if ((init?.method || 'GET').toUpperCase() === 'POST' && url.includes('/_annotations/api')) setTimeout(refresh, 60);
    return response;
  };
  addEventListener('focus', refresh);
  refresh();
}
