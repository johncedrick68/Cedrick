'use strict';

document.body.insertAdjacentHTML('beforeend', `
  <dialog class="command-dialog utility-dialog" id="ask-dialog" aria-label="Ask Anything">
    <div class="command-head">
      <div class="ask-actions">
        <button class="dialog-control" type="button" data-ask-reset hidden>New chat</button>
        <button class="dialog-control" type="button" data-utility-close aria-label="Close Ask Anything">Close <span aria-hidden="true">×</span></button>
      </div>
    </div>
    <div class="utility-body ask-body">
      <p class="ask-prompt">what do you want to ask?</p>
      <div class="ask-thread" role="region" aria-label="Conversation" tabindex="-1" hidden></div>
      <button class="dialog-control ask-skip" type="button" hidden>Skip to reply</button>
      <p class="ask-status" role="status"></p>
      <form class="ask-form">
        <input id="ask-question" aria-label="Your question" type="text" maxlength="220" placeholder="Type a question…" autocomplete="off" required autofocus>
        <button class="button button-primary" type="submit">Ask</button>
      </form>
    </div>
  </dialog>
  <dialog class="command-dialog utility-dialog" id="typing-dialog" aria-label="Typing Test">
    <div class="utility-body">
      <div class="typing-round">
        <div class="typing-metrics" aria-label="Typing metrics">
          <div><output aria-live="off" id="typing-wpm" for="typing-input">0</output><span class="micro-label">WPM</span></div>
          <div><output aria-live="off" id="typing-accuracy" for="typing-input">100%</output><span class="micro-label">ACC</span></div>
          <div><output aria-live="off" id="typing-time" for="typing-input">0.0 s</output><span class="micro-label">Time</span></div>
        </div>
        <div class="typing-surface">
          <p class="typing-passage" id="typing-passage"></p>
          <textarea id="typing-input" rows="1" aria-label="Type the passage" aria-describedby="typing-passage" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" autofocus></textarea>
        </div>
        <div class="typing-keyboard" aria-hidden="true"></div>
      </div>
      <div class="typing-actions">
        <button type="button" data-typing-restart><kbd>tab</kbd> restart</button>
        <button type="button" data-utility-close><kbd>esc</kbd> close</button>
      </div>
      <section id="typing-result" aria-label="Typing results" tabindex="-1" hidden>
        <strong id="score-wpm"></strong>
        <span class="micro-label">Words per minute</span>
        <div class="typing-metrics">
          <div><strong id="score-accuracy"></strong><span class="micro-label">Accuracy</span></div>
          <div><strong id="score-raw"></strong><span class="micro-label">Raw</span></div>
          <div><strong id="score-time"></strong><span class="micro-label">Time</span></div>
        </div>
        <p id="score-best"></p>
        <button type="button" data-typing-restart>↻ try again</button>
      </section>
    </div>
  </dialog>
`);

const askDialog = document.getElementById('ask-dialog');
const typingDialog = document.getElementById('typing-dialog');
const utilityDialogs = { ask: askDialog, typing: typingDialog };
let utilityOpener;

const askQuestion = document.getElementById('ask-question');
const askThread = askDialog.querySelector('.ask-thread');
const askStatus = askDialog.querySelector('.ask-status');
const askPrompt = askDialog.querySelector('.ask-prompt');
const askSkip = askDialog.querySelector('.ask-skip');
const askForm = askDialog.querySelector('.ask-form');
const askReset = askDialog.querySelector('[data-ask-reset]');
function showPortfolioLookup(askAnswer, question, notice) {
  const query = question.toLowerCase();
  const project = [
    [/\b(pasahero|pasa hero|jeepney|commute|commuting)\b/, 'pasahero'],
    [/\b(lto|driver|driving|quiz)\b/, 'ltoreviewer'],
    [/\b(1968|clothing|streetwear|storefront)\b/, 'clothing']
  ].find(([pattern]) => pattern.test(query));
  const message = document.createElement('p');
  message.textContent = notice || 'Replies are temporarily unavailable.';
  askAnswer.replaceChildren(message);
  if (project) {
    const study = CASE_STUDIES[project[1]];
    const fact = document.createElement('p');
    fact.textContent = 'From the portfolio: ' + study.summary;
    const link = document.createElement('a');
    link.className = 'text-link';
    link.href = '/projects';
    link.textContent = 'Browse projects →';
    askAnswer.append(fact, link);
  }
}

