import { axes } from './axes.js';
import { icon } from './icons.js';
import { header } from './shared.js';

export const gameMarkup = `
  ${header('3D sliding puzzle', `
    <a class="button levels-link" href="/levels/">Levels</a>
    <a class="button lab-link" id="lab-link" href="/lab/">${icon('lab')} Generator lab</a>
    <button class="button help-button" id="help-open">${icon('help')} How to play</button>
  `)}
  <main class="workspace">
    <aside class="sidebar" aria-label="Puzzle controls">
      <div class="intro">
        <h1>Escape<br class="desktop-break"> the cube<span>.</span></h1>
        <p>Make room for the target cube.<br class="desktop-break"> Slide it through the marked exit.</p>
      </div>

      <form class="seed-form" id="seed-form">
        <label for="seed">Puzzle seed</label>
        <div class="seed-row">
          <input id="seed" maxlength="40" autocomplete="off" spellcheck="false" aria-label="Puzzle seed">
          <button class="button load-button" type="submit">Load</button>
          <button class="button square shuffle-button" id="shuffle" type="button" title="Generate a new puzzle" aria-label="Generate a new puzzle">${icon('shuffle')}</button>
        </div>
        <p class="seed-note" id="seed-note" hidden></p>
      </form>

      <div class="stats" aria-label="Puzzle stats">
        <div><span class="field-label">Moves</span><strong class="move-count" id="moves">00</strong></div>
        <div><span class="field-label">Par</span><strong class="move-count" id="move-target" aria-live="polite">—</strong></div>
        <div><span class="field-label">Exit face</span><strong class="exit-face"><span class="exit-square"></span><span id="face"></span></strong></div>
      </div>

      <p class="game-record" id="best-score" hidden></p>
      <p class="game-record" id="game-save-status" role="status" hidden></p>

      <div class="actions">
        <button class="button" id="undo">${icon('undo')} Undo</button>
        <button class="button" id="reset">${icon('reset')} Restart</button>
      </div>
      <div class="game-assists">
        <div class="move-timeline" id="timeline" hidden>
          <label for="move-timeline">Move history</label><span id="timeline-count"></span>
          <input id="move-timeline" type="range" min="0" max="0" value="0">
        </div>
        <div class="hint-row">
          <button class="button" id="ask-hint" aria-describedby="hint-status" type="button">Hint</button>
          <p id="hint-status" role="status"></p>
        </div>
      </div>

      <div class="selection">
        <div class="selection-heading"><label for="piece">Selected block</label>
          <button class="text-button" id="locate-red" type="button">Locate target</button></div>
        <div class="piece-select">
          <span id="piece-swatch" class="piece-swatch"></span>
          <select id="piece" aria-label="Selected block"></select>
          ${icon('chevron')}
        </div>
        <div class="axis-controls" id="axis-controls" hidden>
          ${axes.map((axis, index) => `<div class="axis-pair">
            <button type="button" data-axis="${index}" data-direction="-1" aria-label="Slide one cell along negative ${axis}">−${axis}</button>
            <button type="button" data-axis="${index}" data-direction="1" aria-label="Slide one cell along positive ${axis}">+${axis}</button>
          </div>`).join('')}
        </div>
        <p class="move-help" id="move-help" role="status"></p>
      </div>
    </aside>

    <div id="board" class="board-slot"></div>
  </main>

  <dialog id="help">
    <div class="dialog-top">
      <h2>How to play</h2>
      <form method="dialog"><button class="button square" autofocus aria-label="Close help">${icon('close')}</button></form>
    </div>
    <p>Slide the target cube all the way through the marked opening. Every other block stays inside the board.</p>
    <ul>
      <li><strong>Slide.</strong> Drag a block along a grid line. It stops at the cage or another block and snaps into place when you release it.</li>
      <li><strong>Orbit.</strong> Hold <kbd>Ctrl</kbd> and drag, toggle <strong>Orbit</strong>, or use <kbd>Q</kbd> and <kbd>E</kbd> to cycle views. Use <strong>X-ray</strong> to see past blockers.</li>
      <li><strong>Pick a plane.</strong> Auto follows the direction of your drag. XY, XZ, and YZ limit dragging to the two axes shown.</li>
      <li><strong>Use the controls.</strong> Select any block from the list, then use the axis buttons to move it one cell at a time.</li>
      <li><strong>Undo.</strong> Press <kbd>Z</kbd> or use the move history to revisit an earlier board.</li>
      <li><strong>Par.</strong> Match the shortest solution to earn a crown and 100 points.</li>
    </ul>
  </dialog>
`;

export const winMarkup = `
  <section class="win-card" id="win-overlay" aria-label="Puzzle result" hidden>
    <span class="win-icon" id="win-icon">${icon('check')}</span>
    <div class="win-result" role="status">
      <h2 id="win-title">Puzzle cleared</h2>
      <p id="win-message"></p>
    </div>
    <div class="win-score" id="win-score" aria-label="Score" hidden><strong id="win-score-value"></strong><small> / 100</small></div>
    <div class="win-actions">
      <button class="button" id="win-replay" title="Replay (R)">Replay</button>
      <button class="button primary" id="win-next" title="Next puzzle (Enter)">Next</button>
    </div>
  </section>
`;
