'use strict';

document.body.insertAdjacentHTML('beforeend', `
  <dialog class="command-dialog utility-dialog" id="ask-dialog" aria-labelledby="ask-title">
    <div class="command-head">
      <h2 id="ask-title">Ask Anything</h2>
      <button class="dialog-control" type="button" data-utility-close aria-label="Close Ask Anything">Close <span aria-hidden="true">×</span></button>
    </div>
    <div class="utility-body">
      <p class="ask-prompt">What would you like to know?</p>
      <p class="utility-intro">Ask about projects, skills, or how to get in touch. AI answers use this portfolio as their source.</p>
      <form class="ask-form">
        <label class="micro-label" for="ask-question">Your question</label>
        <input id="ask-question" type="text" maxlength="220" placeholder="Type a question about the portfolio" required autofocus>
        <button class="button button-primary" type="submit">Ask</button>
      </form>
      <div class="ask-suggestions" aria-label="Suggested questions">
        <button type="button">What does PasaHERO do?</button>
        <button type="button">What tools does John use?</button>
        <button type="button">How can I get in touch?</button>
      </div>
      <div class="ask-answer" role="status" aria-atomic="true"></div>
      <p class="ask-privacy">Your question is sent to an AI service. Leave out private information.</p>
    </div>
  </dialog>
  <dialog class="command-dialog utility-dialog" id="typing-dialog" aria-labelledby="typing-title">
    <div class="command-head">
      <h2 id="typing-title">Typing Test</h2>
      <button class="dialog-control" type="button" data-utility-close aria-label="Close typing test">Close <span aria-hidden="true">×</span></button>
    </div>
    <div class="utility-body">
      <div class="typing-metrics" aria-label="Typing metrics">
        <div><output aria-live="off" id="typing-wpm" for="typing-input">0</output><span class="micro-label">WPM</span></div>
        <div><output aria-live="off" id="typing-accuracy" for="typing-input">100%</output><span class="micro-label">Accuracy</span></div>
        <div><output aria-live="off" id="typing-time" for="typing-input">0.0 s</output><span class="micro-label">Time</span></div>
      </div>
      <p class="typing-passage" id="typing-passage"></p>
      <label class="micro-label" for="typing-input">Type the passage</label>
      <textarea id="typing-input" rows="3" placeholder="Timer starts when you type" aria-describedby="typing-passage" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" autofocus></textarea>
      <div class="typing-keyboard" aria-hidden="true"></div>
      <div class="typing-actions">
        <button class="dialog-control" type="button" data-typing-restart>Restart</button>
        <p role="status" id="typing-result"></p>
      </div>
    </div>
  </dialog>
`);

const askDialog = document.getElementById('ask-dialog');
const typingDialog = document.getElementById('typing-dialog');
const utilityDialogs = { ask: askDialog, typing: typingDialog };
let utilityOpener;

const askQuestion = document.getElementById('ask-question');
const askAnswer = askDialog.querySelector('.ask-answer');

function showPortfolioLookup(question, notice) {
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

async function answerQuestion(question) {
  if (!question.trim()) return;
  askRequest?.abort();
  const request = new AbortController();
  askRequest = request;
  askSubmit.disabled = true;
  askAnswer.textContent = 'Looking through the portfolio…';
  try {
    const response = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(22_000)])
    });
    const result = await response.json();
    if (askRequest !== request) return;
    if (!response.ok) {
      showPortfolioLookup(question, result.error);
      return;
    }
    const answer = document.createElement('p');
    answer.textContent = result.answer;
    askAnswer.replaceChildren(answer);
    if (result.sources.length) {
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
  } catch {
    if (askRequest === request) showPortfolioLookup(question);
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
askDialog.querySelectorAll('.ask-suggestions button').forEach(button => {
  button.addEventListener('click', () => {
    askQuestion.value = button.textContent;
    answerQuestion(askQuestion.value);
  });
});

const passage = 'Good tools make everyday routes easier to understand. A clear map, useful landmarks, and a little local knowledge can help someone get where they need to go.';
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

const passageCharacters = [...passage].map(character => {
  const span = document.createElement('span');
  span.textContent = character;
  return span;
});
typingPassage.replaceChildren(...passageCharacters);
typingInput.maxLength = passage.length;

function updateTypingMetrics() {
  const text = typingInput.value;
  const elapsed = typingStart === null ? 0 : (performance.now() - typingStart) / 1000;
  let correct = 0;
  passageCharacters.forEach((span, index) => {
    const entered = index < text.length;
    const match = entered && text[index] === passage[index];
    if (match) correct++;
    span.classList.toggle('typed-correct', match);
    span.classList.toggle('typed-error', entered && !match);
  });
  wpmOutput.value = Math.round((correct / 5) * 60 / Math.max(elapsed, 1));
  accuracyOutput.value = `${text.length ? Math.round(correct / text.length * 100) : 100}%`;
  timeOutput.value = `${elapsed.toFixed(1)} s`;
}

function restartTyping() {
  clearInterval(typingTimer);
  typingStart = null;
  typingInput.value = '';
  typingInput.readOnly = false;
  typingResult.textContent = '';
  updateTypingMetrics();
  updateKeyboard();
}

typingInput.addEventListener('input', () => {
  if (typingStart === null && typingInput.value) {
    typingStart = performance.now();
    typingTimer = setInterval(updateTypingMetrics, 250);
  }
  updateTypingMetrics();
  updateKeyboard();
  if (typingInput.value.length !== passage.length) return;
  clearInterval(typingTimer);
  typingInput.readOnly = true;
  typingResult.textContent = `Finished at ${wpmOutput.value} WPM with ${accuracyOutput.value} accuracy.`;
});

for (const event of ['paste', 'drop']) {
  typingInput.addEventListener(event, input => input.preventDefault());
}

typingDialog.querySelector('[data-typing-restart]').addEventListener('click', () => {
  restartTyping();
  typingInput.focus();
});
typingDialog.addEventListener('close', () => clearInterval(typingTimer));

function openUtility(key, opener) {
  const dialog = utilityDialogs[key];
  if (dialog.open || document.querySelector('dialog[open]:not(#command-dialog, #mobile-menu)')) return;
  utilityOpener = menu.open ? menuToggle : commandDialog.open ? commandOpener : opener;
  closeCommand();
  closeMenu();
  if (key === 'typing') restartTyping();
  else {
    askQuestion.value = '';
    askAnswer.replaceChildren();
  }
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
  if (!key || document.querySelector('dialog[open]:not(#command-dialog, #mobile-menu)')) return;
  event.preventDefault();
  openUtility(key, document.activeElement);
});
