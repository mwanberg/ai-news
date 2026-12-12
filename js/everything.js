// The Everything tab: search, filters, sorting and the list of stories.
//
// Layout rules that keep it calm:
// - Nothing opens in the flow of the page except a story's own details. On
//   wide screens the filters sit in a side column that stays in view while the
//   list scrolls; on smaller screens they open in a sheet.
// - Filter choices are a plain stacked list, so ticking one or a count
//   changing never moves its neighbors.
// - Controls that come and go (the "Clear filters" button) keep their space.

import { SETTINGS, ACTION_ORDER, SORTS, TOPICS, actionLabel, topicLabel } from './config.js';
import { el, icon, uid, debounce, smoothly, plural } from './util.js';
import { filterItems, sortItems } from './data.js';
import { row, choice, sheet } from './components.js';

const SIDE_BY_SIDE = '(min-width: 60rem)'; // matches the breakpoint in site.css

// model: { edition, editions, search, canSearchAll, loadSearch }
//   search is every story in every edition, or null until loadSearch() has run.
// state: the shared page state   ctx: see components.js
// onChange: called after every change, to update the address
export function renderEverything(container, model, state, ctx, onChange) {
  const lifetime = new AbortController();
  const { canSearchAll } = model;
  if (!canSearchAll || (state.scope === 'all' && !model.search)) state.scope = 'edition';

  const isAll = () => state.scope === 'all';
  const items = () => (isAll() ? model.search : model.edition.items);
  const rows = new Map();
  let choices = [];
  let shown = SETTINGS.pageSize;

  const toggleIn = (list, value, on) => (on ? [...new Set([...list, value])] : list.filter((entry) => entry !== value));
  const activeCount = () => state.topics.length + state.actions.length + (state.picks ? 1 : 0) + (state.newOnly ? 1 : 0);
  const resetFilters = () => Object.assign(state, { q: '', topics: [], actions: [], picks: false, newOnly: false });

  // Every search, filter, sort or scope change goes through here: it resets the
  // page size and updates the address. Discrete changes cross-fade; typing does not.
  function changed({ smooth = true } = {}) {
    shown = SETTINGS.pageSize;
    if (smooth) smoothly(update); else update();
    onChange();
  }

  // ---------- Search ----------
  const heading = el('h2', { class: 'visually-hidden' });
  const search = el('input', { class: 'input', type: 'search', autocomplete: 'off', enterkeyhint: 'search' });
  // Typing waits for a pause; a pause that ends after the view is gone does nothing.
  const typed = debounce(() => { if (!lifetime.signal.aborted) changed({ smooth: false }); }, 120);
  search.addEventListener('input', () => { state.q = search.value; typed(); });

  // ---------- Filters ----------
  const group = (label, attrs = {}) => {
    const labelId = uid('label');
    const list = el('div', { class: 'choices' });
    const node = el('div', { class: 'filter-group', role: 'group', 'aria-labelledby': labelId, ...attrs },
      el('span', { class: 'filter-label', id: labelId }, label), list);
    return { node, list };
  };
  const groups = { topic: group('Topic'), action: group('Action'), show: group('Show') };

  // Searching all editions loads their index the first time. While it loads,
  // the list stays on the scope in use; if the load fails, the choice returns
  // there. When it arrives, the reader's latest choice wins, and nothing
  // happens if the view is already gone.
  let wantedScope = state.scope;
  async function setScope(scope) {
    wantedScope = scope;
    if (state.scope === scope) return;
    if (scope === 'all' && !model.search) {
      count.textContent = 'Loading every edition';
      try {
        model.search = await model.loadSearch();
      } catch {
        if (lifetime.signal.aborted) return;
        wantedScope = state.scope;
        count.textContent = 'Every edition could not be loaded. Check your connection and try again.';
        for (const option of scopeOptions) option.input.checked = option.input.value === state.scope;
        return;
      }
      if (lifetime.signal.aborted || wantedScope !== scope) return;
    }
    state.scope = scope;
    buildChoices();
    changed();
  }

  let scopeGroup = null;
  let scopeOptions = [];
  if (canSearchAll) {
    const name = uid('scope');
    // A group of native radio buttons, named by its label; the radios already
    // behave as a set, so the group needs no radiogroup role of its own.
    scopeGroup = group('Look in');
    scopeOptions = [
      choice('This edition', { type: 'radio', name, value: 'edition', count: false }),
      choice(`All ${model.editions.length} editions`, { type: 'radio', name, value: 'all', count: false }),
    ];
    for (const option of scopeOptions) {
      option.input.addEventListener('change', () => { if (option.input.checked) setScope(option.input.value); });
      scopeGroup.list.append(option.node);
    }
  }

  // Topic and action choices depend on which stories are in scope, so they are
  // rebuilt when the scope changes. The form around them stays put.
  function buildChoices() {
    const present = new Set(items().flatMap((item) => item.topics));
    const topics = [...Object.keys(TOPICS).filter((topic) => present.has(topic)),
      ...[...present].filter((topic) => !TOPICS[topic]).sort()];
    // A topic ticked in another scope or edition may not exist here.
    state.topics = state.topics.filter((topic) => present.has(topic));
    const past = !isAll() && ctx.past(model.edition.items[0]);
    // "New" only means something inside one edition that overlaps an earlier one.
    const hasNew = !isAll() && model.edition.newCount !== null;
    if (!hasNew) state.newOnly = false;

    choices = [
      ...topics.map((topic) => ({
        group: 'topic', label: topicLabel(topic),
        isOn: () => state.topics.includes(topic),
        set: (on) => { state.topics = toggleIn(state.topics, topic, on); },
        test: (item) => item.topics.includes(topic),
      })),
      ...ACTION_ORDER.map((action) => ({
        group: 'action', label: actionLabel(action, past),
        isOn: () => state.actions.includes(action),
        set: (on) => { state.actions = toggleIn(state.actions, action, on); },
        test: (item) => item.action === action,
      })),
      {
        group: 'picks', place: 'show', label: 'Top picks only',
        isOn: () => state.picks,
        set: (on) => { state.picks = on; },
        test: (item) => item.pick,
      },
      hasNew && {
        group: 'new', place: 'show', label: 'New in this edition',
        isOn: () => state.newOnly,
        set: (on) => { state.newOnly = on; },
        test: (item) => item.isNew,
      },
    ].filter(Boolean).map((spec) => {
      const control = choice(spec.label, { checked: spec.isOn() });
      control.input.addEventListener('change', () => { spec.set(control.input.checked); changed(); });
      return { ...spec, ...control };
    });
    for (const [name, { list }] of Object.entries(groups)) {
      list.replaceChildren(...choices.filter((entry) => (entry.place || entry.group) === name).map((entry) => entry.node));
    }
  }

  const form = el('form', { class: 'filter-form' },
    scopeGroup && scopeGroup.node, groups.topic.node, groups.action.node, groups.show.node);
  form.addEventListener('submit', (event) => event.preventDefault());

  // Side by side on wide screens; in a sheet behind the Filters button otherwise.
  const side = el('aside', { class: 'filter-side', 'aria-label': 'Filters' });
  const done = el('button', { class: 'button button--primary button--wide', type: 'button' });
  const sheetHost = el('div');
  const filterSheet = sheet('Filters', sheetHost, done);
  done.addEventListener('click', () => filterSheet.close());

  const badge = el('span', { class: 'badge' });
  const badgeNote = el('span', { class: 'visually-hidden' }, ' active');
  const openFilters = el('button', { class: 'button button--quiet filters-open', type: 'button', 'aria-haspopup': 'dialog' },
    icon('filter'), 'Filters', badge, badgeNote);
  openFilters.addEventListener('click', () => filterSheet.showModal());

  const sideBySide = window.matchMedia(SIDE_BY_SIDE);
  const placeForm = () => {
    if (sideBySide.matches) {
      if (filterSheet.open) filterSheet.close();
      side.append(form);
    } else {
      sheetHost.append(form);
    }
  };
  sideBySide.addEventListener('change', placeForm, { signal: lifetime.signal });
  placeForm();

  // ---------- Results header ----------
  const count = el('p', { class: 'result-count', role: 'status' });
  const clear = el('button', { class: 'button button--quiet button--small', type: 'button' }, 'Clear filters');
  // Both "clear" controls hide once used, so focus moves to the search box.
  const clearAll = () => { resetFilters(); changed(); search.focus({ preventScroll: true }); };
  clear.addEventListener('click', clearAll);

  const sort = el('select', null, Object.entries(SORTS).map(([value, label]) => el('option', { value }, label)));
  sort.addEventListener('change', () => { state.sort = sort.value; changed(); });

  const chips = el('ul', { class: 'chips', 'aria-label': 'Active filters' });
  function chip(label, remove) {
    const button = el('button', { class: 'chip', type: 'button', 'aria-label': 'Remove filter: ' + label }, label, icon('close'));
    // The redraw removes this chip, so focus moves to the Filters button.
    button.addEventListener('click', () => { remove(); changed(); openFilters.focus({ preventScroll: true }); });
    return el('li', null, button);
  }

  // ---------- List ----------
  const list = el('ul', { class: 'rows' });
  const more = el('button', { class: 'button button--quiet', type: 'button' });
  const moreWrap = el('p', { class: 'list-more' }, more);
  // After the last page the button hides, so focus moves to the first story it
  // brought in.
  more.addEventListener('click', () => {
    const first = shown;
    shown += SETTINGS.pageSize;
    update();
    if (moreWrap.hidden) list.children[first]?.querySelector('.row-toggle')?.focus();
  });

  const emptyClear = el('button', { class: 'button button--quiet button--small', type: 'button' }, 'Clear search and filters');
  emptyClear.addEventListener('click', clearAll);
  const empty = el('div', { class: 'empty' }, el('p', null, 'No stories match.'), emptyClear);

  // Shown under a single edition's list. Searching every edition changes this
  // list rather than going anywhere, so it is a button; focus then moves to the
  // search box.
  const widen = el('button', { class: 'button button--quiet button--small', type: 'button' }, `Search all ${model.editions.length} editions`);
  widen.addEventListener('click', async () => { await setScope('all'); search.focus({ preventScroll: true }); });
  const hint = el('p', { class: 'list-end list-end--rule list-end--action' },
    el('span', { class: 'list-end-text' }, 'Looking for something older?'), widen);

  // Rows are cached per scope, because a row listed across all editions also
  // names its edition. A cached row keeps its open state while filters change.
  function getRow(item) {
    const key = `${state.scope}|${item.key}`;
    if (!rows.has(key)) rows.set(key, row(item, ctx, { allEditions: isAll() }));
    return rows.get(key);
  }

  const results = () => sortItems(filterItems(items(), state), state.sort);

  function update() {
    const all = isAll();
    const total = items().length;
    const label = all ? 'Search all editions' : 'Search this edition';
    heading.textContent = all ? 'All stories in every edition' : 'All stories in this edition';
    search.placeholder = label;
    search.setAttribute('aria-label', label);
    if (search.value !== state.q) search.value = state.q;
    sort.value = state.sort;
    for (const option of scopeOptions) option.input.checked = option.input.value === state.scope;

    for (const entry of choices) {
      const matches = filterItems(items(), state, entry.group).filter(entry.test).length;
      entry.input.checked = entry.isOn();
      entry.count.textContent = matches;
      entry.node.toggleAttribute('data-empty', matches === 0 && !entry.isOn());
    }

    const active = activeCount();
    badge.textContent = active;
    badge.hidden = badgeNote.hidden = !active;
    clear.toggleAttribute('data-idle', !active && !state.q.trim());

    const found = results();
    const where = all ? ` in ${model.editions.length} editions` : '';
    count.textContent = found.length === total
      ? `${total} ${plural(total, 'story', 'stories')}${where}`
      : `${found.length} of ${total} stories${where}`;
    done.textContent = `Show ${found.length} ${plural(found.length, 'story', 'stories')}`;

    const activeChips = choices.filter((entry) => entry.isOn()).map((entry) => chip(entry.label, () => entry.set(false)));
    if (all) activeChips.unshift(chip(`All ${model.editions.length} editions`, () => { state.scope = 'edition'; buildChoices(); }));
    chips.replaceChildren(...activeChips);
    chips.hidden = !activeChips.length;

    list.replaceChildren(...found.slice(0, shown).map((item) => getRow(item).node));
    list.hidden = !found.length;
    empty.hidden = found.length > 0;

    const left = found.length - shown;
    moreWrap.hidden = left <= 0;
    more.textContent = `Show ${Math.min(left, SETTINGS.pageSize)} more`;
    hint.hidden = all || !canSearchAll;
  }

  // Open one story and bring it into view; used by permanent links.
  // `focus` moves focus to the story too, for a reader who followed a link to
  // it; a page opened at the story's address leaves focus alone.
  function reveal(id, { focus = false } = {}) {
    const target = items().find((item) => item.id === id);
    if (!target) return false;
    if (!results().includes(target)) resetFilters();
    shown = Math.max(shown, results().indexOf(target) + 1);
    update();
    const entry = getRow(target);
    entry.setOpen(true);
    if (focus) entry.node.querySelector('.row-toggle').focus({ preventScroll: true });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    entry.node.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    entry.node.setAttribute('data-flash', '');
    entry.node.addEventListener('animationend', () => entry.node.removeAttribute('data-flash'), { once: true });
    return true;
  }

  buildChoices();
  container.replaceChildren(
    heading,
    el('div', { class: 'everything' },
      side,
      // The list column, beside the filters on wide screens.
      el('div', null,
        el('div', { class: 'search' }, icon('search'), search),
        el('div', { class: 'results-head' },
          openFilters,
          el('label', { class: 'field' }, 'Sort by', el('span', { class: 'select' }, sort)),
          el('div', { class: 'results-status' }, count, clear)),
        chips, list, empty, moreWrap, hint)),
    filterSheet);
  update();

  return { cleanup: () => lifetime.abort(), reveal };
}
