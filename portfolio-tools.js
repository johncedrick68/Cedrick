'use strict';

document.body.insertAdjacentHTML('beforeend', `
  <dialog class="command-dialog utility-dialog" id="ask-dialog" aria-labelledby="ask-title">
    <div class="command-head">
      <h2 id="ask-title">Ask Anything</h2>
      <div class="ask-actions">
        <button class="dialog-control" type="button" data-ask-reset hidden>New chat</button>
        <button class="dialog-control" type="button" data-utility-close aria-label="Close Ask Anything">Close <span aria-hidden="true">×</span></button>
      </div>
    </div>
    <div class="utility-body ask-body">
      <p class="ask-prompt">Ask about my work</p>
      <div class="ask-thread" role="region" aria-label="Conversation" tabindex="0" hidden></div>
      <div class="ask-suggestions ask-followups" role="group" aria-label="Suggested follow-up questions" hidden></div>
      <p class="ask-status" role="status"></p>
      <form class="ask-form">
        <input id="ask-question" aria-label="Your question" type="text" maxlength="220" placeholder="Type a question…" autocomplete="off" required autofocus>
        <button class="button button-primary" type="submit">Ask</button>
      </form>
      <div class="ask-suggestions" role="group" aria-label="Suggested questions">
        <button type="button">What does PasaHERO do?</button>
        <button type="button">What tools does John use?</button>
        <button type="button">How can I get in touch?</button>
      </div>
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
      <div class="typing-surface">
        <p class="typing-passage" id="typing-passage"></p>
        <textarea id="typing-input" rows="1" aria-label="Type the passage" aria-describedby="typing-passage" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" autofocus></textarea>
      </div>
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
const askThread = askDialog.querySelector('.ask-thread');
const askStatus = askDialog.querySelector('.ask-status');
const askPrompt = askDialog.querySelector('.ask-prompt');
const askSuggestions = askDialog.querySelector('.ask-suggestions');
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
const generalFollowups = ['What other projects has John built?', 'What technical skills does John use?', 'How can I get in touch?'];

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
  askSuggestions.hidden = false;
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
  askSuggestions.hidden = true;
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
  answer.textContent = 'Looking through the portfolio…';
  askAnswer.append(answer);
  turn.append(label, askAnswer);
  askThread.append(turn);
  askThread.scrollTop = askThread.scrollHeight;
  askStatus.textContent = 'Preparing an answer.';
  const draw = text => {
    const nearBottom = askThread.scrollHeight - askThread.scrollTop - askThread.clientHeight < 56;
    answer.textContent = text;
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

const typingPassages = [
  'Good tools make everyday routes easier to understand. A clear map, useful landmarks, and a little local knowledge can help someone get where they need to go.',
  'The first jeepney was already rounding the corner when we reached the stop. We checked the route sign and waited for the next one to arrive.',
  'A trail of rainwater ran along the pavement. By the time the shop opened, the sun had returned and the street was busy again.',
  'Before replacing a cable, check both ends and note where it connects. A small label can save time when several wires look exactly alike.',
  'Kai drew three boxes on the whiteboard and asked the team to describe what belonged in each one. The discussion made the next step clear.',
  'The bakery put its fresh bread near the window. People passing by could see the trays and smell the rolls before they reached the door.',
  'A useful map gives visitors something familiar to look for. A bridge, a market, or a school can be easier to remember than a street name.',
  'We tested the checkout on an older phone with a slow connection. That simple exercise showed us where a shorter page would help.'
];
let remainingPassages = [...typingPassages];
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
  if (!remainingPassages.length) remainingPassages = [...typingPassages];
  const choices = remainingPassages.filter(text => text !== passage);
  passage = choices[Math.floor(Math.random() * choices.length)];
  remainingPassages.splice(remainingPassages.indexOf(passage), 1);
  passageCharacters = [...passage].map(character => {
    const span = document.createElement('span');
    span.textContent = character;
    return span;
  });
  typingPassage.replaceChildren(...passageCharacters);
  typingInput.maxLength = passage.length;
}

function updateTypingCursor() {
  const position = typingInput.selectionEnd;
  passageCharacters.forEach((span, index) => span.toggleAttribute('data-cursor', index === position));
}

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
  updateTypingMetrics();
  updateTypingCursor();
  updateKeyboard();
  if (typingInput.value.length !== passage.length) return;
  clearInterval(typingTimer);
  typingInput.readOnly = true;
  typingResult.textContent = `Finished at ${wpmOutput.value} WPM with ${accuracyOutput.value} accuracy.`;
});

typingInput.addEventListener('beforeinput', event => {
  if (event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph') event.preventDefault();
});
typingInput.addEventListener('selectionchange', updateTypingCursor);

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
  if (!key || document.querySelector('dialog[open]:not(#command-dialog, #mobile-menu)')) return;
  event.preventDefault();
  openUtility(key, document.activeElement);
});