const askSubmit = askDialog.querySelector('.ask-form button[type="submit"]');
let askRequest;

function resetAsk() {
  askRequest?.abort();
  askRequest = undefined;
  askSubmit.disabled = false;
  askQuestion.value = '';
  askQuestion.placeholder = 'Type a question…';
  askThread.replaceChildren();
  askThread.hidden = true;
  askSkip.hidden = true;
  askForm.hidden = false;
  askSkip.onclick = null;
  askStatus.textContent = '';
  askPrompt.hidden = false;
  askReset.hidden = true;
}

function waitForAskBeat(milliseconds, signal) {
  if (signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    const timer = setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
}

const ASK_TIMING = Object.freeze({
  firstSlideDelay: 900,
  thinking: 2450,
  reading: 2820,
  connecting: 2800,
  wrapping: 2830,
  ready: 850,
  reducedMotion: 350
});

const STATUS_TIMING = Object.freeze({
  firstSlideDelay: 350,
  thinking: 1900,
  reading: 2450,
  connecting: 2200,
  wrapping: 2200,
  ready: 0,
  reducedMotion: ASK_TIMING.reducedMotion
});
const STATUS_TICK = 1000;
const requestedAskLoader = new URLSearchParams(location.search).get('ask-loader');
const askLoaderVariant = ['dots', 'orbs'].includes(requestedAskLoader) ? requestedAskLoader : 'status';

const THINKING_STATES = {
  thinking: { label: 'Thinking', dotOrder: (row, column) => (row * 17 + column * 11) % 25 },
  reading: { label: 'Reading', dotOrder: (row, column) => row * 5 + column },
  connecting: {
    label: 'Connecting',
    dotOrder: (row, column) => Math.round((Math.atan2(row - 2, column - 2) + Math.PI) * 12 / Math.PI)
  },
  wrapping: { label: 'Wrapping up', dotOrder: (row, column) => (row + column) * 3 },
  ready: { label: 'Ready' }
};

const STATUS_ICONS = {
  thinking: '✦',
  reading: '⌕',
  connecting: '≡',
  wrapping: '↗',
  ready: '✓'
};
const STATUS_DETAILS = {
  reading: 'Portfolio',
  connecting: 'Projects and practice'
};
const STATUS_LABELS = {
  connecting: 'Reviewing',
  wrapping: 'Preparing reply'
};

function createThinkingLoader({ state = 'thinking', variant = 'dots' } = {}) {
  const element = document.createElement('div');
  element.className = 'thinking-loader';
  element.dataset.variant = variant;
  element.setAttribute('role', 'status');
  const status = document.createElement('span');
  status.className = 'thinking-loader-status';
  const visual = document.createElement('span');
  visual.className = 'thinking-loader-content';
  visual.setAttribute('aria-hidden', 'true');
  const icon = document.createElement('span');
  icon.className = 'thinking-loader-icon';
  const dots = Array.from({ length: variant === 'dots' ? 25 : variant === 'orbs' ? 3 : 0 },
    () => document.createElement('span'));
  if (variant !== 'status') {
    icon.classList.add(variant === 'dots' ? 'thinking-loader-grid' : 'thinking-loader-orbs');
    icon.append(...dots);
  }
  const check = document.createElement('span');
  check.className = 'thinking-loader-check';
  check.textContent = STATUS_ICONS.ready;
  const label = document.createElement('span');
  label.className = 'thinking-loader-label';
  const detail = document.createElement('span');
  detail.className = 'thinking-loader-detail';
  const time = document.createElement('span');
  time.className = 'thinking-loader-time';
  visual.append(icon);
  if (variant !== 'status') visual.append(check);
  visual.append(label);
  if (variant === 'status') visual.append(detail, time);
  element.append(status, visual);
  let elapsed = 0;

  function setElapsed(seconds) {
    elapsed = seconds;
    time.textContent = element.dataset.state === 'ready' ? '' : seconds + 's';
  }

  function setState(nextState) {
    const { label: copy, dotOrder } = THINKING_STATES[nextState];
    const settled = Boolean(element.dataset.state);
    if (variant === 'dots' && dotOrder) {
      dots.forEach((dot, index) => {
        dot.style.setProperty('--dot-order', dotOrder(Math.floor(index / 5), index % 5));
      });
    }
    element.dataset.state = nextState;
    if (variant === 'status') {
      const caption = nextState === 'ready' ? 'Ready in ' + elapsed + 's' : STATUS_LABELS[nextState] || copy;
      const line = document.createElement('span');
      line.className = 'thinking-status-reveal';
      line.textContent = caption;
      label.replaceChildren(line);
      icon.textContent = STATUS_ICONS[nextState];
      detail.textContent = STATUS_DETAILS[nextState] || '';
      status.textContent = caption;
      setElapsed(elapsed);
      return;
    }
    status.textContent = copy;
    if (variant === 'orbs') {
      label.textContent = copy;
      return;
    }
    label.replaceChildren(...Array.from(copy, (character, index) => {
      const letter = document.createElement('span');
      letter.textContent = character;
      letter.style.setProperty('--letter-index', index);
      if (settled) letter.className = 'thinking-loader-letter';
      return letter;
    }));
  }

  setState(state);
  return { element, setState, setElapsed };
}

async function playAskSlides(loader, present, signal, timing) {
  if (reducedMotion.matches) {
    await waitForAskBeat(timing.reducedMotion, signal);
    return;
  }

  await waitForAskBeat(timing.firstSlideDelay, signal);
  if (signal.aborted) return;
  present('I work across web development, IT support, and visual design.');

  await waitForAskBeat(timing.thinking - timing.firstSlideDelay, signal);
  if (signal.aborted) return;
  loader.setState('reading');

  await waitForAskBeat(timing.reading, signal);
  if (signal.aborted) return;
  loader.setState('connecting');
  present('The portfolio brings together projects, technical practice, and design work.');

  await waitForAskBeat(timing.connecting, signal);
  if (signal.aborted) return;
  loader.setState('wrapping');
  await waitForAskBeat(timing.wrapping, signal);
}

async function answerQuestion(question) {
  question = question.trim();
  if (!question || askRequest) return;
  const request = new AbortController();
  const presentation = new AbortController();
  const slideSignal = AbortSignal.any([request.signal, presentation.signal]);
  askRequest = request;
  askSubmit.disabled = true;
  askQuestion.value = '';
  askQuestion.placeholder = 'Ask another question';
  askStatus.textContent = '';
  askPrompt.hidden = true;
  askReset.hidden = false;
  askThread.hidden = false;
  askSkip.hidden = reducedMotion.matches;
  askSkip.onclick = () => presentation.abort();

  const turn = document.createElement('article');
  turn.className = 'ask-turn';
  const label = document.createElement('h3');
  label.textContent = question;
  const askAnswer = document.createElement('div');
  askAnswer.className = 'ask-answer';
  const loader = createThinkingLoader({ variant: askLoaderVariant });
  const timing = askLoaderVariant === 'status' ? STATUS_TIMING : ASK_TIMING;
  const startedAt = performance.now();
  const updateElapsed = () => loader.setElapsed(Math.round((performance.now() - startedAt) / STATUS_TICK));
  let elapsedTimer;
  if (askLoaderVariant === 'status') {
    updateElapsed();
    elapsedTimer = setInterval(updateElapsed, STATUS_TICK);
    slideSignal.addEventListener('abort', () => clearInterval(elapsedTimer), { once: true });
  }
  const slide = document.createElement('div');
  slide.className = 'ask-slide';
  askAnswer.append(loader.element, slide);
  turn.append(label, askAnswer);
  askThread.replaceChildren(turn);
  askThread.focus({ preventScroll: true });
  askForm.hidden = true;

  function present(text) {
    const line = document.createElement('p');
    line.textContent = text;
    line.className = 'answer-ready';
    slide.replaceChildren(line);
    askThread.scrollTop = 0;
    askStatus.textContent = text;
  }

  try {
    const [result] = await Promise.all([
      fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ question }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(12_000)])
      }).then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Replies are temporarily unavailable.');
        return body;
      }),
      playAskSlides(loader, present, slideSignal, timing)
    ]);
    if (askRequest !== request) return;
    if (askLoaderVariant === 'status') updateElapsed();
    clearInterval(elapsedTimer);
    loader.setState('ready');
    if (!reducedMotion.matches && timing.ready) await waitForAskBeat(timing.ready, slideSignal);
    if (askRequest === request) present(result.answer);
  } catch (error) {
    if (askRequest === request) {
      showPortfolioLookup(askAnswer, question, error.message);
      askStatus.textContent = 'Reply unavailable.';
    }
  } finally {
    presentation.abort();
    if (askRequest === request) {
      const moveFocus = document.activeElement === askSkip;
      askRequest = undefined;
      askSubmit.disabled = false;
      askForm.hidden = false;
      askSkip.hidden = true;
      askSkip.onclick = null;
      if (moveFocus) askThread.focus({ preventScroll: true });
    }
  }
}

