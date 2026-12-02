import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './home.css';
import { normalizeRoomCode } from './battle/room-code.js';
import { loadBattleSession } from './battle/session.js';
import { depthLabel, DIFFICULTIES, preferredDifficulty, rememberDifficulty } from './puzzle/difficulty.js';
import { pickQuickPuzzle } from './puzzle/pick-quick.js';
import { writeSpec } from './puzzle/spec.js';
import { icon } from './ui/icons.js';
import { header, loadingMark } from './ui/shared.js';

const params = new URLSearchParams(location.search);
const initialTier = preferredDifficulty(params.get('difficulty'));
const tierChoices = Object.entries(DIFFICULTIES).map(([id, { label, depth }]) => `
  <label class="home-tier" data-difficulty="${id}">
    <input type="radio" name="difficulty" value="${id}" ${id === initialTier ? 'checked' : ''}>
    <span><strong>${label}</strong><small>${depthLabel(depth)}</small></span>
  </label>`).join('');

document.querySelector('#app').innerHTML = `
  ${header('game')}
  <main class="home-page" data-difficulty="${initialTier}">
    <section class="home-hero" aria-labelledby="home-title">
      <div class="home-solo">
        <h1 id="home-title">Escape the cube.</h1>
        <p>Slide the blocks. Make room for the red cube.</p>
        <form id="solo-play">
          <fieldset class="home-tiers" id="home-tiers">
            <legend>Difficulty</legend>
            <div>${tierChoices}</div>
          </fieldset>
          <div class="home-play-actions">
            <button class="button primary home-play" id="solo-start" type="submit">${icon('play')} Quick Play</button>
            <button class="button" id="solo-cancel" type="button" hidden>Cancel</button>
          </div>
          <div class="home-generation">${loadingMark('solo-loader')}<p id="solo-status" role="status"></p></div>
        </form>
      </div>
      <div class="home-art board-surface" id="home-demo">
        <div class="home-preview-canvas" id="home-demo-canvas" aria-hidden="true"></div>
        <div class="home-preview-loading" id="home-demo-loading" aria-hidden="true">${loadingMark()}</div>
        <button class="button square home-preview-toggle" id="home-demo-toggle" type="button" hidden>
          ${icon('pause')}${icon('play')}
        </button>
      </div>
    </section>
    <section class="home-battle" aria-labelledby="home-battle-title">
      <div class="home-mode-intro">
        ${icon('battle')}
        <div><h2 id="home-battle-title">Battle</h2><p>Race through four puzzles with friends or a rival.</p></div>
      </div>
      <div class="home-battle-actions">
        <a id="home-resume" class="button primary" href="/battle/" hidden>${icon('play')} Resume Battle</a>
        <a id="home-quick" class="button" href="/battle/?action=quick">${icon('bolt')} Quick Match</a>
        <a id="home-create" class="button" href="/battle/?action=create">${icon('room')} Create room</a>
      </div>
      <form id="home-join" class="home-join">
        <label for="home-code">Room code or invite link</label>
        <div class="seed-row">
          <input id="home-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
          <button class="button" type="submit">${icon('enter')} Join room</button>
        </div>
      </form>
    </section>
    <a class="home-levels" href="/levels/">
      <div class="home-mode-intro">
        ${icon('levels')}
        <div><h2>Levels</h2><p>Browse saved puzzles with verified solutions.</p></div>
      </div>
      <span class="home-levels-link">Browse Levels ${icon('arrow')}</span>
    </a>
  </main>
`;

const byId = id => document.getElementById(id);
const page = document.querySelector('.home-page');
const tiers = byId('home-tiers');
const start = byId('solo-start');
const cancel = byId('solo-cancel');
const status = byId('solo-status');
const loader = byId('solo-loader');
const code = byId('home-code');
let search;

function battleLink(action, room) {
  const options = new URLSearchParams({ action, difficulty: page.dataset.difficulty });
  if (room) options.set('room', room);
  return `/battle/?${options}`;
}

function setDifficulty() {
  const tier = tiers.querySelector(':checked').value;
  page.dataset.difficulty = tier;
  byId('home-quick').href = battleLink('quick');
  byId('home-create').href = battleLink('create');
}
setDifficulty();
tiers.addEventListener('change', () => {
  setDifficulty();
  rememberDifficulty(page.dataset.difficulty);
});
byId('home-resume').hidden = !loadBattleSession();

function setGenerating(busy, message) {
  tiers.disabled = busy;
  start.disabled = busy;
  cancel.hidden = !busy;
  loader.hidden = !busy;
  status.textContent = message;
}

byId('solo-play').addEventListener('submit', async event => {
  event.preventDefault();
  if (search) return;
  const pending = new AbortController();
  search = pending;
  const tier = page.dataset.difficulty;
  rememberDifficulty(tier);
  setGenerating(true, `Generating your ${DIFFICULTIES[tier].label.toLowerCase()} puzzle…`);
  cancel.focus();
  const level = await pickQuickPuzzle(tier, { signal: pending.signal });
  if (search !== pending) return;
  search = null;
  if (level) {
    location.assign(`${writeSpec(level)}&quick=${tier}`);
    return;
  }
  setGenerating(false, 'A puzzle wasn’t found. Try Quick Play again.');
  start.focus();
});
cancel.addEventListener('click', () => {
  search?.abort();
  search = null;
  setGenerating(false, '');
  start.focus();
});
window.addEventListener('pageshow', event => {
  if (event.persisted && !search) setGenerating(false, '');
});
code.addEventListener('input', () => code.setCustomValidity(''));
byId('home-join').addEventListener('submit', event => {
  event.preventDefault();
  const room = normalizeRoomCode(code.value);
  if (room) location.assign(battleLink('join', room));
  else {
    code.setCustomValidity('Enter an eight-character room code or a Battle invite link.');
    code.reportValidity();
  }
});

import('./home-demo.js')
  .then(({ mountHomeDemo }) => mountHomeDemo({
    container: byId('home-demo-canvas'),
    loading: byId('home-demo-loading'),
    toggle: byId('home-demo-toggle'),
  }))
  .catch(() => { byId('home-demo').hidden = true; });
