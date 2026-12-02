import { axes } from './axes.js';
import { icon } from './icons.js';
import { header, loadingMark } from './shared.js';

export const gameMarkup = `
  ${header('game', '<button class="help-button" id="help-open" aria-label="How to play">Help</button>')}
  <main class="workspace">
    <aside class="sidebar" aria-label="Puzzle controls">
      <div class="intro">
        <div class="game-title">
          <h1>Escape the cube</h1><span class="difficulty-text" id="game-difficulty" hidden></span>
        </div>
        <p>Slide the target cube through the marked exit.</p>
      </div>

      <div class="stats" aria-label="Puzzle stats">
        <div><span class="field-label">Moves</span><strong class="move-count" id="moves">00</strong></div>
        <div><span class="field-label">Par</span><strong class="move-count move-target" id="move-target" aria-live="polite">
          ${loadingMark('par-loader')}<span id="move-target-value">—</span><span class="sr-only" id="par-status" hidden>Checking par</span>
        </strong></div>
      </div>

      <p class="game-record" id="best-score" hidden></p>
      <p class="game-record" id="game-save-status" role="status" hidden></p>

      <div class="actions">
        <button class="button" id="undo">${icon('undo')} Undo</button>
        <button class="button" id="reset">${icon('reset')} Restart</button>
        <button class="button" id="shuffle" type="button">New puzzle</button>
      </div>
      <p class="seed-note" id="seed-note" role="status" hidden></p>
      <div class="game-assists">
        <div class="move-timeline" id="timeline" hidden>
          <label for="move-timeline">Move history</label><span id="timeline-count"></span>
          <input id="move-timeline" type="range" min="0" max="0" value="0">
        </div>
        <div class="assist-row">
          <button class="button" id="locate-red" type="button">Locate target</button>
        </div>
      </div>

      <details class="selection">
        <summary>Keyboard controls</summary>
        <label for="piece">Block</label>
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
      </details>
    </aside>

    <div id="board" class="board-slot board-slot--play"></div>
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
  <div class="game-generating" id="game-generating" hidden>
    ${loadingMark()}
    <p role="status">Generating a puzzle…</p>
    <button class="button" id="game-cancel-search" type="button">Cancel</button>
  </div>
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
