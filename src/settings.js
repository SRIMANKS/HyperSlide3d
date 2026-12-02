import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './settings.css';
import { battleAvatars, USERNAME_LENGTH } from './battle/profile.js';
import { assignPieceColors, palettes } from './palettes.js';
import {
  appearancePresets, boardAppearance, boardBackgrounds, boardPatterns, defaultPreferences, exitGlows,
  savePreferences, subscribePreferences,
} from './preferences.js';
import { generateSlicedLayout } from './puzzle/slices/generator.js';
import { PuzzleScene } from './scene.js';
import { planes } from './ui/axes.js';
import { header } from './ui/shared.js';

const previewBoard = generateSlicedLayout('CLEAR-24').board;
const paletteChoices = Object.entries(palettes).map(([id, palette]) => `
  <label class="theme-choice">
    <input type="radio" name="palette" value="${id}">
    <span class="palette-choice">
      <span class="palette-swatches" aria-hidden="true">
        ${[...assignPieceColors(previewBoard.pieces, palette).values()]
          .map(color => `<span style="background:${color}"></span>`).join('')}
      </span>
      <span class="palette-name">${palette.name}</span>
      <span class="palette-description">${palette.description}</span>
    </span>
  </label>
`).join('');

document.querySelector('#app').innerHTML = `
  ${header('settings')}
  <main class="settings-page">
    <div class="intro settings-intro">
      <h1>Settings</h1>
      <figure class="settings-preview">
        <div id="settings-board" class="board-surface"></div>
        <figcaption>Board preview <span>CLEAR-24</span></figcaption>
      </figure>
    </div>
    <form id="preferences" class="settings-form">
      <section class="settings-section" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Battle profile</h2>
        <div class="setting-row">
          <div><label for="battle-username">Username</label><p id="profile-detail">Shown in Quick Match and private rooms.</p></div>
          <input type="text" id="battle-username" name="username" maxlength="${USERNAME_LENGTH}"
            placeholder="Player" autocomplete="nickname" aria-describedby="profile-detail">
        </div>
        <div class="setting-row">
          <label for="battle-avatar">Avatar</label>
          <select id="battle-avatar" name="avatar" aria-describedby="profile-detail">
            ${Object.entries(battleAvatars).map(([id, { icon, label }]) =>
              `<option value="${id}">${icon} ${label}</option>`).join('')}
          </select>
        </div>
      </section>
      <section class="settings-section" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">Appearance</h2>
        <div class="setting-row">
          <div><label for="appearance-preset">Appearance preset</label><p id="preset-detail">Sets the frame, cube colors, and backdrop. Customize each below.</p></div>
          <select id="appearance-preset" name="appearance" aria-describedby="preset-detail">
            ${Object.entries(appearancePresets).map(([id, preset]) => `<option value="${id}">${preset.name}</option>`).join('')}
          </select>
        </div>
        <fieldset class="theme-field palette-field">
          <legend>Cube colors</legend>
          <div class="palette-choices">${paletteChoices}</div>
        </fieldset>
        <div class="setting-row">
          <label for="board-background">Board background</label>
          <select id="board-background" name="boardBackground">
            ${Object.entries(boardBackgrounds).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
          </select>
        </div>
        <div class="setting-row">
          <label for="board-pattern">Backdrop pattern</label>
          <select id="board-pattern" name="boardPattern">
            ${Object.entries(boardPatterns).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
          </select>
        </div>
        <div class="setting-row">
          <label for="exit-glow">Exit glow</label>
          <div class="glow-controls">
            <input id="glow-color" type="color" name="glowColor" aria-label="Custom exit glow color" hidden>
            <select id="exit-glow" name="exitGlow">
              ${Object.entries(exitGlows).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
            </select>
          </div>
        </div>
      </section>
      <section class="settings-section" aria-labelledby="board-heading">
        <h2 id="board-heading">Puzzle board</h2>
        <div class="setting-row">
          <div><label for="move-plane">Default move plane</label><p id="plane-detail">Used when you open the game.</p></div>
          <select id="move-plane" name="movePlane" aria-describedby="plane-detail">
            ${Object.keys(planes).map(plane => `<option>${plane}</option>`).join('')}
          </select>
        </div>
        <div class="setting-row">
          <div><label for="show-grid">Show grid lines</label><p id="grid-detail">Display the guides along the back faces of the cube.</p></div>
          <input class="setting-switch" type="checkbox" role="switch" id="show-grid" name="showGrid" aria-describedby="grid-detail">
        </div>
        <div class="setting-row">
          <div><label for="xray">X-ray and exit guide</label><p id="xray-detail">Fade blocks in front of the selected piece and trace the exit lane.</p></div>
          <input class="setting-switch" type="checkbox" role="switch" id="xray" name="xray" aria-describedby="xray-detail">
        </div>
        <div class="setting-row">
          <div><label for="sound">Slide sounds</label><p id="sound-detail">Play a soft click or thud when blocks move.</p></div>
          <input class="setting-switch" type="checkbox" role="switch" id="sound" name="sound" aria-describedby="sound-detail">
        </div>
        <div class="setting-row">
          <div><label for="reduce-motion">Reduce motion</label><p id="motion-detail">Snap blocks into place and shorten interface transitions.</p></div>
          <input class="setting-switch" type="checkbox" role="switch" id="reduce-motion" name="reduceMotion" aria-describedby="motion-detail">
        </div>
      </section>
      <section class="settings-section" aria-labelledby="levels-heading">
        <h2 id="levels-heading">Levels</h2>
        <div class="setting-row">
          <div><label for="download-rankings">Download completed rankings</label><p id="download-detail">Save a JSON archive after each completed seed search.</p></div>
          <input class="setting-switch" type="checkbox" role="switch" id="download-rankings" name="downloadRankings" aria-describedby="download-detail">
        </div>
      </section>
      <div class="settings-footer">
        <button class="button" type="button" id="restore-preferences">Restore defaults</button>
        <p id="preferences-status" role="status"></p>
      </div>
    </form>
  </main>
`;

