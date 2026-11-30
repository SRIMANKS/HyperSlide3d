function palette(name, swatches, light, dark, blocks, exit, grid) {
  const roles = ['page', 'surface', 'ink', 'muted', 'accent-strong', 'accent-bright'];
  const ui = colors => Object.fromEntries(roles.map((role, index) => [role, colors[index]]));
  const pieces = Object.fromEntries(
    ['red', 'blue', 'sky', 'lavender', 'iris', 'ink'].map((color, index) => [color, blocks[index]]),
  );
  return { name, swatches, light: ui(light), dark: ui(dark), pieces, exit, grid };
}

export const palettes = {
  violet: palette('Original Violet',
    ['#f8f8fc', '#5849cb', '#b29df6', '#f84861'],
    ['#f8f8fc', '#ffffff', '#22213e', '#5f5d78', '#5849cb', '#c8bdff'],
    ['#151522', '#201f30', '#f0eef9', '#bcb8d0', '#5849cb', '#c8bdff'],
    ['#f84861', '#6978ea', '#9eaeff', '#b29df6', '#8e80df', '#515cc4'],
    ['#128a73', '#6af4cd'], '#8984cc'),
  citrus: palette('Citrus & Pine',
    ['#fcfaee', '#ff6801', '#dbd0be', '#0c5446'],
    ['#fcfaee', '#fffdf5', '#0c443a', '#52675d', '#0c5446', '#ffc496'],
    ['#13231f', '#1e332d', '#fcfaee', '#dbd0be', '#0c5446', '#ffc496'],
    ['#ff6801', '#0c5446', '#dbd0be', '#8ea89b', '#af8968', '#3c7163'],
    ['#177757', '#93edbd'], '#759b89'),
  coast: palette('Tidal Glass',
    ['#eef8fc', '#215b97', '#75c4db', '#ed6a55'],
    ['#eef8fc', '#f9fdff', '#193449', '#476477', '#215b97', '#97d9ff'],
    ['#111e29', '#1a2e3d', '#e9f6fc', '#b2cbd7', '#215b97', '#97d9ff'],
    ['#ed6a55', '#2c75a0', '#a6e2ed', '#7c9ed7', '#52b4be', '#284d75'],
    ['#178150', '#a5efc1'], '#74abca'),
  terracotta: palette('Clay & Honey',
    ['#fff3e1', '#923f32', '#e3ac58', '#648763'],
    ['#fff3e1', '#fffaf0', '#44291f', '#725549', '#923f32', '#ffb78d'],
    ['#251915', '#382720', '#fff2de', '#dbc1a9', '#923f32', '#ffb78d'],
    ['#e8573d', '#a96643', '#f1d59c', '#d39761', '#a58b75', '#6d5239'],
    ['#567549', '#bbde99'], '#c69b73'),
  fern: palette('Moss & Mint',
    ['#f0f6e8', '#315e48', '#98bf84', '#d4608c'],
    ['#f0f6e8', '#f9fcf2', '#283c2d', '#53674f', '#315e48', '#b0e5b7'],
    ['#17241b', '#24352a', '#ecf7e9', '#b9ccae', '#315e48', '#b0e5b7'],
    ['#d4608c', '#639265', '#b9d491', '#94b88c', '#72998c', '#3c6e58'],
    ['#397979', '#96ede1'], '#83ac90'),
  orchid: palette('Orchid Night',
    ['#fbf0f7', '#713970', '#d594bc', '#f5a94e'],
    ['#fbf0f7', '#fff8fc', '#3e2540', '#705772', '#713970', '#f9aedc'],
    ['#241824', '#352438', '#fff0fa', '#dcbfd5', '#713970', '#f9aedc'],
    ['#f5a94e', '#9369a8', '#e8b5d8', '#bd82b8', '#8179b6', '#644979'],
    ['#317d72', '#9eebcf'], '#b181ad'),
};

export const defaultPalette = 'violet';
