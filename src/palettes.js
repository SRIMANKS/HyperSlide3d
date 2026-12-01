import { TARGET_ID } from './puzzle/rules.js';

function palette(name, description, blocks, variants) {
  const pieces = Object.fromEntries(
    ['red', 'blue', 'sky', 'lavender', 'iris', 'ink'].map((color, index) => [color, blocks[index]]),
  );
  return { name, description, pieces, variants };
}

export const palettes = {
  violet: palette('Violet & Coral', 'Ultramarine, lilac, hot coral',
    ['#ff486b', '#4d68ff', '#91b6ff', '#b983ff', '#7550ee', '#4939bd'],
    ['#66e6ed', '#c6ddff', '#6554a6', '#ddaaff', '#4380cb', '#a097ff',
      '#ac66dc', '#3253a7', '#8dd0f7', '#7976b5', '#5fa2ef', '#766ae8']),
  citrus: palette('Citrus & Pine', 'Pine, sea glass, ivory, citrus orange',
    ['#ff6801', '#0c5446', '#fcfaee', '#34c9a4', '#dbd0be', '#168d83'],
    ['#91e4c4', '#518e5c', '#f0e9c4', '#1f6776', '#a8c591', '#687f6f',
      '#46b1ae', '#c1dacf', '#28725a', '#79b77b', '#529494', '#919e77']),
  coast: palette('Prussian Ink', 'Indigo, Prussian blue, cyan, vermilion',
    ['#ff5740', '#176ad7', '#b0ddf4', '#35bddb', '#347fbd', '#294cb4'],
    ['#53e3cf', '#6097ff', '#8b96ef', '#566ab4', '#7dc9fc', '#1b7b83',
      '#0e9a9f', '#c5d7f3', '#566fa0', '#94ced0', '#6bb5ce', '#00a4c4']),
  blueprint: palette('Blueprint', 'Slate blue, sea green, lilac, orange',
    ['#ed7042', '#396fa8', '#a7c1c5', '#58a6ad', '#7665a9', '#246e68'],
    ['#4c9a76', '#9483b7', '#335578', '#77b9ba', '#6e8ea5', '#46558c',
      '#81ac9f', '#a3a3cb', '#527890', '#446c59', '#6d9dc4', '#beb6d2']),
  terracotta: palette('Ochre & Olive', 'Honey yellow, leaf green, brick red',
    ['#f74038', '#789e37', '#ffe27b', '#b5da58', '#d99629', '#58783b'],
    ['#e3eaac', '#407f5c', '#f5be4a', '#8cb481', '#77683d', '#bfa967',
      '#869b56', '#d8cd75', '#acca8b', '#9a792d', '#60ae66', '#f3eda5']),
  fern: palette('Celadon & Iron', 'Jade, seafoam, iron red',
    ['#e55843', '#14b884', '#a8ead0', '#58d6ad', '#3faebe', '#137b63'],
    ['#80b7dd', '#c7eddc', '#499e73', '#4b849a', '#80e2e2', '#318593',
      '#78be9b', '#17634f', '#91d6b9', '#56c8cd', '#a3cbad', '#58ada4']),
  orchid: palette('Cut Paper', 'Cobalt, verdigris, plum, magenta',
    ['#f33a92', '#365ffc', '#f6d97c', '#28b875', '#9570f1', '#5c3cbd'],
    ['#48d9ef', '#bdde89', '#a8c3ff', '#3b9176', '#f4b247', '#386ab2',
      '#b4a0e9', '#f6efad', '#64baa3', '#286957', '#8a93e8', '#e1d1f0']),
};

export const defaultPalette = 'coast';

function rgb(color) {
  return [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
}

function oklab(color) {
  const [r, g, b] = rgb(color).map(byte => {
    const channel = byte / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.6300 * b);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.9780 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
}

function shade(color, amount) {
  const end = amount > 0 ? 255 : 0;
  const channels = rgb(color).map(byte => Math.round(byte + (end - byte) * Math.abs(amount))
    .toString(16).padStart(2, '0'));
  return `#${channels.join('')}`;
}

export function assignPieceColors(pieces, palette) {
  const colors = new Map([[TARGET_ID, palette.pieces.red]]);
  const used = new Set(colors.values());
  const repeated = [];
  // Keep the familiar colors on their first blocks, and resolve repeats by piece ID.
  for (const piece of pieces) {
    if (piece.id === TARGET_ID) continue;
    const color = palette.pieces[piece.color];
    if (!color || used.has(color)) {
      repeated.push(piece.id);
    } else {
      colors.set(piece.id, color);
      used.add(color);
    }
  }

  if (!repeated.length) return colors;
  const candidates = new Set([...Object.values(palette.pieces), ...palette.variants]);
  if (candidates.size - used.size < repeated.length) {
    const blockers = [...candidates].filter(color => color !== palette.pieces.red);
    for (const amount of [0.18, -0.14, 0.34, -0.25]) {
      for (const color of blockers) candidates.add(shade(color, amount));
    }
  }
  const chosen = [...used].map(oklab);
  const available = [...candidates].filter(color => !used.has(color)).map(color => ({ color, lab: oklab(color) }));
  for (const id of repeated) {
    let bestIndex = 0;
    let bestDistance = -1;
    for (const [index, { lab }] of available.entries()) {
      const distance = Math.min(...chosen.map(other =>
        (lab[0] - other[0]) ** 2 + (lab[1] - other[1]) ** 2 + (lab[2] - other[2]) ** 2));
      if (distance > bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    const [{ color, lab }] = available.splice(bestIndex, 1);
    colors.set(id, color);
    chosen.push(lab);
  }
  return colors;
}
