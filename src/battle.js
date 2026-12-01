import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './battle.css';
import { DIFFICULTIES, ROUND_COUNT, battleLevel } from './battle/catalog.js';
import { connectBattle, newRoomCode, normalizeRoomCode } from './battle/link.js';
import { BattleMatch, matchTotals } from './battle/match.js';
import { buildPuzzle } from './puzzle/index.js';
import { slideLimit, TARGET_ID } from './puzzle/rules.js';
import { axes } from './ui/axes.js';
import { BoardView } from './ui/board-view.js';
import { pieceLabel } from './ui/piece-label.js';
import { header } from './ui/shared.js';

const labels = Object.entries(DIFFICULTIES).map(([id, { label, range }]) => `
  <label class="battle-tier">
    <input type="radio" name="difficulty" value="${id}" ${id === 'easy' ? 'checked' : ''}>
    <strong>${label}</strong><span>${range}</span>
  </label>
`).join('');
const playerRows = ['You', 'Opponent'].map((name, index) => `
  <tr><th scope="row">${name}</th><td id="battle-wins-${index}">0</td><td id="battle-score-${index}">0</td></tr>
`).join('');
const roundRows = Array.from({ length: ROUND_COUNT }, (_, index) => `
  <tr><th scope="row">Round ${index + 1}</th><td></td><td></td></tr>
`).join('');

document.querySelector('#app').innerHTML = `
  ${header('battle')}
  <main class="battle-page">
    <div class="battle-sidebar">
      <div class="intro battle-intro">
        <h1>Battle</h1>
        <p>Two players race through four identical puzzles. Most round wins takes the match. Total points break a tie.</p>
      </div>
      <section id="battle-lobby" aria-label="Battle lobby">
        <fieldset id="battle-difficulty" class="battle-difficulty">
          <legend>Difficulty</legend>
          <div>${labels}</div>
        </fieldset>
        <button class="button primary" id="battle-quick" type="button">Quick match</button>
        <section class="battle-room" aria-labelledby="battle-room-title">
          <h2 id="battle-room-title">Private room</h2>
          <button class="button" id="battle-create" type="button">Create room</button>
          <form id="battle-join" class="battle-join">
            <label for="battle-code">Room code</label>
            <div class="seed-row">
              <input id="battle-code" type="text" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
              <button class="button" type="submit">Join room</button>
            </div>
          </form>
        </section>
        <div class="battle-waiting" id="battle-waiting" hidden>
          <div class="battle-invite" id="battle-invite" hidden>
            <span>Room code</span><strong id="battle-created-code"></strong>
            <button class="button" id="battle-copy" type="button">Copy invite link</button>
          </div>
          <button class="button" id="battle-cancel" type="button">Cancel</button>
        </div>
        <p class="battle-message" id="battle-lobby-status" role="status"></p>
      </section>

      <section id="battle-match" aria-label="Current match" hidden>
        <div class="battle-round-head">
          <h2 id="battle-round-title" tabindex="-1">Connecting</h2><p id="battle-par"></p>
        </div>
        <table class="battle-table battle-scoreboard" aria-label="Scoreboard">
          <thead><tr><th scope="col">Player</th><th scope="col">Wins</th><th scope="col">Points</th></tr></thead>
          <tbody>${playerRows}</tbody>
        </table>
        <p class="battle-message" id="battle-match-status" role="status"></p>
        <table class="battle-table battle-rounds" aria-label="Round results">
          <thead><tr><th scope="col">Round</th><th scope="col">Winner</th><th scope="col">Points</th></tr></thead>
          <tbody>${roundRows}</tbody>
        </table>
        <p class="battle-scoring">A round winner earns up to 100 points for move efficiency. An unsolved round is a draw.</p>
        <details class="selection battle-selection" id="battle-selection">
          <summary>Keyboard controls</summary>
          <label for="battle-piece">Block</label>
          <select id="battle-piece"></select>
          <div class="axis-controls" id="battle-axes" hidden>
            ${axes.map((name, axis) => `<div class="axis-pair">
              <button type="button" data-axis="${axis}" data-direction="-1" aria-label="Slide one cell along negative ${name}">−${name}</button>
              <button type="button" data-axis="${axis}" data-direction="1" aria-label="Slide one cell along positive ${name}">+${name}</button>
            </div>`).join('')}
          </div>
        </details>
        <div class="battle-actions">
          <button class="button" id="battle-locate" type="button">Locate target</button>
          <button class="button" id="battle-leave" type="button">Leave match</button>
        </div>
      </section>
    </div>
    <div class="battle-stage">
      <div class="battle-race" id="battle-race" hidden>
        <div><span>Your moves</span><strong id="battle-moves-0">0</strong></div>
        <output class="battle-clock" id="battle-clock" aria-label="Round time remaining" role="timer">—</output>
        <div><span>Opponent moves</span><strong id="battle-moves-1">0</strong></div>
      </div>
      <div id="battle-board" class="board-slot"></div>
    </div>
  </main>
`;

