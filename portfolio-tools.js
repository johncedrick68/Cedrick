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
      <div class="ask-thread" role="region" aria-label="Conversation" tabindex="0" hidden></div>
      <div class="ask-suggestions ask-followups" role="group" aria-label="Suggested follow-up questions" hidden></div>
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
const askFollowups = askDialog.querySelector('.ask-followups');
const askReset = askDialog.querySelector('[data-ask-reset]');
const askHistory = [];
const askedQuestions = new Set();
const followupsBySource = {
  'https://pasahero-uc.vercel.app/': ['What tools did John use to build PasaHERO?', 'What did John work on for PasaHERO?', 'How does PasaHERO compare commute routes?'],
  'https://quizziz-cedrick.vercel.app/': ['What does LTO Reviewer help learners practice?', 'What tools power LTO Reviewer?'],
  'https://1968-clothing.vercel.app/': ['What did John build for 1968 Clothing?'],
  '/experience': ['What kind of IT support has John done?'],
  '/practice': ['What networking tools does John use?'],
  '/credentials': ['Which networking credentials does John list?'],
  '/design': ['What kind of design work is in the archive?']
};
const generalFollowups = ['What other projects has John built?', 'What technical skills does John use?', 'Where can I find John’s résumé?'];

function showFollowups(sources) {
  const suggestions = [...new Set([...sources.flatMap(source => followupsBySource[source.href] || []), ...generalFollowups])]
    .filter(question => !askedQuestions.has(question.toLowerCase()))
    .slice(0, 3);
  askFollowups.replaceChildren(...suggestions.map(question => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = question;
    return button;
  }));
  askFollowups.hidden = !suggestions.length;
}

function showPortfolioLookup(askAnswer, question, notice) {
  const query = question.toLowerCase();
  const project = [
    [/\b(pasahero|pasa hero|jeepney|commute|commuting)\b/, 'pasahero'],
    [/\b(lto|driver|driving|quiz)\b/, 'ltoreviewer'],
    [/\b(1968|clothing|streetwear|storefront)\b/, 'clothing']
  ].find(([pattern]) => pattern.test(query));
  const message = document.createElement('p');
  message.textContent = notice || 'AI answers are temporarily unavailable.';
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
  askHistory.length = 0;
  askedQuestions.clear();
  askThread.replaceChildren();
  askThread.hidden = true;
  askFollowups.replaceChildren();
  askFollowups.hidden = true;
  askStatus.textContent = '';
  askPrompt.hidden = false;
  askReset.hidden = true;
}

async function readAskStream(response, draw) {
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error('Incomplete reply');
      pending += value;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.type === 'preview') draw(event.answer);
        if (event.type === 'done') return event;
        if (event.type === 'error') throw new Error('Reply failed');
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function answerQuestion(question) {
  question = question.trim();
  if (!question || askRequest) return;
  const request = new AbortController();
  askRequest = request;
  askSubmit.disabled = true;
  askQuestion.value = '';
  askQuestion.placeholder = 'Ask a follow-up';
  askedQuestions.add(question.toLowerCase());
  const fromSuggestion = document.activeElement?.closest('.ask-suggestions');
  askPrompt.hidden = true;
  askFollowups.hidden = true;
  askReset.hidden = false;
  askThread.hidden = false;
  if (fromSuggestion) askThread.focus({ preventScroll: true });
  const turn = document.createElement('article');
  turn.className = 'ask-turn';
  const label = document.createElement('h3');
  label.textContent = question;
  const askAnswer = document.createElement('div');
  askAnswer.className = 'ask-answer';
  const answer = document.createElement('p');
  answer.textContent = 'thinking…';
  askAnswer.append(answer);
  turn.append(label, askAnswer);
  askThread.append(turn);
  askThread.scrollTop = askThread.scrollHeight;
  askStatus.textContent = 'Thinking.';
  const thinkingStarted = performance.now();
  const draw = text => {
    const nearBottom = askThread.scrollHeight - askThread.scrollTop - askThread.clientHeight < 56;
    askAnswer.classList.remove('is-thinking');
    answer.textContent = text;
    askAnswer.classList.add('answer-ready');
    if (nearBottom) askThread.scrollTop = askThread.scrollHeight;
  };
  try {
    const response = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson, application/json' },
      body: JSON.stringify({ question, history: askHistory }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(22_000)])
    });
    const result = response.headers.get('Content-Type')?.includes('application/x-ndjson')
      ? await readAskStream(response, text => { if (askRequest === request) draw(text); })
      : await response.json();
    if (askRequest !== request) return;
    await new Promise(resolve => setTimeout(resolve, Math.max(0, 1150 - (performance.now() - thinkingStarted))));
    if (askRequest !== request) return;
    if (!response.ok) {
      showPortfolioLookup(askAnswer, question, result.error);
      askStatus.textContent = 'AI answer unavailable.';
      return;
    }
    draw(result.answer);
    if (result.sources.length) {
      askHistory.push({ question, answer: result.answer });
      if (askHistory.length > 3) askHistory.shift();
      const sources = document.createElement('ul');
      sources.className = 'ask-sources';
      sources.setAttribute('aria-label', 'Portfolio sources');
      result.sources.forEach(source => {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.className = 'text-link';
        link.href = source.href;
        link.textContent = source.label + ' →';
        link.addEventListener('click', () => askDialog.close());
        item.append(link);
        sources.append(item);
      });
      askAnswer.append(sources);
    }
    showFollowups(result.sources);
    const nearBottom = askThread.scrollHeight - askThread.scrollTop - askThread.clientHeight < 100;
    if (nearBottom) askThread.scrollTop = askThread.scrollHeight;
    askStatus.textContent = 'Answer received. ' + result.answer;
  } catch {
    if (askRequest === request) {
      askAnswer.classList.remove('is-thinking');
      showPortfolioLookup(askAnswer, question);
      askStatus.textContent = 'AI answer unavailable.';
    }
  } finally {
    if (askRequest === request) {
      askRequest = undefined;
      askSubmit.disabled = false;
    }
  }
}

askDialog.addEventListener('close', () => {
  if (askDialog.open) return;
  askRequest?.abort();
  askRequest = undefined;
  askSubmit.disabled = false;
});

askDialog.querySelector('form').addEventListener('submit', event => {
  event.preventDefault();
  answerQuestion(askQuestion.value);
});
askDialog.addEventListener('click', event => {
  const suggestion = event.target.closest('.ask-suggestions button');
  if (suggestion) answerQuestion(suggestion.textContent);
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
