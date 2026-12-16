/* Apply stored theme before first paint to prevent flash of wrong theme. */
(function () {
  var theme = 'dark';
  try {
    var stored = localStorage.getItem('theme');
    if (stored === 'light' || stored === 'dark') {
      theme = stored;
    }
  } catch (e) {
    /* Storage unavailable (e.g., strict privacy mode); fall back to dark. */
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
