import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './style.css';
import './battle.css';
import { DIFFICULTIES, ROUND_COUNT, battleLevel } from './battle/catalog.js';
import { findQuickMatch, hostBattleRoom, joinBattleRoom } from './battle/link.js';
import { BattleMatch, matchTotals, ROOM_CAPACITY } from './battle/match.js';
import { pickBattleRound } from './battle/pick-round.js';
import { battleAvatars, normalizeBattleProfile } from './battle/profile.js';
import { newRoomCode, normalizeRoomCode } from './battle/room-code.js';
import { clearBattleSession, loadBattleSession, newBattleToken, saveBattleSession } from './battle/session.js';
import { depthLabel, preferredDifficulty, rememberDifficulty } from './puzzle/difficulty.js';
import { buildPuzzle } from './puzzle/index.js';
import { hasEscaped, slideLimit, TARGET_ID } from './puzzle/rules.js';
import { subscribePreferences } from './preferences.js';
import { axes } from './ui/axes.js';
import { BoardView } from './ui/board-view.js';
import { pieceLabel } from './ui/piece-label.js';
import { playPuzzleSound } from './ui/puzzle-audio.js';
import { header, loadingMark } from './ui/shared.js';

const entry = new URLSearchParams(location.search);
const entryDifficulty = preferredDifficulty(entry.get('difficulty'));
const labels = Object.entries(DIFFICULTIES).map(([id, { label, depth, seconds }]) => `
  <label class="battle-tier" data-difficulty="${id}">
    <input type="radio" name="difficulty" value="${id}" ${id === entryDifficulty ? 'checked' : ''}>
    <strong>${label}</strong><span>${depthLabel(depth)}</span><span>${seconds / 60} min</span>
  </label>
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
        <p>Race through four puzzles in Quick Match or a private room. Round wins decide the match, and points break ties.</p>
      </div>
      <section id="battle-lobby" aria-label="Battle lobby">
        <div id="battle-lobby-options">
        <a class="battle-profile" id="battle-profile" href="../settings/" aria-label="Edit Battle profile in Settings">
          <span id="battle-profile-avatar" class="battle-avatar" aria-hidden="true"></span>
          <strong id="battle-profile-name"></strong><span>Edit profile</span>
        </a>
        <fieldset id="battle-difficulty" class="battle-difficulty">
          <legend>Difficulty</legend>
          <div>${labels}</div>
        </fieldset>
        <button class="button primary" id="battle-quick" type="button">Quick Match</button>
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
          <ul class="battle-roster" id="battle-roster" aria-label="Players" hidden></ul>
          <button class="button primary" id="battle-start" type="button" hidden>Start match</button>
          <button class="button" id="battle-cancel" type="button">Cancel</button>
        </div>
        <div class="battle-lobby-message">
          ${loadingMark('battle-lobby-loader')}
          <p class="battle-message" id="battle-lobby-status" role="status"></p>
        </div>
      </section>

      <section id="battle-match" aria-label="Current match" hidden>
        <div class="battle-round-head">
          <h2 id="battle-round-title" tabindex="-1">Connecting</h2><p id="battle-par"></p>
        </div>
        <table class="battle-table battle-scoreboard" aria-label="Scoreboard">
          <thead><tr><th scope="col">Player</th><th scope="col">Moves</th><th scope="col">Wins</th><th scope="col">Points</th></tr></thead>
          <tbody id="battle-scoreboard"></tbody>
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
      <div class="battle-race" id="battle-race" role="group" aria-label="Battle clock and moves" tabindex="-1" hidden>
        <div><span>Your moves</span><strong id="battle-moves-0">0</strong></div>
        <div class="battle-clock">
          <span id="battle-clock-label">Time left</span>
          <output id="battle-clock" aria-labelledby="battle-clock-label" role="timer">—</output>
        </div>
        <div><span id="battle-race-other">Opponent moves</span><strong id="battle-moves-1">0</strong></div>
        <div class="battle-time-track" aria-hidden="true"><i id="battle-time-fill"></i></div>
      </div>
      <div id="battle-board" class="board-slot board-slot--play"></div>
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
const lobbyLoader = byId('battle-lobby-loader');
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
let hostReady = false;
let clock;
let roundKey;
let activeBoard;
let selected = null;
let displayedCanSlide = false;
let nextImpact;
let sound;
let profile;

subscribePreferences(preferences => {
  sound = preferences.sound;
  profile = normalizeBattleProfile(preferences);
  setText(byId('battle-profile-name'), profile.username || 'Player');
  setText(byId('battle-profile-avatar'), battleAvatars[profile.avatar].icon);
  match?.setProfile(profile);
});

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

function showPreview(options, tier = difficulty()) {
  document.documentElement.dataset.difficulty = tier;
  view.setBoard(buildPuzzle(battleLevel(tier)), options);
}

function inviteLink(code) {
  const url = new URL('/battle/', location.href);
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

function resetLobby(message = '', { focus = byId('battle-quick'), leaving = false, keepSave = false } = {}) {
  const previous = session;
  session = null;
  if (leaving) match?.leave();
  else match?.stop();
  match = null;
  hostReady = false;
  if (!keepSave && previous?.record) clearBattleSession(previous.record.token);
  if (leaving && previous?.record) setTimeout(() => previous.connection.abort(), 600);
  else previous?.connection.abort();
  stopClock();
  showCue('');
  race.hidden = true;
  matchSection.hidden = true;
  lobby.hidden = false;
  byId('battle-lobby-options').hidden = false;
  byId('battle-waiting').hidden = true;
  showRoomCode();
  lobbyStatus.textContent = message;
  lobbyLoader.hidden = true;
  showPreview();
  focus.focus({ preventScroll: true });
}

const connectionMessages = {
  'peer-unavailable': 'No open room found. Check the code and ask the host to open Battle.',
  'unavailable-id': 'This room is already open in another tab.',
  'browser-incompatible': 'This browser cannot connect to Battle. Try another browser.',
  'channel-timeout': 'The devices could not connect. Check your connection and try again.',
  'room-full': 'This room is full.',
  'match-started': 'This match has already started. Ask the host for a new room.',
  'seat-unavailable': 'This seat is no longer available.',
  'seat-replaced': 'This seat reconnected in another tab.',
  'host-left': 'The host left and closed the room.',
  'invalid-board': 'Battle could not verify the puzzle. Start a new match.',
};

function reportError(reason, focus) {
  resetLobby(connectionMessages[reason] ?? 'Could not reach Battle. Check your connection and try again.',
    { focus, keepSave: reason === 'seat-replaced' || reason === 'unavailable-id' });
}

async function connect(action, code, saved) {
  if (session) return;
  const connection = new AbortController();
  const { signal } = connection;
  const active = { connection };
  session = active;
  const chosen = saved?.difficulty ?? difficulty();
  const token = saved?.token ?? newBattleToken();
  const mode = saved?.mode ?? (action === 'quick' ? 'quick' : 'room');
  const focus = action === 'join' ? codeInput : action === 'create' ? byId('battle-create') : byId('battle-quick');
  byId('battle-lobby-options').hidden = true;
  byId('battle-waiting-title').textContent = mode === 'quick' ? 'Quick Match' : 'Private room';
  byId('battle-waiting').hidden = false;
  lobbyLoader.hidden = false;
  byId('battle-roster').hidden = true;
  byId('battle-start').hidden = true;
  byId('battle-cancel').textContent = 'Cancel';
  byId('battle-cancel').focus({ preventScroll: true });
  setText(lobbyStatus, saved ? 'Reconnecting to your room…' : action === 'quick' ? 'Finding an opponent…'
    : action === 'create' ? 'Creating room…' : 'Joining room…');

  try {
    const pairing = action === 'quick' ? await findQuickMatch({
      code: newRoomCode(), token, difficulty: chosen, signal,
      onWaiting: () => setText(lobbyStatus, `Waiting for an opponent at ${DIFFICULTIES[chosen].label.toLowerCase()} difficulty…`),
    }) : null;
    if (session !== active) return;
    const record = saved ?? {
      mode, token, code: pairing?.code ?? code, host: pairing?.host ?? action === 'create',
      difficulty: chosen, guestToken: pairing?.guestToken,
    };
    active.record = record;
    let opened = false;
    match = new BattleMatch({
      ...record,
      profile,
      findLevel: pickBattleRound,
      saved: record.state,
      onChange: () => { if (session === active) renderMatch(); },
      onSave: state => { if (opened) saveBattleSession({ ...record, state }); },
      onError: reason => { if (session === active) reportError(reason, focus); },
    });
    if (record.host) {
      await hostBattleRoom(record.code, {
        signal, resuming: Boolean(saved),
        onChannel: wire => {
          if (session === active) match.attach(wire);
          else wire.close();
        },
        onStatus: online => {
          if (session !== active) return;
          hostReady = online;
          if (online && !opened) {
            opened = true;
            match.start();
          } else if (opened) renderMatch();
          else setText(lobbyStatus, 'Reconnecting your room to Battle…');
        },
      });
    } else {
      setText(lobbyStatus, saved ? 'Reconnecting to your room…' : 'Connecting to the host…');
      await joinBattleRoom(record.code, {
        signal, resuming: Boolean(saved), retryMissing: mode === 'quick',
        onChannel: (wire, attached) => {
          if (session !== active) {
            wire.close();
            return;
          }
          match.attach(wire, () => {
            attached();
            saveBattleSession(record);
          });
        },
        onStatus: () => { if (session === active) renderMatch(); },
      });
    }
  } catch (error) {
    if (session === active) reportError(error.type, focus);
  }
}

function playerName(seat) {
  return seat == null ? 'Draw' : match.players[seat]?.username || `Player ${seat + 1}`;
}

function playerStatus(seat) {
  const player = match.players[seat];
  return [seat === match.player ? 'You' : '', seat === 0 && match.mode === 'room' ? 'Host' : '',
    player.left ? 'Left' : player.connected ? '' : 'Offline'].filter(Boolean).join(' · ');
}

function playerIdentity(parent, seat) {
  const player = match.players[seat];
  const name = playerName(seat);
  const status = playerStatus(seat);
  const identity = JSON.stringify([player.avatar, name, status]);
  if (parent.dataset.identity === identity) return;
  parent.dataset.identity = identity;
  const avatar = document.createElement('span');
  avatar.className = 'battle-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = battleAvatars[player.avatar].icon;
  const info = document.createElement('span');
  info.className = 'battle-player-info';
  const username = document.createElement('bdi');
  username.textContent = name;
  const playerDetail = document.createElement('small');
  playerDetail.textContent = status;
  info.append(username, playerDetail);
  parent.replaceChildren(avatar, info);
}

function renderWaiting() {
  const { mode, host, phase, players, disconnected, connectedCount } = match;
  matchSection.hidden = true;
  race.hidden = true;
  lobby.hidden = false;
  const ready = phase === 'lobby';
  if (ready && match.difficulty && document.documentElement.dataset.difficulty !== match.difficulty) {
    showPreview(undefined, match.difficulty);
  }
  lobbyLoader.hidden = ready && !disconnected && mode === 'room' && (!host || hostReady);
  showRoomCode(ready && host && hostReady && mode === 'room' ? session.record.code : '');
  const roster = byId('battle-roster');
  roster.hidden = !ready;
  roster.replaceChildren(...players.map((_, seat) => {
    const item = document.createElement('li');
    playerIdentity(item, seat);
    return item;
  }));
  const start = byId('battle-start');
  start.hidden = !ready || !host || mode !== 'room';
  start.disabled = connectedCount < 2;
  byId('battle-cancel').textContent = ready ? 'Leave room' : 'Cancel';
  if (!ready) setText(lobbyStatus, 'Reconnecting to your room…');
  else if (host && !hostReady) setText(lobbyStatus, 'Reconnecting the room to Battle…');
  else if (disconnected) setText(lobbyStatus, 'Connection lost. Reconnecting to the host…');
  else if (mode === 'quick') setText(lobbyStatus, 'Waiting for an opponent…');
  else if (host) setText(lobbyStatus, `${connectedCount} of ${ROOM_CAPACITY} players online. ${start.disabled
    ? 'Share the room code to invite players.' : 'Start when everyone is ready.'}`);
  else setText(lobbyStatus, `${connectedCount} of ${ROOM_CAPACITY} players online. Waiting for the host to start.`);
}

function formatClock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function showCue(kind, title = '', detail = '', elapsed = 0) {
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
  panel.style.setProperty('--cue-delay', `-${elapsed}ms`);
  if (kind === 'loading') panel.insertAdjacentHTML('beforeend', loadingMark());
  if (kind === 'number') {
    const rail = document.createElement('i');
    rail.className = 'battle-cue-time';
    panel.append(rail);
  }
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

function renderCue(now, totals) {
  const { phase, player, results, disconnected } = match;
  const result = results.at(-1);
  if (disconnected) showCue('loading', 'Reconnecting…', 'Your seat is reserved.');
  else if (phase === 'finding') showCue('loading', 'Finding a puzzle…');
  else if (phase === 'complete') {
    const { wins, scores, winner } = totals;
    const title = winner == null ? 'Match drawn' : winner === player ? 'Match won' : `${playerName(winner)} won`;
    const kind = winner == null ? 'neutral' : winner === player ? 'win' : 'loss';
    const count = wins[player];
    showCue(kind, title, `${count} round${count === 1 ? '' : 's'} won · ${scores[player]} points`);
  } else if (phase === 'result') {
    const { winner, moves, points } = result;
    if (winner == null) showCue('neutral', 'Round drawn', 'Time expired');
    else showCue(winner === player ? 'win' : 'loss', winner === player ? 'Round won' : `${playerName(winner)} won`,
      `${moves[winner]} moves, ${points} points`);
  } else if (phase === 'round' && now < match.startTime) {
    const remaining = match.startTime - now;
    const second = Math.ceil(remaining / 1_000);
    showCue('number', String(second), '', second * 1_000 - remaining);
  } else if (phase === 'round' && now < match.startTime + 650) showCue('go', 'Go', '', now - match.startTime);
  else showCue('');
}

function updateClock() {
  if (!match) return;
  const { phase, disconnected } = match;
  const inRound = phase === 'round';
  const betweenRounds = phase === 'result';
  const time = Date.now();
  const remaining = inRound ? Math.max(0, match.deadline - Math.max(time, match.startTime)) : 0;
  setText(clockLabel, betweenRounds ? 'Next round' : 'Time left');
  setText(clockReadout, betweenRounds ? formatClock(match.nextRoundTime - time) : inRound ? formatClock(remaining) : '—');
  race.toggleAttribute('data-low-time', inRound && remaining <= 15_000);
  timeFill.style.setProperty('--time-left', inRound ? remaining / (match.level.seconds * 1_000) : 0);
  renderCue(time, matchTotals(match.results, match.players.length));
  const canSlide = match.canSlide();
  if (displayedCanSlide !== canSlide) {
    displayedCanSlide = canSlide;
    if (!canSlide) {
      view.cancelDrag();
      if (!disconnected && inRound && time >= match.deadline) setText(matchStatus, 'Waiting for the round result…');
    }
    else if (!disconnected) setText(matchStatus, 'Go. Slide the target cube through the exit.');
    refreshAxes();
  }
}

function renderScoreboard(wins, scores) {
  const { players, player, moves, connectedCount } = match;
  const seats = players.map((_, seat) => seat);
  const scoreboard = byId('battle-scoreboard');
  while (scoreboard.rows.length > seats.length) scoreboard.deleteRow(-1);
  for (const seat of seats) {
    const row = scoreboard.rows[seat] ?? scoreboard.insertRow();
    if (!row.cells.length) {
      const identity = document.createElement('th');
      identity.scope = 'row';
      identity.className = 'battle-player';
      row.append(identity);
      for (let column = 0; column < 3; column += 1) row.insertCell();
    }
    playerIdentity(row.cells[0], seat);
    setText(row.cells[1], seat === player ? match.moveCount : moves[seat]);
    setText(row.cells[2], wins[seat]);
    setText(row.cells[3], scores[seat]);
  }
  setText(byId('battle-moves-0'), match.moveCount);
  const other = seats.find(seat => seat !== player);
  setText(byId('battle-race-other'), seats.length === 2 ? `${playerName(other)} moves` : 'Players online');
  setText(byId('battle-moves-1'), seats.length === 2 ? moves[other] : `${connectedCount}/${seats.length}`);
}

function renderMatch() {
  const { player, players, level, results, phase, disconnected, votes } = match;
  if (['connecting', 'lobby'].includes(phase)) {
    renderWaiting();
    return;
  }
  const entering = matchSection.hidden;
  lobby.hidden = true;
  matchSection.hidden = false;
  race.hidden = false;
  document.documentElement.dataset.difficulty = match.difficulty;
  const { wins, scores, winner } = matchTotals(results, players.length);
  const currentRound = `${match.series}:${match.round}`;
  if (match.board && activeBoard !== match.board) {
    activeBoard = match.board;
    if (roundKey !== currentRound) {
      roundKey = currentRound;
      view.setBoard(activeBoard, { animateEntrance: true });
      pieceInput.replaceChildren(new Option('Select a block', ''), ...activeBoard.pieces.map(piece =>
        new Option(pieceLabel(piece.id), piece.id)));
      selectPiece(null);
    } else {
      view.updateBoard(activeBoard, hasEscaped(activeBoard) ? null : nextImpact);
    }
  }
  setText(byId('battle-round-title'), `${DIFFICULTIES[match.difficulty].label} · Round ${match.round + 1} of ${ROUND_COUNT}`);
  setText(byId('battle-par'), level ? `Par ${level.par}` : '');
  renderScoreboard(wins, scores);
  for (const [index, row] of resultRows.entries()) {
    const result = results[index];
    setText(row.cells[1], result ? playerName(result.winner) : index === match.round ? 'Current' : '—');
    setText(row.cells[2], result?.points ?? '—');
    row.dataset.result = result ? (result.winner == null ? 'draw' : result.winner === player ? 'win' : 'loss')
      : index === match.round ? 'current' : 'pending';
  }
  const now = Date.now();
  const result = results.at(-1);
  const decidedOnPoints = winner != null && wins.filter(count => count === wins[winner]).length > 1;
  const messages = {
    finding: 'Finding a puzzle that matches this difficulty…',
    round: match.board && hasEscaped(match.board) ? 'Checking your finish…'
      : now < match.startTime ? 'Round starts in three seconds.'
        : now >= match.deadline ? 'Waiting for the round result…' : 'Go. Slide the target cube through the exit.',
    result: result?.winner == null ? 'Time ran out. The round is a draw.'
      : `${result.winner === player ? 'You' : playerName(result.winner)} won the round.`,
    complete: winner == null ? 'Match drawn.' : `${winner === player ? 'You' : playerName(winner)} won ${decidedOnPoints ? 'on points' : 'the match'}.`,
  };
  setText(matchStatus, disconnected ? 'Connection lost. Reconnecting to the host…' : messages[phase]);
  if (['round', 'result'].includes(phase)) clock ??= setInterval(updateClock, 100);
  else stopClock();
  leave.textContent = phase === 'complete' ? 'Back to lobby' : 'Leave match';
  byId('battle-locate').disabled = !level;
  byId('battle-rematch').hidden = phase !== 'complete';
  rematchButton.disabled = disconnected || votes[player] || match.connectedCount < 2;
  rematchButton.textContent = votes[player] ? 'Rematch requested' : 'Rematch';
  const voteCount = players.filter((member, seat) => member.connected && votes[seat]).length;
  setText(byId('battle-rematch-status'), match.connectedCount < 2 ? 'Waiting for players to reconnect.'
    : voteCount ? `${voteCount} of ${match.connectedCount} online players ready.` : '');
  updateClock();
  refreshAxes();
  if (entering) {
    if (matchMedia('(max-width: 740px)').matches) {
      race.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    else byId('battle-round-title').focus({ preventScroll: true });
  }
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
difficultyInput.addEventListener('change', () => {
  rememberDifficulty(difficulty());
  showPreview();
});
byId('battle-quick').addEventListener('click', () => connect('quick'));
byId('battle-create').addEventListener('click', () => connect('create', newRoomCode()));
byId('battle-start').addEventListener('click', () => match?.startMatch());
byId('battle-cancel').addEventListener('click', () => resetLobby(match?.phase === 'lobby' ? '' : 'Matchmaking canceled.', { leaving: true }));
leave.addEventListener('click', () => resetLobby('', { leaving: true }));
rematchButton.addEventListener('click', () => match?.requestRematch());
byId('battle-locate').addEventListener('click', () => selectPiece(TARGET_ID, true));
async function copyInvite(link) {
  const code = session?.record?.code;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(link ? inviteLink(code) : code);
    lobbyStatus.textContent = link ? 'Invite link copied.' : 'Room code copied.';
  } catch {
    lobbyStatus.textContent = `Share room code ${code} with your players.`;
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

const invite = normalizeRoomCode(entry.get('room') ?? '');
const action = entry.get('action');
if (invite) {
  codeInput.value = invite;
  lobbyStatus.textContent = 'Join the room to accept this invitation.';
}
if (action) {
  entry.delete('action');
  history.replaceState(null, '', `/battle/${entry.size ? `?${entry}` : ''}`);
}
showPreview({ animateEntrance: true });
const saved = loadBattleSession();
if (saved && (!invite || invite === saved.code)) connect('resume', saved.code, saved);
else if (action === 'quick') connect('quick');
else if (action === 'create') connect('create', newRoomCode());
else if (action === 'join' && invite) connect('join', invite);
