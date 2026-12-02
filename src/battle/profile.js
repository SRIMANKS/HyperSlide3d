export const USERNAME_LENGTH = 24;
export const battleAvatars = {
  cube: { icon: '🧊', label: 'Ice cube' },
  comet: { icon: '☄️', label: 'Comet' },
  fox: { icon: '🦊', label: 'Fox' },
  robot: { icon: '🤖', label: 'Robot' },
  octopus: { icon: '🐙', label: 'Octopus' },
  bolt: { icon: '⚡', label: 'Lightning' },
};

export function normalizeBattleProfile(input) {
  const name = typeof input?.username === 'string'
    ? input.username.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, USERNAME_LENGTH).toWellFormed()
    : '';
  const avatar = typeof input?.avatar === 'string' && Object.hasOwn(battleAvatars, input.avatar)
    ? input.avatar : 'cube';
  return { username: name, avatar };
}
