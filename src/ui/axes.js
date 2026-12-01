export const axes = ['X', 'Y', 'Z'];
export const planes = { Auto: [0, 1, 2], XY: [0, 1], XZ: [0, 2], YZ: [1, 2] };

export function drawAxes(canvas, scene) {
  const context = canvas.getContext('2d');
  const dark = scene.dark;
  const colors = dark && scene.blueprint ? ['#e0ac7d', '#f1d9a3', '#b9c6b3']
    : dark ? ['#f897ac', '#62dbb9', '#aab2ff'] : ['#b94065', '#087d66', '#4f53bd'];
  context.clearRect(0, 0, 144, 144);
  const origin = 72;
  const projections = scene.screenAxes();
  const scale = 38 / Math.max(...projections.map(vector => vector.length()), 1);
  projections.forEach((vector, index) => {
    const end = vector.clone().multiplyScalar(scale);
    const label = end.clone().setLength(Math.max(29, end.length() + 17));
    context.strokeStyle = context.fillStyle = colors[index];
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(origin, origin);
    context.lineTo(origin + end.x, origin + end.y);
    context.stroke();
    context.font = '700 19px Inter Variable, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(axes[index], origin + label.x, origin + label.y);
  });
  context.fillStyle = dark ? (scene.blueprint ? '#e9ce98' : '#d2cce3') : '#494562';
  context.beginPath();
  context.arc(origin, origin, 4, 0, Math.PI * 2);
  context.fill();
}

