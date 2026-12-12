// Applies the reader's chosen theme before the page first paints, so a page
// set to dark never flashes light. A classic script loaded in the head for
// that reason; the footer's theme switch (themeSwitch in components.js) does
// the choosing and saving. A classic script cannot import, so the storage key
// 'theme' and its values 'light' and 'dark' are written here and there both.
try {
  const theme = localStorage.getItem('theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  /* Storage is blocked here: the page follows the device. */
}