const form = document.getElementById('preferences');
const status = document.getElementById('preferences-status');
const colorInput = document.getElementById('glow-color');
const previewRoot = document.getElementById('settings-board');
let preview;
try {
  preview = new PuzzleScene(previewRoot);
  preview.canvas.tabIndex = -1;
  preview.canvas.setAttribute('aria-label', 'Live appearance preview of CLEAR-24');
} catch {
  previewRoot.textContent = 'Board preview requires WebGL 2.';
}

subscribePreferences((preferences, palette) => {
  for (const [name, value] of Object.entries(preferences)) {
    const field = form.elements.namedItem(name);
    if (typeof value === 'boolean') field.checked = value;
    else field.value = value;
  }
  colorInput.hidden = preferences.exitGlow !== 'custom';
  preview?.setDisplay(boardAppearance(preferences, palette));
});
if (preview) preview.setBoard(previewBoard);

form.addEventListener('submit', event => {
  event.preventDefault();
  if (document.activeElement?.name === 'username') document.activeElement.blur();
});
function updateField(field) {
  const value = field.type === 'checkbox' ? field.checked : field.value;
  const patch = field.name === 'appearance'
    ? { ...appearancePresets[value].options, appearance: value }
    : { [field.name]: value };
  const saved = savePreferences(patch);
  status.textContent = saved ? 'Settings saved.' : 'Settings applied for this page.';
}
form.addEventListener('change', ({ target }) => updateField(target));
colorInput.addEventListener('input', () => updateField(colorInput));
document.getElementById('restore-preferences').addEventListener('click', () => {
  const saved = savePreferences(defaultPreferences);
  status.textContent = saved ? 'Defaults restored.' : 'Defaults applied for this page.';
});
