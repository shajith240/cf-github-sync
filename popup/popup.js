const $ = (sel) => document.querySelector(sel);

const FIELDS = ['cfHandle', 'githubToken', 'githubOwner', 'githubRepo', 'lcUsername'];

// --- Helpers ---

function showInline(el, text, ok) {
  el.textContent = text;
  el.className = 'status-msg ' + (ok ? 'ok' : 'err');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => { el.textContent = ''; }, 4000);
}

function formatTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleString(undefined, {
    month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

// --- Load saved settings ---

function loadSettings() {
  chrome.storage.local.get(FIELDS, (data) => {
    for (const key of FIELDS) {
      if (data[key]) $('#' + key).value = data[key];
    }
  });
}

// --- Save settings ---

$('#settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const data = {};
  for (const key of FIELDS) {
    data[key] = $('#' + key).value.trim();
  }
  chrome.storage.local.set(data, () => {
    showInline($('#save-status'), 'Saved \u2713', true);
  });
});

// --- Test CF connection ---

$('#test-cf-btn').addEventListener('click', async () => {
  const statusEl = $('#test-cf-status');
  statusEl.textContent = '...';
  statusEl.className = 'status-msg';

  const handle = $('#cfHandle').value.trim();
  if (!handle) {
    showInline(statusEl, '\u2717 Enter a handle first', false);
    return;
  }

  try {
    const url = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=1`;
    const res = await fetch(url);
    const json = await res.json();

    if (json.status === 'OK') {
      showInline(statusEl, '\u2713 Handle found', true);
    } else {
      showInline(statusEl, '\u2717 Handle not found', false);
    }
  } catch {
    showInline(statusEl, '\u2717 Network error', false);
  }
});

// --- Test LC connection ---

$('#test-lc-btn').addEventListener('click', async () => {
  const statusEl = $('#test-lc-status');
  statusEl.textContent = '...';
  statusEl.className = 'status-msg';

  const username = $('#lcUsername').value.trim();
  if (!username) {
    showInline(statusEl, '\u2717 Enter a username first', false);
    return;
  }

  try {
    const resp = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query { matchedUser(username: "${username}") { username } }`
      })
    });
    const data = await resp.json();

    if (data?.data?.matchedUser) {
      showInline(statusEl, '\u2713 Username found', true);
    } else {
      showInline(statusEl, '\u2717 Not found', false);
    }
  } catch {
    showInline(statusEl, '\u2717 Network error', false);
  }
});

// --- Sync now ---

$('#sync-now-btn').addEventListener('click', () => {
  const statusEl = $('#sync-now-status');
  statusEl.textContent = 'Polling...';
  statusEl.className = 'status-msg';

  chrome.runtime.sendMessage({ type: 'MANUAL_POLL' }, (response) => {
    if (chrome.runtime.lastError) {
      console.error('[CF-Sync popup] sendMessage error:', chrome.runtime.lastError.message);
    }
    console.log('[CF-Sync popup] response:', response);
    setTimeout(() => {
      statusEl.textContent = '';
      renderStatus();
    }, 3000);
  });
});

// --- Status section ---

function renderStatus() {
  chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (data) => {
    if (!data) return;

    const today = new Date().toISOString().slice(0, 10);
    const count = data.lastPushDate === today ? (data.todayPushCount || 0) : 0;
    $('#today-push-count').textContent = count;

    const log = data.pushLog || [];
    const last = log.length ? log[log.length - 1] : null;
    $('#last-push-time').textContent = last ? formatTime(last.timestamp) : '—';

    const list = $('#push-log-list');
    list.innerHTML = '';

    if (log.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty-msg';
      li.textContent = 'No pushes yet.';
      list.appendChild(li);
      return;
    }

    const recent = log.slice(-5).reverse();
    for (const entry of recent) {
      const li = document.createElement('li');
      li.textContent = `${entry.message || entry.problem + ' (contest ' + entry.contestId + ')'} — ${formatTime(entry.timestamp)}`;
      list.appendChild(li);
    }
  });
}

// --- Clear log ---

$('#clear-log-btn').addEventListener('click', () => {
  chrome.storage.local.set({ pushLog: [], todayPushCount: 0, lastPushDate: '' }, () => {
    renderStatus();
  });
});

// --- Login status checks ---

async function checkLoginStatus() {
  const cfEl = $('#cf-login-status');
  const lcEl = $('#lc-login-status');

  // Check CF login
  try {
    const handle = $('#cfHandle').value.trim();
    if (!handle) {
      cfEl.textContent = 'no handle set';
      cfEl.className = 'status-msg err';
    } else {
      const resp = await fetch(
        `https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`,
        { credentials: 'include' }
      );
      const data = await resp.json();
      if (data.status === 'OK') {
        cfEl.textContent = 'logged in';
        cfEl.className = 'status-msg ok';
      } else {
        cfEl.textContent = 'not logged in';
        cfEl.className = 'status-msg err';
      }
    }
  } catch {
    cfEl.textContent = 'not logged in';
    cfEl.className = 'status-msg err';
  }

  // Check LC login
  try {
    const resp = await fetch('https://leetcode.com/graphql/', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'query { userStatus { isSignedIn username } }'
      })
    });
    const data = await resp.json();
    if (data?.data?.userStatus?.isSignedIn) {
      lcEl.textContent = 'logged in as ' + data.data.userStatus.username;
      lcEl.className = 'status-msg ok';
    } else {
      lcEl.textContent = 'not logged in';
      lcEl.className = 'status-msg err';
    }
  } catch {
    lcEl.textContent = 'not logged in';
    lcEl.className = 'status-msg err';
  }
}

// --- Init ---

loadSettings();
renderStatus();
setTimeout(checkLoginStatus, 500);