const byId = id => document.getElementById(id);
const lobby = byId('battle-lobby');
const lobbyStatus = byId('battle-lobby-status');
const matchStatus = byId('battle-match-status');
const codeInput = byId('battle-code');
const matchSection = byId('battle-match');
const difficultyInput = byId('battle-difficulty');
const leave = byId('battle-leave');
const pieceInput = byId('battle-piece');
const axisControls = byId('battle-axes');
const moveButtons = [...axisControls.querySelectorAll('button')];
const resultRows = [...document.querySelectorAll('.battle-rounds tbody tr')];
let session;
let match;
let clock;
let round = -1;
let activeBoard;
let selected = null;
let displayedCanSlide = false;

const view = new BoardView(byId('battle-board'), {
  overlay: '<div class="battle-countdown" id="battle-countdown" aria-hidden="true" hidden></div>',
  canSlide: () => match?.canSlide() ?? false,
  onSelect: selectPiece,
  onSlide: slide,
});
const countdown = byId('battle-countdown');

function difficulty() {
  return difficultyInput.querySelector(':checked').value;
}

function showPreview() {
  view.setBoard(buildPuzzle(battleLevel(difficulty())));
}

function inviteLink(code) {
  const url = new URL(location.href);
  url.searchParams.set('room', code);
  return url.href;
}

function waiting(on, code = '') {
  difficultyInput.disabled = on;
  byId('battle-quick').disabled = on;
  byId('battle-create').disabled = on;
  for (const element of byId('battle-join').elements) element.disabled = on;
  byId('battle-waiting').hidden = !on;
  byId('battle-invite').hidden = !code;
  byId('battle-created-code').textContent = code;
}

function resetLobby(message = '') {
  const previous = session;
  session = null;
  match?.stop();
  match = null;
  previous?.abort();
  clearInterval(clock);
  countdown.hidden = true;
  byId('battle-race').hidden = true;
  matchSection.hidden = true;
  lobby.hidden = false;
  waiting(false);
  lobbyStatus.textContent = message;
  showPreview();
}

async function connect(mode, code = '') {
  if (session) return;
  const chosen = difficulty();
  const connection = new AbortController();
  session = connection;
  waiting(true, mode === 'create' ? code : '');
  lobbyStatus.textContent = mode === 'quick' ? `Finding a ${DIFFICULTIES[chosen].label.toLowerCase()} match…`
    : mode === 'create' ? 'Creating room…' : 'Joining room…';
  let link;
  try {
    link = await connectBattle({
      mode, code, difficulty: chosen, signal: connection.signal,
      onWaiting: () => {
        lobbyStatus.textContent = mode === 'create' ? 'Share the code or invite link with your opponent.' : 'Waiting for an opponent…';
      },
    });
  } catch (error) {
    if (session !== connection) return;
    const message = mode === 'join' && error.type === 'peer-unavailable' ? 'Room unavailable. Check the code or ask for a new invite.'
      : mode === 'create' && error.type === 'unavailable-id' ? 'That room code was taken. Create another room.'
      : 'Could not connect. Try again.';
    resetLobby(message);
    return;
  }
  if (session !== connection) {
    link.close();
    return;
  }
  lobby.hidden = true;
  matchSection.hidden = false;
  byId('battle-race').hidden = false;
  round = -1;
  activeBoard = null;
  displayedCanSlide = false;
  match = new BattleMatch(link, {
    difficulty: mode === 'join' ? null : chosen,
    onChange: renderMatch,
    onDisconnect(message) {
      clearInterval(clock);
      matchStatus.textContent = message;
      leave.textContent = 'Back to lobby';
      view.cancelDrag();
      updateClock();
    },
  });
  renderMatch();
  clock = setInterval(updateClock, 100);
  match.start();
  byId('battle-round-title').focus({ preventScroll: true });
  if (matchMedia('(max-width: 740px)').matches) byId('battle-race').scrollIntoView({ block: 'start' });
}

function formatClock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function updateClock() {
  const inRound = match?.phase === 'round' && !match.disconnected;
  const time = performance.now();
  const waitingToStart = inRound && time < match.startTime;
  const result = match?.phase === 'complete' || match?.phase === 'result';
  const overlayText = waitingToStart ? String(Math.ceil((match.startTime - time) / 1_000))
    : (result || match?.disconnected) ? matchStatus.textContent.split('. ')[0] : '';
  countdown.hidden = !overlayText;
  countdown.classList.toggle('is-number', waitingToStart);
  if (countdown.textContent !== overlayText) countdown.textContent = overlayText;
  const clock = byId('battle-clock');
  const clockText = inRound ? formatClock(match.deadline - Math.max(time, match.startTime)) : '—';
  if (clock.textContent !== clockText) clock.textContent = clockText;
  const canSlide = match?.canSlide() ?? false;
  if (displayedCanSlide !== canSlide) {
    displayedCanSlide = canSlide;
    if (!canSlide) view.cancelDrag();
    else matchStatus.textContent = 'Go. Slide the target cube through the exit.';
    refreshAxes();
  }
}

