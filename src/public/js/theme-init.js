// Runs before first paint: apply the saved theme, or follow the system setting
(function () {
  var saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) {}
  var light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  document.documentElement.setAttribute('data-theme', saved || (light ? 'light' : 'dark'));
})();
