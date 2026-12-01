import { icon } from './icons.js';
import '../preferences.js';

const navigation = [
  ['game', '/', 'Play'],
  ['battle', '/battle/', 'Battle'],
  ['levels', '/levels/', 'Levels'],
  ['lab', '/lab/', 'Lab'],
  ['settings', '/settings/', 'Settings'],
];

export function header(current, actions = '') {
  const links = navigation.map(([page, href, label]) => {
    const id = current === 'game' && page === 'lab' ? 'lab-link'
      : current === 'lab' && page === 'levels' ? 'lab-levels-link' : '';
    return `<a href="${href}"${id ? ` id="${id}"` : ''}${page === current ? ' aria-current="page"' : ''}>${label}</a>`;
  }).join('');
  return `
    <header class="header">
      <a class="brand" href="/" aria-label="Hyperslide3D home">${icon('cube')} <strong>Hyperslide3D</strong></a>
      <div class="header-actions">
        <nav class="header-nav" aria-label="Game navigation">${links}</nav>
        ${actions}
      </div>
    </header>
  `;
}