function playerName(index, me) {
  return index == null ? 'Draw' : index === me ? 'You' : 'Opponent';
}

function renderMatch() {
  const { player, level, moves, results, phase } = match;
  const { wins, scores, winner } = matchTotals(results);
  if (match.board && activeBoard !== match.board) {
    activeBoard = match.board;
    if (round !== match.round) {
      round = match.round;
      view.setBoard(activeBoard);
      pieceInput.replaceChildren(new Option('Select a block', ''), ...activeBoard.pieces.map(piece =>
        new Option(pieceLabel(piece.id), piece.id)));
      selectPiece(null);
    } else {
      view.updateBoard(activeBoard);
    }
  }
  byId('battle-round-title').textContent = level
    ? `${DIFFICULTIES[match.difficulty].label} · Round ${match.round + 1} of ${ROUND_COUNT}` : 'Connecting';
  byId('battle-par').textContent = level ? `Par ${level.par}` : '';
  for (const [index, seat] of [player, 1 - player].entries()) {
    byId(`battle-wins-${index}`).textContent = wins[seat];
    byId(`battle-score-${index}`).textContent = scores[seat];
    byId(`battle-moves-${index}`).textContent = moves[seat];
  }
  for (const [index, row] of resultRows.entries()) {
    const result = results[index];
    row.cells[1].textContent = result ? playerName(result.winner, player) : index === match.round ? 'Current' : '—';
    row.cells[2].textContent = result ? result.points : '—';
  }
  const result = results.at(-1);
  const wonMatch = winner === player ? 'You won' : 'Your opponent won';
  const roundTied = wins[0] === wins[1];
  const messages = {
    connecting: 'Connecting to your opponent…',
    preparing: 'Getting both boards ready…',
    round: match.finishedMove ? 'Checking your finish…'
      : match.canSlide() ? 'Go. Slide the target cube through the exit.' : 'Round starts in three seconds.',
    result: result?.winner == null ? 'Time ran out. Next round shortly.'
      : `${result.winner === player ? 'You won' : 'Your opponent won'} the round. Next round shortly.`,
    complete: winner == null ? 'Match drawn.' : `${wonMatch} ${roundTied ? 'on points' : 'the match'}.`,
  };
  if (matchStatus.textContent !== messages[phase]) matchStatus.textContent = messages[phase];
  if (phase === 'complete') clearInterval(clock);
  leave.textContent = phase === 'complete' ? 'Play again' : 'Leave match';
  byId('battle-locate').disabled = !level;
  updateClock();
  refreshAxes();
}

function selectPiece(id, reveal = false) {
  selected = id || null;
  pieceInput.value = selected ?? '';
  view.select(selected, { reveal });
  refreshAxes();
}

function refreshAxes() {
  const board = match?.board;
  const canSlide = board && selected && match.canSlide();
  for (const button of moveButtons) {
    button.disabled = !canSlide || !slideLimit(board, selected, Number(button.dataset.axis), Number(button.dataset.direction));
  }
  axisControls.hidden = moveButtons.every(button => button.disabled);
}

function slide(id, axis, direction) {
  if (!match?.slide(id, axis, direction)) view.updateBoard(activeBoard);
}

for (const button of moveButtons) {
  button.addEventListener('click', () => slide(selected, Number(button.dataset.axis), Number(button.dataset.direction)));
}
pieceInput.addEventListener('change', () => selectPiece(pieceInput.value));
difficultyInput.addEventListener('change', showPreview);
byId('battle-quick').addEventListener('click', () => connect('quick'));
byId('battle-create').addEventListener('click', () => connect('create', newRoomCode()));
byId('battle-cancel').addEventListener('click', () => resetLobby('Matchmaking canceled.'));
leave.addEventListener('click', () => resetLobby());
byId('battle-locate').addEventListener('click', () => selectPiece(TARGET_ID, true));
byId('battle-copy').addEventListener('click', async () => {
  const code = byId('battle-created-code').textContent;
  try {
    await navigator.clipboard.writeText(inviteLink(code));
    lobbyStatus.textContent = 'Invite link copied.';
  } catch {
    lobbyStatus.textContent = `Share room code ${code} with your opponent.`;
  }
});
byId('battle-join').addEventListener('submit', event => {
  event.preventDefault();
  const code = normalizeRoomCode(codeInput.value);
  if (code) connect('join', code);
  else {
    lobbyStatus.textContent = 'Enter the eight character room code.';
    codeInput.focus();
  }
});

const invite = normalizeRoomCode(new URLSearchParams(location.search).get('room') ?? '');
if (invite) {
  codeInput.value = invite;
  lobbyStatus.textContent = 'Join the room to accept this invitation.';
}
showPreview();
