const $ = (id) => document.getElementById(id);

const els = {
  loginScreen: $('login-screen'),
  loginForm: $('login-form'),
  password: $('password-input'),
  loginButton: $('login-button'),
  adminScreen: $('admin-screen'),
  createForm: $('create-form'),
  name: $('name-input'),
  uses: $('uses-input'),
  createButton: $('create-button'),
  created: $('created'),
  createdCode: $('created-code'),
  share: $('share-button'),
  copy: $('copy-code-button'),
  refresh: $('refresh-button'),
  logout: $('logout-button'),
  codes: $('codes'),
  message: $('message'),
};

let password = '';
let newCode = '';
let newUses = 0;

function remember(value) {
  try { sessionStorage.setItem('admin', value); } catch {}
}
function recall() {
  try { return sessionStorage.getItem('admin') || ''; } catch { return ''; }
}
function forget() {
  try { sessionStorage.removeItem('admin'); } catch {}
}

function showMessage(text, type = 'error') {
  els.message.textContent = text;
  els.message.className = `message ${type}`;
  els.message.hidden = false;
}

function clearMessage() {
  els.message.hidden = true;
}

async function call(body) {
  let response;
  try {
    response = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${password}` },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, data: { error: 'Could not reach the server.' } };
  }
  let data = {};
  try { data = await response.json(); } catch {}
  return { ok: response.ok, status: response.status, data };
}

function signOut() {
  password = '';
  forget();
  els.password.value = '';
  els.adminScreen.hidden = true;
  els.created.hidden = true;
  els.loginScreen.hidden = false;
}

// Build the list with DOM methods (textContent), never innerHTML.
function renderCodes(codes) {
  els.codes.replaceChildren();

  if (codes.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'subtitle';
    empty.textContent = 'No codes yet.';
    els.codes.append(empty);
    return;
  }

  for (const item of codes) {
    const row = document.createElement('div');
    row.className = 'code-row';

    const label = document.createElement('span');
    label.textContent = `${item.code} · ${item.uses} left`;

    const buttons = document.createElement('span');

    const add = document.createElement('button');
    add.type = 'button';
    add.textContent = '+1';
    add.addEventListener('click', () => changeUses(item.code, item.uses + 1));

    const revoke = document.createElement('button');
    revoke.type = 'button';
    revoke.textContent = 'Revoke';
    revoke.addEventListener('click', () => {
      if (confirm(`Set ${item.code} to 0 uses?`)) changeUses(item.code, 0);
    });

    buttons.append(add, revoke);
    row.append(label, buttons);
    els.codes.append(row);
  }
}

async function loadCodes() {
  const { ok, status, data } = await call({ action: 'list' });
  if (status === 401) {
    signOut();
    showMessage('Wrong password.');
    return false;
  }
  if (!ok) {
    showMessage(data.error || 'Could not load the codes.');
    return false;
  }
  renderCodes(data.codes);
  return true;
}

async function changeUses(code, uses) {
  clearMessage();
  const { ok, data } = await call({ action: 'set', code, uses });
  if (!ok) return showMessage(data.error || 'Could not update the code.');
  loadCodes();
}

els.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  password = els.password.value;
  if (!password) return;

  els.loginButton.disabled = true;
  const success = await loadCodes();
  els.loginButton.disabled = false;

  if (success) {
    remember(password);
    els.loginScreen.hidden = true;
    els.adminScreen.hidden = false;
  }
});

els.createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();

  els.createButton.disabled = true;
  const { ok, data } = await call({
    action: 'create',
    name: els.name.value,
    uses: Number(els.uses.value),
  });
  els.createButton.disabled = false;

  if (!ok) return showMessage(data.error || 'Could not create the code.');

  newCode = data.code;
  newUses = data.uses;
  els.createdCode.textContent = newCode;
  els.created.hidden = false;
  loadCodes();
});

function shareText() {
  const noun = newUses === 1 ? 'use' : 'uses';
  return `Your invite code for Recipe Extractor: ${newCode} (${newUses} ${noun}). Open ${location.origin} and enter it.`;
}

els.share.addEventListener('click', async () => {
  if (navigator.share) {
    try {
      await navigator.share({ text: shareText() });
    } catch {} // the user closed the share sheet
    return;
  }
  copyText(shareText());
});

els.copy.addEventListener('click', () => copyText(shareText()));

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showMessage('Copied. Paste it in a message.', 'info');
  } catch {
    showMessage('Could not copy automatically. Select the code and copy it by hand.');
  }
}

els.refresh.addEventListener('click', loadCodes);
els.logout.addEventListener('click', signOut);

(async function init() {
  const saved = recall();
  if (!saved) return;
  password = saved;
  if (await loadCodes()) {
    els.loginScreen.hidden = true;
    els.adminScreen.hidden = false;
  }
})();
