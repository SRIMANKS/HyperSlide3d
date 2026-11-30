import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './settings.css';
import { palettes } from './palettes.js';
import { defaultPreferences, savePreferences, subscribePreferences, themes } from './preferences.js';
import { planes } from './ui/axes.js';
import { header } from './ui/shared.js';

const labelOf = value => value[0].toUpperCase() + value.slice(1);
const themeChoices = themes.map(theme => `
  <label class="theme-choice">
    <input type="radio" name="theme" value="${theme}">
    <span class="theme-card">
      <span class="theme-sample theme-sample-${theme}" aria-hidden="true"><span></span><span></span></span>
      <span class="theme-label">${labelOf(theme)}</span>
    </span>
  </label>
`).join('');
const paletteChoices = Object.entries(palettes).map(([id, { name, swatches }]) => `
  <label class="theme-choice">
    <input type="radio" name="palette" value="${id}">
    <span class="theme-card">
      <span class="palette-swatches" aria-hidden="true">
        ${swatches.map(color => `<span style="background:${color}"></span>`).join('')}
      </span>
      <span class="theme-label">${name}</span>
    </span>
  </label>
`).join('');

document.querySelector('#app').innerHTML = `
  ${header('3D sliding puzzle', '<a class="button" href="/">Game</a><a class="button" href="/levels/">Levels</a><a class="button" href="/lab/">Generator lab</a>', { settings: true })}
  <main class="settings-page">
    <div class="intro settings-intro"><h1>Settings<span>.</span></h1></div>
    <form id="preferences" class="settings-form">
      <section class="settings-section" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">Appearance</h2>
        <fieldset class="theme-field">
          <legend>Light or dark</legend>
          <div class="theme-choices">${themeChoices}</div>
        </fieldset>
        <fieldset class="theme-field palette-field">
          <legend>Color palette</legend>
          <div class="theme-choices">${paletteChoices}</div>
        </fieldset>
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

subscribePreferences(preferences => {
  for (const [name, value] of Object.entries(preferences)) {
    const field = form.elements.namedItem(name);
    if (typeof value === 'boolean') field.checked = value;
    else field.value = value;
  }
});

form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('change', ({ target: field }) => {
  const value = field.type === 'checkbox' ? field.checked : field.value;
  const saved = savePreferences({ [field.name]: value });
  status.textContent = saved ? 'Settings saved.' : 'Settings applied for this page.';
});
document.getElementById('restore-preferences').addEventListener('click', () => {
  const saved = savePreferences(defaultPreferences);
  status.textContent = saved ? 'Defaults restored.' : 'Defaults applied for this page.';
});