askDialog.addEventListener('close', () => {
  if (!askDialog.open) resetAsk();
});

askForm.addEventListener('submit', event => {
  event.preventDefault();
  answerQuestion(askQuestion.value);
});
askReset.addEventListener('click', () => {
  resetAsk();
  askQuestion.focus();
  askStatus.textContent = 'New chat started.';
});

const typingWords = ('group new might without long great person through make first stand for than any would just one house during tell while world hand ' +
  'city street morning sky river place open light build plan home work day after before over under move find still next same above time ' +
  'when here there what about from back water where near away right left walk green night map small way people every learn start road ' +
  'other only more come high around write think could again line play sound number change look keep part down between into each last').split(' ');
let sessionBest = null;
let passage = '';
let passageCharacters = [];
const typingPassage = document.getElementById('typing-passage');
const typingInput = document.getElementById('typing-input');
const wpmOutput = document.getElementById('typing-wpm');
const accuracyOutput = document.getElementById('typing-accuracy');
const timeOutput = document.getElementById('typing-time');
const typingResult = document.getElementById('typing-result');
const typingKeyboard = typingDialog.querySelector('.typing-keyboard');
const guideKeys = new Map();
for (const keys of ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', ' ']) {
  const row = document.createElement('div');
  row.className = 'typing-keyboard-row';
  for (const character of keys) {
    const key = document.createElement('kbd');
    key.textContent = character === ' ' ? 'Space' : character;
    if (character === ' ') key.className = 'typing-space';
    guideKeys.set(character, key);
    row.append(key);
  }
  typingKeyboard.append(row);
}

