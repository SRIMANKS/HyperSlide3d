const MIN_VISIBLE_LENGTH = 8;
const MIN_ALIGNMENT = 0.65;

export function chooseDragAxis(screenAxes, allowedAxes, limits, dx, dy) {
  const magnitude = Math.hypot(dx, dy);
  if (magnitude === 0) return null;

  let choice = null;
  let bestAlignment = MIN_ALIGNMENT;
  for (const axis of allowedAxes) {
    const vector = screenAxes[axis];
    const length = Math.hypot(vector.x, vector.y);
    if (length <= MIN_VISIBLE_LENGTH) continue;
    const projected = (vector.x * dx + vector.y * dy) / length;
    const { negative, positive } = limits[axis];
    const limit = projected < 0 ? negative : positive;
    if (!limit) continue;

    const alignment = Math.abs(projected) / magnitude;
    if (alignment > bestAlignment) {
      choice = axis;
      bestAlignment = alignment;
    }
  }
  return choice;
}
