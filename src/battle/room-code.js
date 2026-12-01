const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newRoomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), value =>
    CODE_ALPHABET[value % CODE_ALPHABET.length]).join('');
}

export function normalizeRoomCode(value) {
  let input = value.trim();
  if (/^https?:\/\//i.test(input)) {
    try {
      input = new URL(input).searchParams.get('room') ?? '';
    } catch {
      return '';
    }
  }
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? code : '';
}
