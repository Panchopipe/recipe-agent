const $ = (id) => document.getElementById(id);

const els = {
  codeScreen: $('code-screen'),
  codeForm: $('code-form'),
  codeInput: $('code-input'),
  codeButton: $('code-button'),
  recipeScreen: $('recipe-screen'),
  usesLeft: $('uses-left'),
  changeCode: $('change-code'),
  tabUrl: $('tab-url'),
  tabText: $('tab-text'),
  panelUrl: $('panel-url'),
  panelText: $('panel-text'),
  recipeForm: $('recipe-form'),
  urlInput: $('url-input'),
  transcriptInput: $('transcript-input'),
  language: $('language-select'),
  recipeButton: $('recipe-button'),
  message: $('message'),
  result: $('result'),
  output: $('recipe-output'),
  copy: $('copy-button'),
  download: $('download-button'),
};

let code = '';
let mode = 'url'; // 'url' or 'text'
let recipeText = '';

// Remembered settings (may be unavailable in private windows)
function store(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
function load(key) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}
function forget(key) {
  try { localStorage.removeItem(key); } catch {}
}

function showMessage(text, type = 'error') {
  els.message.textContent = text;
  els.message.className = `message ${type}`;
  els.message.hidden = false;
}

function clearMessage() {
  els.message.hidden = true;
  els.message.textContent = '';
}

function friendlyError(status, serverMessage) {
  switch (status) {
    case 404: return 'That invite code was not found. Please check it and try again.';
    case 403: return 'This invite code has no uses left.';
    case 429: return 'Too many attempts. Please try again in an hour.';
    case 503: return serverMessage || 'The service is busy right now. Please try again later.';
    default: return serverMessage || 'Something went wrong. Please try again.';
  }
}

async function postJson(path, body) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, data: { error: 'Could not reach the server. Check your connection.' } };
  }
  let data = {};
  try { data = await response.json(); } catch {}
  return { ok: response.ok, status: response.status, data };
}

function showUses(n) {
  els.usesLeft.textContent = `${n} ${n === 1 ? 'use' : 'uses'} left`;
}

function showRecipeScreen(usesLeft) {
  showUses(usesLeft);
  els.codeScreen.hidden = true;
  els.recipeScreen.hidden = false;
}

function showCodeScreen() {
  els.recipeScreen.hidden = true;
  els.result.hidden = true;
  els.codeScreen.hidden = false;
  clearMessage();
  els.codeInput.focus();
}

function setMode(next) {
  mode = next;
  const isUrl = next === 'url';
  els.tabUrl.classList.toggle('active', isUrl);
  els.tabText.classList.toggle('active', !isUrl);
  els.tabUrl.setAttribute('aria-selected', String(isUrl));
  els.tabText.setAttribute('aria-selected', String(!isUrl));
  els.panelUrl.hidden = !isUrl;
  els.panelText.hidden = isUrl;
}

// Check a code with the server (does not use up a use)
async function checkCode(candidate) {
  const { ok, status, data } = await postJson('/api/redeem', { code: candidate });
  if (ok && data.valid) return { usesLeft: data.usesLeft };
  return { error: friendlyError(status, status === 400 ? 'That code does not look right.' : data.error), status };
}

els.codeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  const candidate = els.codeInput.value.trim();
  if (!candidate) return;

  els.codeButton.disabled = true;
  const result = await checkCode(candidate);
  els.codeButton.disabled = false;

  if (result.error) {
    showMessage(result.error);
    return;
  }
  code = candidate;
  store('code', code);
  showRecipeScreen(result.usesLeft);
});

els.changeCode.addEventListener('click', () => {
  forget('code');
  code = '';
  els.codeInput.value = '';
  showCodeScreen();
});

els.tabUrl.addEventListener('click', () => setMode('url'));
els.tabText.addEventListener('click', () => setMode('text'));

els.language.addEventListener('change', () => store('language', els.language.value));

els.recipeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  els.result.hidden = true;

  const body = { code, language: els.language.value };
  if (mode === 'url') {
    const url = els.urlInput.value.trim();
    if (!url) return showMessage('Please enter a YouTube link.');
    body.url = url;
  } else {
    const transcript = els.transcriptInput.value.trim();
    if (!transcript) return showMessage('Please paste a transcript.');
    body.transcript = transcript;
  }

  els.recipeButton.disabled = true;
  els.recipeButton.textContent = 'Working… this can take up to a minute';

  const { ok, status, data } = await postJson('/api/recipe', body);

  els.recipeButton.disabled = false;
  els.recipeButton.textContent = 'Get recipe';

  if (!ok) {
    showMessage(friendlyError(status, data.error));
    // A used-up or unknown code means the user should enter another one.
    if (status === 403 || status === 404) {
      showUses(0);
    }
    return;
  }

  recipeText = data.recipe;
  els.output.textContent = recipeText;
  els.result.hidden = false;
  showUses(data.usesLeft);
  els.result.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

els.copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(recipeText);
    showMessage('Recipe copied to the clipboard.', 'info');
  } catch {
    showMessage('Could not copy automatically. Select the text and copy it manually.');
  }
});

els.download.addEventListener('click', () => {
  const firstLine = recipeText.split('\n').find((line) => line.trim()) || 'recipe';
  const name = firstLine
    .replace(/^#+\s*/, '')
    .replace(/[\\/:*?"<>|]/g, '')
    .trim()
    .slice(0, 60) || 'recipe';

  const blob = new Blob([recipeText], { type: 'text/markdown;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name}.md`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
});

// Startup: restore language and, if a code was saved, validate it again.
(async function init() {
  const savedLanguage = load('language');
  if (savedLanguage && [...els.language.options].some((o) => o.value === savedLanguage)) {
    els.language.value = savedLanguage;
  }

  const savedCode = load('code');
  if (!savedCode) return;

  const result = await checkCode(savedCode);
  if (result.error) {
    forget('code');
    return;
  }
  code = savedCode;
  showRecipeScreen(result.usesLeft);
})();
