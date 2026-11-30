let context;
let lastMove = -Infinity;
let combo = 0;

export function playPuzzleSound(kind, piece) {
  if (!globalThis.AudioContext) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume().catch(() => {});
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const accepted = kind === 'slide' || kind === 'exit';
    if (accepted) {
      combo = now - lastMove < 2 ? Math.min(combo + 1, 12) : 0;
      lastMove = now;
    }
    const volume = piece?.size.reduce((area, edge) => area * edge, 1) ?? 1;
    const note = kind === 'exit' ? 380 : kind === 'blocked' ? 88 : piece?.id === 'red' ? 270 : volume === 1 ? 460 : 205;
    const pitch = note * (accepted ? 1.018 ** combo : 1);
    const duration = kind === 'exit' ? 0.21 : 0.075;
    oscillator.type = accepted ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(pitch, now);
    oscillator.frequency.exponentialRampToValueAtTime(kind === 'exit' ? pitch * 1.5 : pitch * 0.57, now + duration);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(0.11, now + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope).connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
    oscillator.addEventListener('ended', () => { oscillator.disconnect(); envelope.disconnect(); }, { once: true });
  } catch {
    // Audio is optional on browsers or devices that disable output.
  }
}
