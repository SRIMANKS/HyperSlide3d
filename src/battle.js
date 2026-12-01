import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './battle.css';
import { DIFFICULTIES, ROUND_COUNT, battleLevel } from './battle/catalog.js';
import { connectBattle } from './battle/link.js';
import { BattleMatch, matchTotals } from './battle/match.js';
import { pickBattleRound } from './battle/pick-round.js';
import { newRoomCode, normalizeRoomCode } from './battle/room-code.js';
import { buildPuzzle } from './puzzle/index.js';
import { hasEscaped, slideLimit, TARGET_ID } from './puzzle/rules.js';
import { subscribePreferences } from './preferences.js';
import { axes } from './ui/axes.js';
import { BoardView } from './ui/board-view.js';
import { pieceLabel } from './ui/piece-label.js';
import { playPuzzleSound } from './ui/puzzle-audio.js';
import { header } from './ui/shared.js';

const labels = Object.entries(DIFFICULTIES).map(([id, { label, depth, seconds }]) => `
  <label class="battle-tier">
    <input type="radio" name="difficulty" value="${id}" ${id === 'easy' ? 'checked' : ''}>
    <strong>${label}</strong><span>${depth.min}–${depth.max} moves</span><span>${seconds / 60} min</span>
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
        <p>Race an opponent through four puzzles. Round wins decide the match, and points break ties.</p>
      </div>
      <section id="battle-lobby" aria-label="Battle lobby">
        <div id="battle-lobby-options">
        <fieldset id="battle-difficulty" class="battle-difficulty">
          <legend>Difficulty</legend>
          <div>${labels}</div>
        </fieldset>
        <button class="button primary" id="battle-quick" type="button">Quick match</button>
        <section class="battle-room" aria-labelledby="battle-room-title">
          <h2 id="battle-room-title">Private room</h2>
          <button class="button" id="battle-create" type="button">Create room</button>
          <form id="battle-join" class="battle-join">
            <label for="battle-code">Room code or invite link</label>
            <div class="seed-row">
              <input id="battle-code" type="text" placeholder="Enter code or paste link" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
              <button class="button" type="submit">Join room</button>
            </div>
          </form>
        </section>
        </div>
        <div class="battle-waiting" id="battle-waiting" hidden>
          <h2 id="battle-waiting-title"></h2>
          <div class="battle-invite" id="battle-invite" hidden>
            <span>Room code</span><strong id="battle-created-code"></strong>
            <div class="battle-invite-actions">
              <button class="button" id="battle-copy-code" type="button">Copy code</button>
              <button class="button" id="battle-copy-link" type="button">Copy invite link</button>
            </div>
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
        <div class="battle-rematch" id="battle-rematch" hidden>
          <button class="button primary" id="battle-rematch-button" type="button">Rematch</button>
          <p id="battle-rematch-status" role="status"></p>
        </div>
        <div class="battle-actions">
          <button class="button" id="battle-locate" type="button">Locate target</button>
          <button class="button" id="battle-leave" type="button">Leave match</button>
        </div>
      </section>
    </div>
    <div class="battle-stage">
      <div class="battle-race" id="battle-race" hidden>
        <div><span>Your moves</span><strong id="battle-moves-0">0</strong></div>
        <div class="battle-clock">
          <span id="battle-clock-label">Time left</span>
          <output id="battle-clock" aria-labelledby="battle-clock-label" role="timer">—</output>
        </div>
        <div><span>Opponent moves</span><strong id="battle-moves-1">0</strong></div>
        <div class="battle-time-track" aria-hidden="true"><i id="battle-time-fill"></i></div>
      </div>
      <div id="battle-board" class="board-slot"></div>
    </div>
  </main>
`;

const byId = id => document.getElementById(id);
function setText(element, value) {
  const text = String(value);
  if (element.textContent !== text) element.textContent = text;
}

const lobby = byId('battle-lobby');
const lobbyStatus = byId('battle-lobby-status');
const matchStatus = byId('battle-match-status');
const race = byId('battle-race');
const clockReadout = byId('battle-clock');
const clockLabel = byId('battle-clock-label');
const timeFill = byId('battle-time-fill');
const codeInput = byId('battle-code');
const localAddress = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
byId('battle-copy-link').hidden = localAddress;
const matchSection = byId('battle-match');
const difficultyInput = byId('battle-difficulty');
const leave = byId('battle-leave');
const rematchButton = byId('battle-rematch-button');
const pieceInput = byId('battle-piece');
const axisControls = byId('battle-axes');
const moveButtons = [...axisControls.querySelectorAll('button')];
const resultRows = [...document.querySelectorAll('.battle-rounds tbody tr')];
let session;
let match;
let clock;
let roundKey;
let activeBoard;
let selected = null;
let displayedCanSlide = false;
let nextImpact;
let sound;

subscribePreferences(preferences => { sound = preferences.sound; });

const view = new BoardView(byId('battle-board'), {
  overlay: '<div class="battle-countdown" id="battle-countdown" aria-hidden="true" hidden></div>',
  canSlide: () => match?.canSlide() ?? false,
  onSelect: selectPiece,
  onSlide: slide,
  onInvalid: piece => { if (sound) playPuzzleSound('blocked', piece); },
});
const countdown = byId('battle-countdown');

function difficulty() {
  return difficultyInput.querySelector(':checked').value;
}

function showPreview(options) {
  view.setBoard(buildPuzzle(battleLevel(difficulty())), options);
}

function inviteLink(code) {
  const url = new URL(location.href);
  url.searchParams.set('room', code);
  return url.href;
}

function showRoomCode(code = '') {
  byId('battle-invite').hidden = !code;
  byId('battle-created-code').textContent = code;
}

function stopClock() {
  clearInterval(clock);
  clock = null;
}

function resetLobby(message = '', focus = byId('battle-quick')) {
  const previous = session;
  session = null;
  match?.stop();
  match = null;
  previous?.abort();
  stopClock();
  showCue('');
  race.hidden = true;
  matchSection.hidden = true;
  lobby.hidden = false;
  byId('battle-lobby-options').hidden = false;
  byId('battle-waiting').hidden = true;
  showRoomCode();
  lobbyStatus.textContent = message;
  showPreview();
  focus.focus({ preventScroll: true });
}

function connectionMessage(mode, type) {
  if (mode === 'join' && type === 'peer-unavailable') {
    return 'No open room found. Check the code and have the host keep Battle open. If you have an older tab, reload and create a fresh room.';
  }
  if (mode === 'create' && type === 'unavailable-id') return 'That room code was taken. Create another room.';
  if (['channel-timeout', 'channel-error', 'webrtc', 'negotiation-failed'].includes(type)) {
    return 'The two devices could not connect. Keep the host tab open and retry. If it keeps failing, try a different network.';
  }
  if (type === 'channel-closed' || type === 'connection-closed') {
    return 'The other device disconnected before joining. Try again while both tabs are open.';
  }
  if (type === 'browser-incompatible') return 'This browser cannot make the connection. Try Battle in another browser.';
  return 'Could not reach the Battle lobby. Check your connection and try again.';
}

async function connect(mode, code = '') {
  if (session) return;
  const chosen = difficulty();
  const connection = new AbortController();
  session = connection;
  byId('battle-lobby-options').hidden = true;
  byId('battle-waiting-title').textContent = mode === 'quick' ? 'Quick match' : 'Private room';
  byId('battle-waiting').hidden = false;
  byId('battle-cancel').focus({ preventScroll: true });
  lobbyStatus.textContent = mode === 'quick' ? `Finding a ${DIFFICULTIES[chosen].label.toLowerCase()} match…`
    : mode === 'create' ? 'Creating room…' : 'Joining room…';
  let link;
  try {
    link = await connectBattle({
      mode, code, difficulty: chosen, signal: connection.signal,
      onWaiting: retrying => {
        if (mode === 'create') showRoomCode(code);
        if (retrying) lobbyStatus.textContent = 'The connection failed. Your room is still open.';
        else lobbyStatus.textContent = mode !== 'create' ? 'Waiting for an opponent…'
          : localAddress ? 'Share this code and keep this tab open. Your opponent needs Battle open on their device.'
            : 'Share the code or invite link, then keep this tab open.';
      },
      onConnecting: () => {
        lobbyStatus.textContent = 'Connecting the two devices…';
      },
    });
  } catch (error) {
    if (session !== connection) return;
    const message = connectionMessage(mode, error.type);
    resetLobby(message, mode === 'join' ? codeInput : mode === 'create' ? byId('battle-create') : undefined);
    return;
  }
  if (session !== connection) {
    link.close();
    return;
  }
  lobby.hidden = true;
  matchSection.hidden = false;
  race.hidden = false;
  roundKey = null;
  activeBoard = null;
  displayedCanSlide = false;
  match = new BattleMatch(link, {
    difficulty: mode === 'join' ? null : chosen,
    findLevel: pickBattleRound,
    onChange: renderMatch,
    onDisconnect: renderMatch,
  });
  renderMatch();
  match.start();
  byId('battle-round-title').focus({ preventScroll: true });
  if (matchMedia('(max-width: 740px)').matches) byId('battle-race').scrollIntoView({ block: 'start' });
}

function formatClock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function showCue(kind, title = '', detail = '') {
  const key = JSON.stringify([kind, title, detail]);
  if (countdown.dataset.key === key) return;
  countdown.dataset.key = key;
  countdown.dataset.cue = kind;
  countdown.hidden = !kind;
  if (!kind) {
    countdown.replaceChildren();
    return;
  }
  const panel = document.createElement('div');
  const heading = document.createElement('strong');
  heading.textContent = title;
  panel.append(heading);
  if (detail) {
    const line = document.createElement('span');
    line.textContent = detail;
    panel.append(line);
  }
  countdown.replaceChildren(panel);
}

function renderCue(now) {
  const { phase, player, results, disconnected } = match;
  const result = results.at(-1);
  if (phase === 'complete') {
    const { wins, scores, winner } = matchTotals(results);
    const title = winner == null ? 'Match drawn' : winner === player ? 'Match won' : 'Match lost';
    const kind = winner == null ? 'neutral' : winner === player ? 'win' : 'loss';
    const tiebreak = wins[0] === wins[1] ? `, ${scores[player]}–${scores[1 - player]} points` : '';
    showCue(kind, title, `${wins[player]}–${wins[1 - player]} rounds${tiebreak}`);
  } else if (disconnected) showCue('neutral', 'Connection lost', 'Return to the lobby to start a new match.');
  else if (phase === 'result') {
    const { winner, moves, points } = result;
    if (winner == null) showCue('neutral', 'Round drawn', 'Time expired');
    else showCue(winner === player ? 'win' : 'loss', winner === player ? 'Round won' : 'Round lost',
      `${moves[winner]} moves, ${points} points`);
  } else if (phase === 'round' && now < match.startTime) {
    showCue('number', String(Math.ceil((match.startTime - now) / 1_000)));
  } else if (phase === 'round' && now < match.startTime + 650) showCue('go', 'Go');
  else showCue('');
}

function updateClock() {
  if (!match) return;
  const { phase, disconnected } = match;
  const inRound = phase === 'round' && !disconnected;
  const betweenRounds = phase === 'result' && !disconnected;
  const time = performance.now();
  const remaining = inRound ? Math.max(0, match.deadline - Math.max(time, match.startTime)) : 0;
  const label = betweenRounds ? 'Next round' : 'Time left';
  const text = betweenRounds ? formatClock(match.nextRoundTime - time) : inRound ? formatClock(remaining) : '—';
  setText(clockLabel, label);
  setText(clockReadout, text);
  race.toggleAttribute('data-low-time', inRound && remaining <= 15_000);
  timeFill.style.setProperty('--time-left', inRound ? remaining / (match.level.seconds * 1_000) : 0);
  renderCue(time);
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
  const { player, level, moves, results, phase, disconnected, rematchVotes } = match;
  const { wins, scores, winner } = matchTotals(results);
  const currentRound = `${match.series}:${match.round}`;
  if (match.board && activeBoard !== match.board) {
    activeBoard = match.board;
    if (roundKey !== currentRound) {
      roundKey = currentRound;
      view.setBoard(activeBoard, { animateEntrance: true });
      pieceInput.replaceChildren(new Option('Select a block', ''), ...activeBoard.pieces.map(piece =>
        new Option(pieceLabel(piece.id), piece.id)));
      selectPiece(null);
      if (match.series > 0 && match.round === 0) byId('battle-round-title').focus({ preventScroll: true });
    } else {
      view.updateBoard(activeBoard, match.finishedMove ? null : nextImpact);
    }
  }
  setText(byId('battle-round-title'), level
    ? `${DIFFICULTIES[match.difficulty].label} · Round ${match.round + 1} of ${ROUND_COUNT}` : 'Connecting');
  setText(byId('battle-par'), level ? `Par ${level.par}` : '');
  for (const [index, seat] of [player, 1 - player].entries()) {
    setText(byId(`battle-wins-${index}`), wins[seat]);
    setText(byId(`battle-score-${index}`), scores[seat]);
    setText(byId(`battle-moves-${index}`), moves[seat]);
  }
  for (const [index, row] of resultRows.entries()) {
    const result = results[index];
    setText(row.cells[1], result ? playerName(result.winner, player) : index === match.round ? 'Current' : '—');
    setText(row.cells[2], result?.points ?? '—');
    const outcome = result ? (result.winner == null ? 'draw' : result.winner === player ? 'win' : 'loss')
      : index === match.round ? 'current' : 'pending';
    if (row.dataset.result !== outcome) row.dataset.result = outcome;
  }
  const result = results.at(-1);
  const wonMatch = winner === player ? 'You won' : 'Your opponent won';
  const roundTied = wins[0] === wins[1];
  const messages = {
    connecting: 'Connecting to your opponent…',
    finding: 'Finding a puzzle that matches this difficulty…',
    preparing: 'Getting both boards ready…',
    round: match.finishedMove ? 'Checking your finish…'
      : match.canSlide() ? 'Go. Slide the target cube through the exit.' : 'Round starts in three seconds.',
    result: result?.winner == null ? 'Time ran out. The round is a draw.'
      : `${result.winner === player ? 'You won' : 'Your opponent won'} the round.`,
    complete: winner == null ? 'Match drawn.' : `${wonMatch} ${roundTied ? 'on points' : 'the match'}.`,
  };
  const message = disconnected && phase !== 'complete' ? match.disconnectMessage : messages[phase];
  setText(matchStatus, message);
  if (!disconnected && ['round', 'result'].includes(phase)) clock ??= setInterval(updateClock, 100);
  else stopClock();
  leave.textContent = phase === 'complete' || disconnected ? 'Back to lobby' : 'Leave match';
  byId('battle-locate').disabled = !level;
  byId('battle-rematch').hidden = phase !== 'complete';
  rematchButton.disabled = disconnected || rematchVotes[player];
  rematchButton.textContent = rematchVotes[player] ? 'Rematch requested' : 'Rematch';
  const rematchStatus = disconnected ? match.disconnectMessage : rematchVotes[1 - player] ? 'Your opponent wants a rematch.'
    : rematchVotes[player] ? 'Waiting for your opponent to accept.' : '';
  setText(byId('battle-rematch-status'), rematchStatus);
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
  if (!activeBoard) return;
  const piece = activeBoard.pieces.find(item => item.id === id);
  const limit = slideLimit(activeBoard, id, axis, Math.sign(direction));
  nextImpact = Math.abs(direction) === limit ? { id, axis, distance: direction } : null;
  const moved = match?.slide(id, axis, direction);
  nextImpact = null;
  if (sound && piece) playPuzzleSound(moved ? hasEscaped(activeBoard) ? 'exit' : 'slide' : 'blocked', piece);
  if (!moved) view.updateBoard(activeBoard);
}

for (const button of moveButtons) {
  button.addEventListener('click', () => slide(selected, Number(button.dataset.axis), Number(button.dataset.direction)));
}
pieceInput.addEventListener('change', () => selectPiece(pieceInput.value));
difficultyInput.addEventListener('change', () => showPreview());
byId('battle-quick').addEventListener('click', () => connect('quick'));
byId('battle-create').addEventListener('click', () => connect('create', newRoomCode()));
byId('battle-cancel').addEventListener('click', () => resetLobby('Matchmaking canceled.'));
leave.addEventListener('click', () => resetLobby());
rematchButton.addEventListener('click', () => match?.requestRematch());
byId('battle-locate').addEventListener('click', () => selectPiece(TARGET_ID, true));
async function copyInvite(link) {
  const code = byId('battle-created-code').textContent;
  try {
    await navigator.clipboard.writeText(link ? inviteLink(code) : code);
    lobbyStatus.textContent = link ? 'Invite link copied.' : 'Room code copied.';
  } catch {
    lobbyStatus.textContent = `Share room code ${code} with your opponent.`;
  }
}
byId('battle-copy-code').addEventListener('click', () => copyInvite(false));
byId('battle-copy-link').addEventListener('click', () => copyInvite(true));
byId('battle-join').addEventListener('submit', event => {
  event.preventDefault();
  const code = normalizeRoomCode(codeInput.value);
  if (code) {
    codeInput.value = code;
    connect('join', code);
  } else {
    lobbyStatus.textContent = 'Enter an eight-character room code or paste a Battle invite link.';
    codeInput.focus();
  }
});

const invite = normalizeRoomCode(new URLSearchParams(location.search).get('room') ?? '');
if (invite) {
  codeInput.value = invite;
  lobbyStatus.textContent = 'Join the room to accept this invitation.';
}
showPreview({ animateEntrance: true });
