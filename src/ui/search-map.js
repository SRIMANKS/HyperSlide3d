const number = new Intl.NumberFormat();
const sides = { fromStart: 'Board arrangements', fromExit: 'Exit patterns' };

export const searchMapMarkup = `
  <section class="search-map" aria-labelledby="search-map-heading" hidden>
    <div class="search-map-heading">
      <h3 id="search-map-heading">State map</h3>
      <p>Each row shows a move depth. Select a bar for exact counts.</p>
    </div>
    <div class="search-map-labels" aria-hidden="true">
      <span>From start</span><span>Moves</span><span>From exit</span>
    </div>
    <div class="search-map-layers" aria-label="Search by move depth"></div>
    <div class="search-map-legend" aria-hidden="true">
      <span>Solid: expanded</span><span>Faint: found</span><span>Diamond: meeting depth</span>
    </div>
    <p class="search-map-detail" aria-live="polite"></p>
    <p class="search-map-note">An exit pattern can match several board arrangements. Bars are scaled separately for each side.</p>
  </section>
`;

function total(layers, key) {
  return layers.reduce((sum, layer) => sum + layer[key], 0);
}

export function searchTotals(search) {
  return {
    fromStart: total(search.fromStart, 'found'),
    fromExit: total(search.fromExit, 'found'),
  };
}

function bar(layer, side, peak, meeting) {
  if (!layer) return document.createElement('span');
  const button = document.createElement('button');
  const name = sides[side];
  button.type = 'button';
  button.className = 'search-map-bar';
  button.dataset.side = side;
  button.dataset.depth = layer.depth;
  button.toggleAttribute('data-meeting', meeting === layer.depth);
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('aria-label',
    `${name} at depth ${layer.depth}. ${number.format(layer.found)} found, ${number.format(layer.expanded)} expanded.${meeting === layer.depth ? ' Meeting depth.' : ''}`);
  button.style.setProperty('--found', `${100 * layer.found / peak}%`);
  button.style.setProperty('--expanded', `${100 * layer.expanded / peak}%`);
  const label = document.createElement('span');
  label.textContent = number.format(layer.found);
  button.append(label);
  return button;
}

export class SearchMap {
  constructor(root) {
    this.root = root;
    this.layers = root.querySelector('.search-map-layers');
    this.detail = root.querySelector('.search-map-detail');
    this.layers.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (button) this.select(button);
    });
  }

  clear() {
    this.root.hidden = true;
    this.layers.replaceChildren();
    this.detail.textContent = '';
    this.search = null;
    this.selected = null;
  }

  setSearch(search) {
    this.clear();
    const { fromStart, fromExit, meeting } = search;
    const count = Math.max(fromStart.length, fromExit.length);
    if (!count) return;
    this.search = search;
    const peak = layers => layers.reduce((max, layer) => Math.max(max, layer.found), 1);
    const startPeak = peak(fromStart);
    const exitPeak = peak(fromExit);
    for (let depth = 0; depth < count; depth += 1) {
      const row = document.createElement('div');
      row.className = 'search-map-row';
      const label = document.createElement('span');
      label.className = 'search-map-depth';
      label.textContent = depth;
      row.append(bar(fromStart[depth], 'fromStart', startPeak, meeting?.fromStart), label,
        bar(fromExit[depth], 'fromExit', exitPeak, meeting?.fromExit));
      this.layers.append(row);
    }
    this.root.hidden = false;
    const initial = this.layers.querySelector('[data-meeting]') ?? this.layers.querySelector('button');
    if (initial) this.select(initial);
    if (meeting) this.layers.scrollTop = Math.max(0, (Math.min(meeting.fromStart, meeting.fromExit) - 2) * 30);
  }

  select(button) {
    const { side, depth } = button.dataset;
    const { found, expanded, pruned } = this.search[side][depth];
    this.selected?.setAttribute('aria-pressed', 'false');
    this.selected = button;
    button.setAttribute('aria-pressed', 'true');
    const cut = pruned ? ` The solver ruled out ${number.format(pruned)} dead ends without expanding them.` : '';
    const meeting = this.search.meeting;
    const route = meeting ? ` The solution joins ${meeting.fromStart} moves from the start with ${meeting.fromExit} moves to exit.` : '';
    this.detail.textContent = `${sides[side]} at depth ${depth}: ${number.format(found)} found, ${number.format(expanded)} expanded.${cut}${route}`;
  }
}
