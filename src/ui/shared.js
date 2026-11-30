import { icon } from './icons.js';
import '../preferences.js';

export function header(description, actions, { settings = false } = {}) {
  return `
    <header class="header">
      <div class="brand">
        <span class="brand-icon">${icon('cube')}</span>
        <div><strong>BLOX</strong><span>${description}</span></div>
      </div>
      <nav class="header-actions" aria-label="Game navigation">
        ${actions}
        <a class="button settings-link" href="/settings/"${settings ? ' aria-current="page"' : ''}>Settings</a>
      </nav>
    </header>
  `;
}
