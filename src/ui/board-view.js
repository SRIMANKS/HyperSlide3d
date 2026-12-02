import { boardAppearance, savePreferences, subscribePreferences } from '../preferences.js';
import { TARGET_ID } from '../puzzle/rules.js';
import { PuzzleScene } from '../scene.js';
import { BoardInput } from './board-input.js';
import { drawAxes, planes } from './axes.js';
import { icon } from './icons.js';

function boardMarkup(previewOnly, overlay, assists) {
  return `
    <section class="game" aria-label="${previewOnly ? 'Layout preview' : 'Puzzle board'}">
      <div class="playfield board-surface" data-orbit="${previewOnly}">
        <div class="canvas-area"></div>
        <div class="board-top">
          <div class="board-size">4 × 4 × 4</div>
          <div class="view-tools">
            ${previewOnly ? '<button class="button preview-locate" aria-pressed="false">Locate target</button>' : `<button class="button orbit-button" aria-pressed="false" title="Toggle orbit mode">${icon('orbit')} Orbit</button>`}
            ${assists ? `
              <button class="button xray-button" type="button" aria-pressed="false" title="Show through blocked pieces and trace the exit lane">X-ray</button>
              <button class="button layers-button" type="button" aria-pressed="false" title="Spread pieces by layer">Layers</button>
            ` : ''}
            <button class="button square camera-view" type="button" title="Cycle camera views${assists ? ' (Q / E)' : ''}" aria-label="Cycle camera views">${icon('camera')}</button>
            <button class="button square center-view" title="Center the view" aria-label="Center the view">${icon('center')}</button>
          </div>
        </div>
        <div class="board-bottom">
          <canvas class="axis-gizmo" width="144" height="144" aria-hidden="true"></canvas>
          ${previewOnly ? '<span class="preview-hint">Drag to rotate</span>' : `
            <div class="planes">
              <span>Move plane</span>
              <div class="segments" role="group" aria-label="Move plane">
                ${Object.keys(planes).map(plane => `<button type="button" data-plane="${plane}" aria-pressed="${plane === 'Auto'}">${plane}</button>`).join('')}
              </div>
            </div>
          `}
        </div>
        ${previewOnly || !assists ? '' : '<p class="board-blocked" id="board-blocked" role="status" hidden></p>'}
        <span class="board-status" role="status"></span>
        ${overlay}
      </div>
      <div class="game-footer">
        ${previewOnly ? '' : `
          <div class="slide-hint"><span class="gesture-icon">${icon('cube')}</span><span><strong>Drag a block</strong> to slide it</span></div>
          <div class="orbit-hint" hidden><span><strong>Orbit is on.</strong> Turn it off to slide blocks.</span></div>
          <div class="orbit-shortcut"><span class="gesture-icon">${icon('orbit')}</span><span><kbd>Ctrl</kbd> + drag to orbit</span></div>
        `}
        <div class="footer-exit"><span class="exit-square"></span><span>Exit</span></div>
      </div>
    </section>
  `;
}

