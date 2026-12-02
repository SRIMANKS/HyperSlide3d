const icons = {
  crown: '<path d="m3 7 4.5 3.5L12 5l4.5 5.5L21 7l-2 11H5L3 7Zm3 14h12"/>',
  camera: '<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3"/><path d="M8 6l1.5-2h5L16 6"/>',
  cube: '<path d="m12 2.8 8 4.6v9.2l-8 4.6-8-4.6V7.4L12 2.8Z"/><path d="m4 7.4 8 4.6 8-4.6M12 12v9.2M8 5.1l8 4.6v4.5"/>',
  lab: '<path d="M9 3h6m-5 0v6l-5 8a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8V3M8 13h8m-4 3h.01m-3 1h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 1.9-2.9 2.1-2.9 4m0 3h.01"/>',
  shuffle: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01m7 0h.01m-3.5 3.5h.01m-3.5 3.5h.01m7 0h.01" stroke-width="2.9"/>',
  undo: '<path d="M9 5 4 10l5 5m-5-5h11a4 4 0 1 1 0 8h-3"/>',
  reset: '<path d="M4.5 10a8 8 0 1 1 1.6 7.8M4.5 5v5h5"/>',
  orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-35 12 12)"/>',
  center: '<path d="M9 4H5a1 1 0 0 0-1 1v4m11-5h4a1 1 0 0 1 1 1v4m0 6v4a1 1 0 0 1-1 1h-4m-6 0H5a1 1 0 0 1-1-1v-4"/><circle cx="12" cy="12" r="2.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};

export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