function updateKeyboard() {
  const next = passage[typingInput.value.length]?.toLowerCase();
  guideKeys.forEach((key, character) => key.toggleAttribute('data-next', character === next));
}

let typingStart = null;
let typingTimer;

function loadTypingPassage() {
  const words = typingWords.slice();
  const previousFirst = passage.split(' ')[0];
  const selected = [];
  while (selected.length < 25) {
    const [word] = words.splice(Math.floor(Math.random() * words.length), 1);
    if (selected.length || word !== previousFirst) selected.push(word);
  }
  passage = selected.join(' ');
  passageCharacters = [...passage].map(character => {
    const span = document.createElement('span');
    span.textContent = character;
    return span;
  });
  typingPassage.replaceChildren(...passageCharacters);
  typingInput.maxLength = passage.length;
}

let cursorCharacter;
let previousText = '';
let correctCharacters = 0;

function updateTypingCursor() {
  const next = passageCharacters[typingInput.selectionEnd];
  if (next === cursorCharacter) return;
  cursorCharacter?.removeAttribute('data-cursor');
  next?.setAttribute('data-cursor', '');
  cursorCharacter = next;
}

function updateTypingMetrics() {
  const text = typingInput.value;
  const elapsed = typingStart === null ? 0 : (performance.now() - typingStart) / 1000;
  if (text !== previousText) {
    for (let index = 0; index < Math.max(text.length, previousText.length); index++) {
      if (text[index] === previousText[index]) continue;
      const match = text[index] === passage[index];
      correctCharacters += Number(match) - Number(previousText[index] === passage[index]);
      const span = passageCharacters[index];
      span.classList.toggle('typed-correct', match);
      span.classList.toggle('typed-error', index < text.length && !match);
    }
    previousText = text;
  }
  wpmOutput.value = Math.round((correctCharacters / 5) * 60 / Math.max(elapsed, 1));
  accuracyOutput.value = `${text.length ? Math.round(correctCharacters / text.length * 100) : 100}%`;
  timeOutput.value = elapsed ? elapsed.toFixed(1) + ' s' : '0 s';
  return { elapsed, wpm: Number(wpmOutput.value) };
}