export class BoardView {
  constructor(root, { previewOnly = false, overlay = '', assists = true, onSelect, onSlide, onInvalid, canSlide } = {}) {
    root.innerHTML = boardMarkup(previewOnly, overlay, assists);
    this.playfield = root.querySelector('.playfield');
    this.status = root.querySelector('.board-status');
    this.selected = null;
    const container = root.querySelector('.canvas-area');
    const axesCanvas = root.querySelector('.axis-gizmo');
    const center = root.querySelector('.center-view');
    const camera = root.querySelector('.camera-view');
    const xrayButton = root.querySelector('.xray-button');
    this.layersButton = root.querySelector('.layers-button');
    const orbit = root.querySelector('.orbit-button');
    const slideHint = root.querySelector('.slide-hint');
    const orbitHint = root.querySelector('.orbit-hint');
    this.locate = root.querySelector('.preview-locate');
    try {
      this.scene = new PuzzleScene(container, () => drawAxes(axesCanvas, this.scene));
    } catch (error) {
      console.error(error);
      container.textContent = 'A browser with WebGL 2 is needed to display the board.';
      container.classList.add('canvas-error');
      center.disabled = true;
      camera.disabled = true;
      if (xrayButton) xrayButton.disabled = true;
      if (this.layersButton) this.layersButton.disabled = true;
      if (orbit) orbit.disabled = true;
      if (this.locate) this.locate.disabled = true;
      return;
    }

    this.input = new BoardInput(this, {
      previewOnly, onSelect, onSlide, onInvalid, canSlide, onBlocked: assists ? message => this.flash(message) : undefined,
    });
    this.locate?.addEventListener('click', () => {
      this.cancelDrag();
      this.select(this.selected === TARGET_ID ? null : TARGET_ID, { reveal: true });
    });
    center.addEventListener('click', () => {
      this.cancelDrag();
      this.scene.center();
    });
    camera.addEventListener('click', () => this.cycleCamera(1));
    xrayButton?.addEventListener('click', () => savePreferences({ xray: xrayButton.getAttribute('aria-pressed') === 'false' }));
    this.layersButton?.addEventListener('click', () => this.setLayerPeek(!this.scene.peek));
    orbit?.addEventListener('click', () => {
      this.cancelDrag();
      this.input.orbitMode = !this.input.orbitMode;
      this.input.setHover(null);
      orbit.setAttribute('aria-pressed', String(this.input.orbitMode));
      this.playfield.dataset.orbit = String(this.input.orbitMode || this.scene.peek);
      slideHint.hidden = this.input.orbitMode;
      orbitHint.hidden = !this.input.orbitMode;
      this.flash(this.input.orbitMode ? 'Orbit is on. Turn it off to slide blocks.' : '');
    });
    const buttons = root.querySelectorAll('[data-plane]');
    const setPlane = plane => {
      this.cancelDrag();
      this.input.plane = plane;
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.plane === plane));
    };
    for (const button of buttons) {
      button.addEventListener('click', () => setPlane(button.dataset.plane));
    }
    let defaultPlane;
    subscribePreferences((preferences, palette) => {
      const { movePlane, xray } = preferences;
      const appearance = boardAppearance(preferences, palette);
      this.scene.setDisplay({ ...appearance, xray: assists && xray });
      xrayButton?.setAttribute('aria-pressed', String(xray));
      if (!previewOnly && movePlane !== defaultPlane) setPlane(movePlane);
      defaultPlane = movePlane;
    });
  }

  setBoard(board, options) {
    this.cancelDrag();
    this.board = board;
    this.selected = null;
    this.scene?.setBoard(board, options);
    this.layersButton?.setAttribute('aria-pressed', 'false');
    if (this.input) this.playfield.dataset.orbit = String(this.input.orbitMode);
    this.locate?.setAttribute('aria-pressed', 'false');
    this.input?.setHover(null);
    this.flash('');
  }

  updateBoard(board, impact) {
    this.board = board;
    this.scene?.updateBoard(board, impact);
  }

  cycleCamera(direction) {
    if (!this.scene) return;
    this.cancelDrag();
    const index = this.scene.cycleView(direction);
    this.flash(['Corner view', 'Top view', 'Opposite corner'][index]);
  }

  setLayerPeek(enabled) {
    this.cancelDrag();
    this.scene.setLayerPeek(enabled);
    this.layersButton?.setAttribute('aria-pressed', String(enabled));
    this.playfield.dataset.orbit = String(enabled || this.input.orbitMode);
  }

  select(id, { reveal } = {}) {
    this.selected = id;
    this.locate?.setAttribute('aria-pressed', String(id === TARGET_ID));
    this.scene?.highlight(id, this.input?.hovered, reveal);
  }

  cancelDrag() {
    this.input?.end();
  }

  flash(message) {
    clearTimeout(this.statusTimer);
    this.status.textContent = message;
    if (message) this.statusTimer = setTimeout(() => { this.status.textContent = ''; }, 1750);
  }
}
