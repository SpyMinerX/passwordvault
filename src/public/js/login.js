'use strict';

// Keep an #item/... deep link across the sign-in (the browser never sends the
// fragment to the server, so the form carries it)
(function () {
  var hash = location.hash;
  if (/^#item\/[0-9a-f-]{36}$/i.test(hash)) document.getElementById('returnHash').value = hash;
})();

document.getElementById('pwToggle').addEventListener('click', function () {
  var input = document.getElementById('password');
  var show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  this.textContent = show ? 'Verbergen' : 'Anzeigen';
  this.setAttribute('aria-pressed', String(show));
  this.setAttribute('aria-label', show ? 'Passwort verbergen' : 'Passwort anzeigen');
});

var SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
var MOON = '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

function updateThemeIcon() {
  var dark = document.documentElement.getAttribute('data-theme') === 'dark';
  var btn = document.getElementById('theme-btn');
  btn.innerHTML = dark ? SUN : MOON;
  btn.title = dark ? 'Helles Design' : 'Dunkles Design';
}

document.getElementById('theme-btn').addEventListener('click', function () {
  var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('theme', next); } catch (e) {}
  updateThemeIcon();
});

updateThemeIcon();
