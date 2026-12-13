// Runs in the head, before the page first paints: applies the saved theme, and
// starts loading the edition the page will show. The build puts it into each
// page inline, so it runs without waiting for a request. A classic script, so
// it cannot import; what it shares with the rest of the site is written in
// both places, as noted below.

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

// The edition starts loading now, alongside the page's code, rather than after
// the code has run and read the edition list. An address that names an
// edition (?edition=2026-12-08, the form app.js reads and the feed's links
// use) loads that one; otherwise the latest, whose file the build writes on
// this script's tag as data-latest (the style guide's tag has none, and loads
// nothing). The path repeats the layout tools/build_site.py writes,
// digests/<year>/<id>.json. An id with no edition behind it costs one failed
// request; the page then shows the latest edition with a not-found notice.
// The braces keep these names out of the global scope classic scripts share.
{
  const named = new URLSearchParams(window.location.search).get('edition');
  const file = /^\d{4}-\d{2}-\d{2}$/.test(named || '')
    ? `digests/${named.slice(0, 4)}/${named}.json`
    : document.currentScript?.dataset.latest;
  if (file) {
    const hint = document.createElement('link');
    hint.rel = 'preload';
    hint.as = 'fetch';
    hint.crossOrigin = 'anonymous';
    hint.href = file;
    document.head.append(hint);
  }
}
