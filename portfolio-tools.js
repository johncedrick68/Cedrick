'use strict';

document.body.insertAdjacentHTML('beforeend', `
  <dialog class="command-dialog utility-dialog" id="ask-dialog" aria-label="Ask Anything">
    <div class="command-head">
      <div class="ask-actions">
        <button class="dialog-control" type="button" data-ask-reset hidden>New chat</button>
        <button class="dialog-control" type="button" data-utility-close aria-label="Close Ask Anything"><span class="ask-close-label">Close</span> <span aria-hidden="true">×</span></button>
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
  delete askDialog.dataset.replied;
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
  thinking: 2300,
  analyzing: 2600,
  goodQuestion: 2200,
  savingTokens: 3000,
  stageExit: 180,
  reducedMotion: 350
});
const requestedAskLoader = new URLSearchParams(location.search).get('ask-loader');
const askLoaderVariant = ['dots', 'orbs'].includes(requestedAskLoader) ? requestedAskLoader : 'status';

const THINKING_STATES = {
  thinking: { label: 'thinking…', dotOrder: (row, column) => (row * 17 + column * 11) % 25 },
  analyzing: { label: 'analyzing…', dotOrder: (row, column) => row * 5 + column }
};

function TextGenerateEffect({ words, className, filter = true, duration = 0.5, animate = true }) {
  const text = document.createElement('span');
  text.className = className ? 'text-generate ' + className : 'text-generate';
  if (!animate) {
    text.textContent = words;
    return text;
  }

  text.style.setProperty('--generate-duration', (duration || 1) + 's');
  if (!filter) text.style.setProperty('--generate-blur', '0px');
  let wordIndex = 0;
  for (const word of words.split(/(\s+)/)) {
    if (!word) continue;
    if (/^\s+$/.test(word)) {
      text.append(word);
      continue;
    }
    const part = document.createElement('span');
    part.className = 'text-generate-word';
    part.style.setProperty('--word-index', wordIndex++);
    part.textContent = word;
    text.append(part);
  }
  return text;
}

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
  const label = document.createElement('span');
  label.className = 'thinking-loader-label';
  visual.append(icon, label);
  element.append(status, visual);

  function setState(nextState) {
    const { label: copy, dotOrder } = THINKING_STATES[nextState];
    if (variant === 'dots') {
      dots.forEach((dot, index) => {
        dot.style.setProperty('--dot-order', dotOrder(Math.floor(index / 5), index % 5));
      });
    }
    element.dataset.state = nextState;
    status.textContent = copy;
    if (variant === 'status') {
      if (nextState === 'thinking') {
        const star = document.createElement('span');
        star.className = 'thinking-star';
        star.textContent = '✦';
        icon.replaceChildren(star);
      } else {
        const bars = document.createElement('span');
        bars.className = 'analyzing-bars';
        bars.append(...Array.from({ length: 3 }, () => document.createElement('span')));
        icon.replaceChildren(bars);
      }
    }
    label.replaceChildren(TextGenerateEffect({ words: copy }));
  }

  setState(state);
  return { element, setState };
}

function fadeAskStage(stage, signal) {
  stage.classList.add('ask-stage-leaving');
  return waitForAskBeat(ASK_TIMING.stageExit, signal);
}

async function playAskLoading(loader, signal) {
  const reduce = reducedMotion.matches;
  await waitForAskBeat(reduce ? ASK_TIMING.reducedMotion : ASK_TIMING.thinking, signal);
  if (reduce || signal.aborted) return;
  await fadeAskStage(loader.element, signal);
  if (signal.aborted) return;
  loader.setState('analyzing');
  loader.element.classList.remove('ask-stage-leaving');
  await waitForAskBeat(ASK_TIMING.analyzing, signal);
}

async function answerQuestion(question) {
  question = question.trim();
  if (!question || askRequest) return;
  const request = new AbortController();
  const presentation = new AbortController();
  const slideSignal = AbortSignal.any([request.signal, presentation.signal]);
  askRequest = request;
  delete askDialog.dataset.replied;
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
  askAnswer.style.setProperty('--ask-stage-exit', ASK_TIMING.stageExit + 'ms');
  const loader = createThinkingLoader({ variant: askLoaderVariant });
  askAnswer.append(loader.element);
  turn.append(label, askAnswer);
  askThread.replaceChildren(turn);
  askThread.focus({ preventScroll: true });
  askForm.hidden = true;

  function present(text) {
    const line = document.createElement('p');
    line.append(TextGenerateEffect({ words: text, animate: !slideSignal.aborted }));
    askAnswer.replaceChildren(line);
    askThread.scrollTop = 0;
    askStatus.textContent = text;
    return line;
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
      playAskLoading(loader, slideSignal)
    ]);
    if (askRequest !== request) return;
    if (!reducedMotion.matches && !slideSignal.aborted) {
      await fadeAskStage(loader.element, slideSignal);
      const beats = [
        ['Good question.', ASK_TIMING.goodQuestion],
        ['I’m saving my tokens.', ASK_TIMING.savingTokens]
      ];
      for (const [text, hold] of beats) {
        if (slideSignal.aborted) break;
        const line = present(text);
        await waitForAskBeat(hold, slideSignal);
        if (!slideSignal.aborted) await fadeAskStage(line, slideSignal);
      }
    }
    if (askRequest === request) present(result.answer);
  } catch (error) {
    if (askRequest === request) {
      showPortfolioLookup(askAnswer, question, error.message);
      askStatus.textContent = 'Reply unavailable.';
    }
  } finally {
    presentation.abort();
    if (askRequest === request) {
      const moveFocus = [askSkip, askReset].includes(document.activeElement);
      askDialog.dataset.replied = '';
      askReset.hidden = true;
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
const typingRound = typingDialog.querySelector('.typing-round');
const TYPING_STATS_INTERVAL = 250;
const TYPING_KEY_RELEASE_MS = 135;
const typingKeyboard = typingDialog.querySelector('.typing-keyboard');
const compactTypingKeyboard = window.matchMedia('(max-width: 480px), (hover: none) and (pointer: coarse)');
const guideKeys = new Map();
const keyPressAnimations = new WeakMap();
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
let nextGuideKey;
let previousText = '';
let correctCharacters = 0;

function updateTypingCursor() {
  const next = passageCharacters[typingInput.selectionEnd];
  if (next === cursorCharacter) return;
  cursorCharacter?.removeAttribute('data-cursor');
  next?.setAttribute('data-cursor', '');
  cursorCharacter = next;

  const guideKey = guideKeys.get(passage[typingInput.selectionEnd]);
  if (guideKey === nextGuideKey) return;
  nextGuideKey?.removeAttribute('data-next');
  guideKey?.setAttribute('data-next', '');
  nextGuideKey = guideKey;
}

function updateTypedCharacters(text) {
  const sharedPrefix = text.startsWith(previousText) || previousText.startsWith(text)
    ? Math.min(text.length, previousText.length)
    : 0;
  const changedEnd = Math.min(passage.length, Math.max(text.length, previousText.length));
  for (let index = sharedPrefix; index < changedEnd; index++) {
    if (text[index] === previousText[index]) continue;
    const match = text[index] === passage[index];
    correctCharacters += Number(match) - Number(previousText[index] === passage[index]);
    const span = passageCharacters[index];
    span.classList.toggle('typed-correct', match);
    span.classList.toggle('typed-error', index < text.length && !match);
  }
  previousText = text;
}

function updateTypingMetrics() {
  const elapsed = typingStart === null ? 0 : (performance.now() - typingStart) / 1000;
  const wpm = Math.round((correctCharacters / 5) * 60 / Math.max(elapsed, 1));
  const accuracy = previousText.length ? Math.round(correctCharacters / previousText.length * 100) : 100;
  const time = elapsed ? elapsed.toFixed(1) + ' s' : '0 s';
  if (wpmOutput.value !== String(wpm)) wpmOutput.value = String(wpm);
  if (accuracyOutput.value !== accuracy + '%') accuracyOutput.value = accuracy + '%';
  if (timeOutput.value !== time) timeOutput.value = time;
  return { elapsed, wpm };
}

function restartTyping() {
  clearInterval(typingTimer);
  typingStart = null;
  typingInput.value = '';
  typingInput.readOnly = false;
  typingResult.hidden = true;
  typingRound.hidden = false;
  previousText = '';
  correctCharacters = 0;
  loadTypingPassage();
  updateTypingMetrics();
  updateTypingCursor();
}

function handleTypingInput(event) {
  if (typingInput.readOnly) return;
  if (typingStart === null && typingInput.value) {
    typingStart = performance.now();
    typingTimer = setInterval(updateTypingMetrics, TYPING_STATS_INTERVAL);
  }
  updateTypedCharacters(typingInput.value);
  updateTypingCursor();
  if (event.isComposing || typingInput.value.length < passage.length) return;

  clearInterval(typingTimer);
  const score = updateTypingMetrics();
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
  typingRound.hidden = true;
  typingResult.hidden = false;
  typingResult.focus({ preventScroll: true });
}

typingInput.addEventListener('input', handleTypingInput);
typingInput.addEventListener('compositionend', handleTypingInput);
typingInput.addEventListener('keydown', event => {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
      compactTypingKeyboard.matches || reducedMotion.matches) return;

  const key = guideKeys.get(event.key.toLowerCase());
  if (!key?.animate) return;

  keyPressAnimations.get(key)?.cancel();
  const animation = key.animate([
    { transform: 'translateY(2px) scale(.96)', offset: 0 },
    { transform: 'translateY(2px) scale(.96)', offset: .22 },
    { transform: 'none' },
  ], { duration: TYPING_KEY_RELEASE_MS, easing: 'ease-out' });
  keyPressAnimations.set(key, animation);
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
