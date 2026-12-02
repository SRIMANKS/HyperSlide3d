import { icon } from './icons.js';
import '../preferences.js';

const navigation = [
  ['game', '/', 'Play', 'play'],
  ['battle', '/battle/', 'Battle', 'battle'],
  ['levels', '/levels/', 'Levels', 'levels'],
  ['settings', '/settings/', 'Settings', 'sliders'],
];

export function header(current, actions = '') {
  const links = navigation.map(([page, href, label, symbol]) => {
    return `<a href="${href}"${page === current ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span></a>`;
  }).join('');
  return `
    <header class="header">
      <a class="brand" href="/" aria-label="Hyperslide3D home"><img src="/hyperslide.svg" alt="" width="30" height="30"><strong>Hyperslide3D</strong></a>
      <button class="header-menu" id="header-menu" type="button" aria-expanded="false" aria-controls="header-links">
        ${icon('menu')}${icon('close')}<span>Menu</span>
      </button>
      <div class="header-actions" id="header-links">
        <nav class="header-nav" aria-label="Game navigation">${links}</nav>
        ${actions}
      </div>
    </header>
  `;
}

export function loadingMark(id = '') {
  return `<span class="h-loader"${id ? ` id="${id}" hidden` : ''} aria-hidden="true">
    <i></i><i></i><i></i><i></i><i></i><i></i><i></i>
  </span>`;
}

document.addEventListener('click', event => {
  const menu = document.getElementById('header-menu');
  if (!menu) return;
  const expanded = menu.getAttribute('aria-expanded') === 'true';
  if (menu.contains(event.target)) {
    menu.setAttribute('aria-expanded', String(!expanded));
  } else if (expanded) {
    const links = document.getElementById('header-links');
    const action = event.target.closest('button');
    if (links.contains(action)) menu.focus();
    if (action || !links.contains(event.target)) menu.setAttribute('aria-expanded', 'false');
  }
}, { capture: true });

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const menu = document.getElementById('header-menu');
  if (menu?.getAttribute('aria-expanded') !== 'true' || !menu.getClientRects().length) return;
  event.preventDefault();
  menu.setAttribute('aria-expanded', 'false');
  menu.focus();
});

matchMedia('(max-width: 740px)').addEventListener('change', () => {
  document.getElementById('header-menu')?.setAttribute('aria-expanded', 'false');
});
