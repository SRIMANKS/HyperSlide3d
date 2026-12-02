import { hasEscaped, slideLimit } from '../puzzle/rules.js';
import { pieceLabel } from './piece-label.js';
import { chooseDragAxis } from './drag-axis.js';
import { axes, planes } from './axes.js';

const DRAG_THRESHOLD = 7;
const unrestricted = axes.map(() => ({ negative: 1, positive: 1 }));

export class BoardInput {
  constructor(view, { previewOnly, onSelect, onSlide, onBlocked, onInvalid, canSlide = () => true }) {
    this.view = view;
    this.scene = view.scene;
    this.previewOnly = previewOnly;
    this.onSelect = onSelect;
    this.onSlide = onSlide;
    this.onBlocked = onBlocked;
    this.onInvalid = onInvalid;
    this.canSlide = canSlide;
    this.orbitMode = previewOnly;
    this.plane = 'Auto';
    this.drag = null;
    this.hovered = null;
    const canvas = this.scene.canvas;
    canvas.addEventListener('pointerdown', event => this.start(event));
    canvas.addEventListener('pointermove', event => this.move(event));
    canvas.addEventListener('pointerup', event => {
      if (this.drag?.pointer !== event.pointerId) return;
      this.move(event);
      this.end(true);
    });
    for (const name of ['lostpointercapture', 'pointercancel']) {
      canvas.addEventListener(name, event => {
        if (this.drag?.pointer === event.pointerId) this.end();
      });
    }
    canvas.addEventListener('pointerleave', () => {
      if (!this.drag) this.setHover(null);
    });
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('keydown', event => this.keydown(event));
  }

  setHover(id) {
    this.hovered = id;
    this.scene.highlight(this.view.selected, this.hovered);
    this.view.playfield.dataset.hover = String(Boolean(id));
  }

  start(event) {
    const { board, playfield } = this.view;
    if (!board || this.drag || hasEscaped(board) || (event.button !== 0 && event.button !== 2)) return;
    this.scene.finishOpening();
    const { pointerId: pointer, clientX: x, clientY: y } = event;
    const orbitGesture = event.ctrlKey || event.metaKey || event.button === 2 || this.orbitMode || this.scene.peek;
    if (!orbitGesture && !this.canSlide()) return;
    const id = orbitGesture ? null : this.scene.pick(x, y);
    this.scene.canvas.focus({ preventScroll: true });
    this.scene.canvas.setPointerCapture(pointer);
    if (!id) {
      if (!orbitGesture) this.onSelect(null);
      this.drag = { type: 'orbit', pointer, x, y };
    } else {
      const piece = board.pieces.find(item => item.id === id);
      this.onSelect(id);
      const limits = axes.map((_, axis) => ({
        negative: slideLimit(board, id, axis, -1),
        positive: slideLimit(board, id, axis, 1),
      }));
      this.drag = {
        type: 'block', pointer, x, y, piece, axes: this.scene.screenAxes(), limits, axis: null, steps: 0,
      };
      if (!limits.some(({ negative, positive }) => negative || positive)) this.onBlocked?.(this.blockedMessage());
    }
    playfield.dataset.drag = this.drag.type;
  }

  move(event) {
    const { board, playfield } = this.view;
    const drag = this.drag;
    if (!drag) {
      if (this.orbitMode || this.scene.peek || event.pointerType === 'touch' || !board || hasEscaped(board)) return;
      const hover = event.ctrlKey || event.metaKey ? null : this.scene.pick(event.clientX, event.clientY);
      this.setHover(hover);
      return;
    }
    if (event.pointerId !== drag.pointer) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (drag.type === 'orbit') {
      this.scene.rotate(dx, dy);
      drag.x = event.clientX;
      drag.y = event.clientY;
      return;
    }
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD) {
      if (drag.axis !== null || drag.blocked) this.scene.updateBoard(board);
      drag.axis = null;
      drag.steps = 0;
      drag.blocked = false;
      playfield.dataset.drag = 'block';
      return;
    }

    // Until the drag reaches a cell, let the player steer towards another
    // legal axis. An obstructed direction never claims the gesture.
    if (!drag.steps) {
      const chosen = chooseDragAxis(drag.axes, planes[this.plane], drag.limits, dx, dy);
      if (chosen === null) {
        const axis = chooseDragAxis(drag.axes, planes[this.plane], unrestricted, dx, dy);
        if (axis === null) this.scene.updateBoard(board);
        else {
          const vector = drag.axes[axis];
          const distance = 0.08 * Math.sign(vector.x * dx + vector.y * dy);
          this.scene.drag(drag.piece, axis, this.scene.reducedMotion ? 0 : distance, 0);
        }
        drag.axis = null;
        drag.blocked = true;
        playfield.dataset.drag = 'blocked';
        return;
      }
      drag.axis = chosen;
    }

    const vector = drag.axes[drag.axis];
    const distance = (vector.x * dx + vector.y * dy) / vector.lengthSq();
    const { negative, positive } = drag.limits[drag.axis];
    const clamped = Math.max(-negative, Math.min(positive, distance));
    drag.steps = Math.sign(clamped) * Math.round(Math.abs(clamped));
    drag.blocked = clamped === 0;
    playfield.dataset.drag = drag.blocked ? 'blocked' : 'block';
    this.scene.drag(drag.piece, drag.axis, clamped, drag.steps);
  }

  blockedMessage(drag = this.drag) {
    const name = pieceLabel(drag.piece.id);
    const movable = drag.limits.some(({ negative, positive }) => negative || positive);
    if (!movable) return `${name} is blocked. Move another block first.`;
    const directions = planes[this.plane].flatMap(axis => {
      const { negative, positive } = drag.limits[axis];
      return [negative ? `−${axes[axis]}` : '', positive ? `+${axes[axis]}` : ''].filter(Boolean);
    });
    return directions.length
      ? `${name} can slide ${directions.join(' or ')}.`
      : `${name} has no move in ${this.plane}. Try Auto.`;
  }

  end(commit = false) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (this.scene.canvas.hasPointerCapture(drag.pointer)) this.scene.canvas.releasePointerCapture(drag.pointer);
    this.view.playfield.dataset.drag = '';
    if (drag.type !== 'block') return;
    if (commit && drag.steps && this.canSlide()) {
      this.onSlide(drag.piece.id, drag.axis, drag.steps);
    } else {
      this.scene.updateBoard(this.view.board);
      if (commit && drag.blocked) {
        this.onBlocked?.(this.blockedMessage(drag));
        this.onInvalid?.(drag.piece);
      }
    }
  }

  keydown(event) {
    if (event.key === 'Escape') this.end();
    const { board, selected } = this.view;
    if (!board || this.drag || hasEscaped(board) || event.ctrlKey || event.metaKey) return;
    const orbitKeys = { ArrowLeft: [14, 0], ArrowRight: [-14, 0], ArrowUp: [0, 14], ArrowDown: [0, -14] };
    if (Object.hasOwn(orbitKeys, event.key)) {
      event.preventDefault();
      this.scene.rotate(...orbitKeys[event.key]);
      return;
    }
    const axis = axes.indexOf(event.key.toUpperCase());
    if (!this.previewOnly && !this.scene.peek && selected && axis >= 0 && this.canSlide()) {
      event.preventDefault();
      this.onSlide(selected, axis, event.shiftKey ? -1 : 1);
    }
  }
}