function restartTyping() {
  clearInterval(typingTimer);
  typingStart = null;
  typingInput.value = '';
  typingInput.readOnly = false;
  typingResult.hidden = true;
  typingDialog.querySelector('.typing-round').hidden = false;
  previousText = '';
  correctCharacters = 0;
  loadTypingPassage();
  updateTypingMetrics();
  updateTypingCursor();
  updateKeyboard();
}

typingInput.addEventListener('input', () => {
  if (typingStart === null && typingInput.value) {
    typingStart = performance.now();
    typingTimer = setInterval(updateTypingMetrics, 250);
  }
  const score = updateTypingMetrics();
  updateTypingCursor();
  updateKeyboard();
  if (typingInput.value.length !== passage.length) return;
  clearInterval(typingTimer);
  typingInput.readOnly = true;
  const raw = Math.round(passage.length * 12 / Math.max(score.elapsed, 1));
  document.getElementById('score-wpm').textContent = score.wpm;
  document.getElementById('score-accuracy').textContent = accuracyOutput.value;
  document.getElementById('score-raw').textContent = raw;
  document.getElementById('score-time').textContent = timeOutput.value;
  const improved = sessionBest !== null && score.wpm > sessionBest;
  sessionBest = Math.max(sessionBest ?? 0, score.wpm);
  document.getElementById('score-best').textContent =
    (improved ? 'new session best' : 'session best') + ' · ' + sessionBest + ' wpm';
  typingDialog.querySelector('.typing-round').hidden = true;
  typingResult.hidden = false;
  typingResult.focus();
});

typingInput.addEventListener('beforeinput', event => {
  if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') event.preventDefault();
});
typingInput.addEventListener('selectionchange', updateTypingCursor);

for (const event of ['paste', 'drop']) {
  typingInput.addEventListener(event, input => input.preventDefault());
}

typingDialog.addEventListener('click', event => {
  if (!event.target.closest('[data-typing-restart]')) return;
  restartTyping();
  typingInput.focus();
});
typingDialog.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.target !== typingInput && event.target !== typingResult) return;
  event.preventDefault();
  if (!event.repeat) {
    restartTyping();
    typingInput.focus();
  }
});
typingDialog.addEventListener('close', () => clearInterval(typingTimer));

function openUtility(key, opener) {
  const dialog = utilityDialogs[key];
  if (dialog.open || document.querySelector('dialog[open]:not(#mobile-menu)')) return;
  utilityOpener = menu.open ? menuToggle : opener;
  closeMenu();
  if (key === 'typing') restartTyping();
  else resetAsk();
  dialog.showModal();
}

document.querySelectorAll('[data-utility-open]').forEach(button => {
  button.addEventListener('click', () => openUtility(button.dataset.utilityOpen, button));
});
Object.values(utilityDialogs).forEach(dialog => {
  dialog.querySelector('[data-utility-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (utilityOpener?.getClientRects().length) utilityOpener.focus({ preventScroll: true });
  });
});

document.addEventListener('keydown', event => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
  const key = { k: 'ask', j: 'typing' }[event.key.toLowerCase()];
  if (!key || document.querySelector('dialog[open]:not(#mobile-menu)')) return;
  event.preventDefault();
  openUtility(key, document.activeElement);
});
