'use strict';

document.body.insertAdjacentHTML('beforeend', `
  <dialog class="command-dialog utility-dialog" id="community-dialog" aria-labelledby="community-title">
    <div class="command-head">
      <h2 id="community-title">Community chat</h2>
      <button class="dialog-control" type="button" data-community-close aria-label="Close community chat">Close <span aria-hidden="true">×</span></button>
    </div>
    <div class="utility-body community-body">
      <p class="community-description">A public guest room. Use a display name and keep personal details out of messages.</p>
      <p class="community-status" role="status"></p>
      <form class="community-name">
        <label for="community-display-name">Display name</label>
        <input id="community-display-name" autocomplete="nickname" required maxlength="28" placeholder="Your display name" autofocus>
        <button type="submit" class="button button-primary">Join</button>
      </form>
      <div class="community-room" hidden>
        <ol class="community-messages" aria-label="Recent messages" tabindex="0"></ol>
        <form class="community-compose">
          <label for="community-message">Message</label>
          <input id="community-message" autocomplete="off" required maxlength="300" placeholder="Write a message">
          <button type="submit" class="button button-primary">Send</button>
        </form>
      </div>
    </div>
  </dialog>
`);

const communityDialog = document.getElementById('community-dialog');
const presenceLabels = document.querySelectorAll('[data-presence-count]');
const communityStatus = communityDialog.querySelector('.community-status');
const nameForm = communityDialog.querySelector('.community-name');
const composer = communityDialog.querySelector('.community-compose');
const communityMessages = communityDialog.querySelector('.community-messages');
const communityRoom = communityDialog.querySelector('.community-room');
const displayName = document.getElementById('community-display-name');
const messageField = document.getElementById('community-message');
let communityOpener;
let joinedName = '';
let presenceBusy = false;
let refreshBusy = false;
let messageTimer;
let messageSignature = '';
let presenceDelay = 30_000;
let presenceTimer;

async function communityRequest(action, fields = {}) {
  const response = await fetch('/api/community', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...fields }),
    signal: AbortSignal.timeout(7500)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Community is currently offline.');
  return result;
}

async function refreshPresence() {
  clearTimeout(presenceTimer);
  if (document.hidden || presenceBusy) return;
  presenceBusy = true;
  try {
    const { count } = await communityRequest('presence');
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('Unexpected count');
    presenceLabels.forEach(label => {
      label.textContent = `${count} ${count === 1 ? 'person' : 'people'} viewing now`;
      label.dataset.online = '';
    });
    presenceDelay = 30_000;
  } catch {
    presenceLabels.forEach(label => {
      label.textContent = 'Live count unavailable';
      delete label.dataset.online;
    });
    presenceDelay = Math.min(presenceDelay * 2, 120_000);
  } finally {
    presenceBusy = false;
    if (!document.hidden) presenceTimer = setTimeout(refreshPresence, presenceDelay);
  }
}

function renderCommunityMessages(messages) {
  const signature = messages.map(item => item.id).join(',');
  if (signature === messageSignature && communityMessages.childElementCount) return;
  const nearBottom = communityMessages.scrollHeight - communityMessages.scrollTop - communityMessages.clientHeight < 48;
  messageSignature = signature;
  const entries = messages.map(item => {
    const row = document.createElement('li');
    const author = document.createElement('strong');
    const text = document.createElement('p');
    const time = document.createElement('time');
    author.textContent = item.author;
    text.textContent = item.text;
    time.dateTime = item.at;
    time.textContent = new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    row.append(author, time, text);
    return row;
  });
  if (!entries.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No recent messages.';
    entries.push(empty);
  }
  communityMessages.replaceChildren(...entries);
  if (nearBottom) communityMessages.scrollTop = communityMessages.scrollHeight;
}

async function refreshMessages() {
  if (refreshBusy || !communityDialog.open || !joinedName || document.hidden) return;
  refreshBusy = true;
  try {
    const { messages } = await communityRequest('read');
    renderCommunityMessages(messages);
  } catch (error) {
    communityStatus.textContent = error.message === 'Failed to fetch' ? 'Could not connect to chat.' : error.message;
  } finally {
    refreshBusy = false;
  }
}

function openCommunity(opener) {
  if (communityDialog.open || document.querySelector('dialog[open]:not(#command-dialog, #mobile-menu)')) return;
  communityOpener = menu.open ? menuToggle : commandDialog.open ? commandOpener : opener;
  closeCommand();
  closeMenu();
  communityStatus.textContent = '';
  nameForm.hidden = Boolean(joinedName);
  communityRoom.hidden = !joinedName;
  communityDialog.showModal();
  if (joinedName) {
    messageField.focus();
    refreshMessages();
  }
  messageTimer = setInterval(refreshMessages, 5000);
}

document.querySelectorAll('[data-community-open]').forEach(button => {
  button.addEventListener('click', () => openCommunity(button));
});

nameForm.addEventListener('submit', async event => {
  event.preventDefault();
  const name = displayName.value.trim();
  if (!name) return;
  const join = nameForm.querySelector('button');
  join.disabled = true;
  communityStatus.textContent = '';
  try {
    const { messages } = await communityRequest('read');
    if (!communityDialog.open) return;
    joinedName = name;
    nameForm.hidden = true;
    communityRoom.hidden = false;
    renderCommunityMessages(messages);
    messageField.focus();
  } catch (error) {
    communityStatus.textContent = error.message === 'Failed to fetch' ? 'Could not connect to chat.' : error.message;
  } finally {
    join.disabled = false;
  }
});

composer.addEventListener('submit', async event => {
  event.preventDefault();
  const text = messageField.value.trim();
  if (!text) return;
  const send = composer.querySelector('button');
  send.disabled = true;
  communityStatus.textContent = '';
  try {
    await communityRequest('post', { name: joinedName, message: text });
    if (messageField.value.trim() === text) messageField.value = '';
    await refreshMessages();
  } catch (error) {
    communityStatus.textContent = error.message === 'Failed to fetch' ? 'Could not connect to chat.' : error.message;
  } finally {
    send.disabled = false;
  }
});

communityDialog.querySelector('[data-community-close]').addEventListener('click', () => communityDialog.close());
communityDialog.addEventListener('close', () => {
  clearInterval(messageTimer);
  if (communityOpener?.getClientRects().length) communityOpener.focus({ preventScroll: true });
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    refreshPresence();
    refreshMessages();
  } else {
    clearTimeout(presenceTimer);
  }
});
refreshPresence();
