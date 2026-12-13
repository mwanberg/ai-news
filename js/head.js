// The two jobs that have to happen before the page first paints. A classic
// script loaded in the head for that reason; it cannot import, so what it
// shares with the page's modules is written in both places, as noted below.

// The reader's chosen theme, so a page set to dark never flashes light. The
// footer's theme switch (themeSwitch in components.js) does the choosing and
// saving; the storage key 'theme' and its values 'light' and 'dark' are
// written here and there both.
try {
  const theme = localStorage.getItem('theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  /* Storage is blocked here: the page follows the device. */
}

// An address that names an edition (?edition=2026-12-08, as in the feed's
// links) starts that edition loading now, alongside the page's code, rather
// than after the code has run and read the edition list. The path follows the
// layout tools/build_site.py writes, digests/<year>/<id>.json; an id with no
// edition behind it costs one failed request, and the page then shows the
// latest edition as usual.
const edition = new URLSearchParams(window.location.search).get('edition');
if (/^\d{4}-\d{2}-\d{2}$/.test(edition || '')) {
  const hint = document.createElement('link');
  hint.rel = 'preload';
  hint.as = 'fetch';
  hint.crossOrigin = 'anonymous';
  hint.href = `digests/${edition.slice(0, 4)}/${edition}.json`;
  document.head.append(hint);
}
