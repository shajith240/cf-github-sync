console.log('[CF-Sync] service worker script loaded');

const MAX_ERROR_LOG = 20;

// --- Helpers ---

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 60);
}

function detectExt(programmingLanguage) {
  const lang = (programmingLanguage || '').toLowerCase();
  if (lang.includes('c++') || lang.includes('cpp'))                          return 'cpp';
  if (lang.includes('java'))                                                  return 'java';
  if (lang.includes('python') || lang.includes('pypy'))                       return 'py';
  if (lang.includes('javascript') || lang.includes('node'))                   return 'js';
  if (lang.includes('kotlin'))                                                return 'kt';
  if (lang.includes('rust'))                                                  return 'rs';
  if (lang.includes('go'))                                                    return 'go';
  if (lang.includes('c#') || lang.includes('csharp') || lang.includes('mono')) return 'cs';
  return 'txt';
}

function cleanLatexExpr(expr) {
  expr = expr.trim();
  expr = expr.replace(/\\le/g, "≤").replace(/\\leq/g, "≤");
  expr = expr.replace(/\\ge/g, "≥").replace(/\\geq/g, "≥");
  expr = expr.replace(/\\neq/g, "≠").replace(/\\ne/g, "≠");
  expr = expr.replace(/\\cdot/g, "·").replace(/\\times/g, "×");
  expr = expr.replace(/\\ldots/g, "...").replace(/\\dots/g, "...");
  expr = expr.replace(/\\infty/g, "∞");
  expr = expr.replace(/\\sqrt\{([^}]+)\}/g, "√($1)");
  expr = expr.replace(/\{([^}]+)\}\^([^{}\s]+)/g, "($1)^$2");
  expr = expr.replace(/\^{([^}]+)}/g, "^($1)");
  expr = expr.replace(/_{([^}]+)}/g, "_($1)");
  expr = expr.replace(/\^(\w)/g, "^$1");
  expr = expr.replace(/_(\w)/g, "_$1");
  expr = expr.replace(/\\left[\(\[]/g, "(").replace(/\\right[\)\]]/g, ")");
  expr = expr.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "($1)/($2)");
  expr = expr.replace(/\\[a-zA-Z]+/g, "");
  expr = expr.replace(/[{}]/g, "");
  return expr.trim();
}

function cleanMathLatex(text) {
  text = text.replace(/\$\$([^$]+)\$\$/g, (_, inner) => cleanLatexExpr(inner));
  text = text.replace(/\$([^$]+)\$/g, (_, inner) => cleanLatexExpr(inner));
  text = text.replace(/\\\(([^)]+)\\\)/g, (_, inner) => cleanLatexExpr(inner));
  return text;
}

function stripHTML(html) {
  html = html.replace(/<\/p>/gi, "\n");
  html = html.replace(/<br\s*\/?>/gi, "\n");
  html = html.replace(/<\/div>/gi, "\n");
  html = html.replace(/<li>/gi, "\n• ");
  html = html.replace(/<[^>]+>/g, " ");
  html = html.replace(/&gt;/g, ">").replace(/&lt;/g, "<");
  html = html.replace(/&amp;/g, "&").replace(/&nbsp;/g, " ");
  html = html.replace(/&ge;/g, "≥").replace(/&le;/g, "≤");
  html = html.replace(/&#8805;/g, "≥").replace(/&#8804;/g, "≤");
  html = cleanMathLatex(html);
  const lines = html.split("\n").map(l => l.replace(/\s+/g, ' ').trim());
  const cleaned = [];
  let blankCount = 0;
  for (const line of lines) {
    if (line === "") { blankCount++; if (blankCount <= 1) cleaned.push(""); }
    else { blankCount = 0; cleaned.push(line); }
  }
  return cleaned.join("\n").trim();
}

function formatCommentSection(prefix, text) {
  return text.split("\n").map(line => `${prefix} ${line}`).join("\n");
}

function commentLine(ext) {
  return ext === 'py' ? '#' : ' *';
}

function buildCommentHeader(ext, info) {
  const prefix = commentLine(ext);
  const lines = [];
  const isPy = ext === 'py';

  if (!isPy) lines.push('/*');
  lines.push(`${prefix} Problem: ${info.title}`);
  lines.push(`${prefix} Contest: ${info.contestId}/${info.problemIndex} | Link: https://codeforces.com/contest/${info.contestId}/problem/${info.problemIndex}`);
  if (info.timeLimit || info.memoryLimit) {
    const parts = [];
    if (info.timeLimit) parts.push(`Time Limit: ${info.timeLimit}`);
    if (info.memoryLimit) parts.push(`Memory Limit: ${info.memoryLimit}`);
    lines.push(`${prefix} ${parts.join('  |  ')}`);
  }

  if (info.problemBody) {
    lines.push(`${prefix}`);
    lines.push(`${prefix} ── Problem ──────────────────────────────────────────────`);
    lines.push(formatCommentSection(prefix, info.problemBody));
  }

  if (info.inputSpec) {
    lines.push(`${prefix}`);
    lines.push(`${prefix} ── Input ────────────────────────────────────────────────`);
    lines.push(formatCommentSection(prefix, info.inputSpec));
  }
  if (info.outputSpec) {
    lines.push(`${prefix}`);
    lines.push(`${prefix} ── Output ───────────────────────────────────────────────`);
    lines.push(formatCommentSection(prefix, info.outputSpec));
  }
  if (info.sampleInput) {
    lines.push(`${prefix}`);
    lines.push(`${prefix} ── Example Input ────────────────────────────────────────`);
    lines.push(formatCommentSection(prefix, info.sampleInput));
  }
  if (info.sampleOutput) {
    lines.push(`${prefix}`);
    lines.push(`${prefix} ── Example Output ───────────────────────────────────────`);
    lines.push(formatCommentSection(prefix, info.sampleOutput));
  }
  if (info.notes) {
    lines.push(`${prefix}`);
    lines.push(`${prefix} ── Notes ────────────────────────────────────────────────`);
    lines.push(formatCommentSection(prefix, info.notes));
  }

  if (!isPy) {
    lines.push(`${prefix}`);
    lines.push(' */');
  }
  return lines.join('\n');
}

function extractBlock(html, className) {
  const marker = `class="${className}"`;
  const idx = html.indexOf(marker);
  if (idx === -1) return '';
  const start = html.lastIndexOf('<', idx);
  if (start === -1) return '';
  let depth = 0;
  let i = start;
  while (i < html.length) {
    const isTag = html[i] === '<';
    if (isTag) {
      const rest = html.substring(i);
      if (rest.startsWith('</')) {
        depth--;
        if (depth === 0) {
          const closeEnd = html.indexOf('>', i);
          return html.substring(start, closeEnd + 1);
        }
      } else if (rest[1] !== '!' &&
        !rest.startsWith('<br') && !rest.startsWith('<hr') &&
        !rest.startsWith('<img') && !rest.startsWith('<input')) {
        if (!rest.match(/^<[^>]*\/\s*>/)) {
          depth++;
        }
      }
    }
    i++;
  }
  return html.substring(start);
}

function removeBlock(html, className) {
  const block = extractBlock(html, className);
  if (!block) return html;
  return html.replace(block, '');
}

function extractProblemBody(html) {
  let ps = extractBlock(html, 'problem-statement');
  if (!ps) return '';
  ps = removeBlock(ps, 'header');
  ps = removeBlock(ps, 'input-specification');
  ps = removeBlock(ps, 'output-specification');
  ps = removeBlock(ps, 'sample-tests');
  ps = removeBlock(ps, 'note');
  return stripHTML(ps);
}

async function fetchProblemStatement(contestId, problemIndex) {
  const url = `https://codeforces.com/contest/${contestId}/problem/${problemIndex}`;
  const res = await fetch(url);
  const html = await res.text();

  const info = {
    title: '',
    contestId: contestId,
    problemIndex: problemIndex,
    timeLimit: '',
    memoryLimit: '',
    problemBody: '',
    inputSpec: '',
    outputSpec: '',
    sampleInput: '',
    sampleOutput: '',
    notes: ''
  };

  const titleMatch = html.match(/class="title"[^>]*>\s*([^<]+)/);
  if (titleMatch) info.title = titleMatch[1].trim();

  const timeLimitMatch = html.match(/class="time-limit"[^>]*>([\s\S]*?)<\/div>/);
  if (timeLimitMatch) info.timeLimit = stripHTML(timeLimitMatch[1]).replace(/^time limit per test\s*/i, '');

  const memLimitMatch = html.match(/class="memory-limit"[^>]*>([\s\S]*?)<\/div>/);
  if (memLimitMatch) info.memoryLimit = stripHTML(memLimitMatch[1]).replace(/^memory limit per test\s*/i, '');

  info.problemBody = extractProblemBody(html);

  const inputBlock = extractBlock(html, 'input-specification');
  if (inputBlock) info.inputSpec = stripHTML(inputBlock).replace(/^Input\s*/i, '');

  const outputBlock = extractBlock(html, 'output-specification');
  if (outputBlock) info.outputSpec = stripHTML(outputBlock).replace(/^Output\s*/i, '');

  const sampleBlock = extractBlock(html, 'sample-tests');
  if (sampleBlock) {
    const inputs = [];
    const outputs = [];
    const inputMatches = sampleBlock.match(/class="input"[\s\S]*?<pre[^>]*>([\s\S]*?)<\/pre>/g) || [];
    const outputMatches = sampleBlock.match(/class="output"[\s\S]*?<pre[^>]*>([\s\S]*?)<\/pre>/g) || [];
    for (const m of inputMatches) {
      const inner = m.match(/<pre[^>]*>([\s\S]*?)<\/pre>/);
      if (inner) inputs.push(stripHTML(inner[1]));
    }
    for (const m of outputMatches) {
      const inner = m.match(/<pre[^>]*>([\s\S]*?)<\/pre>/);
      if (inner) outputs.push(stripHTML(inner[1]));
    }
    info.sampleInput = inputs.join(' | ');
    info.sampleOutput = outputs.join(' | ');
  }

  const noteBlock = extractBlock(html, 'note');
  if (noteBlock) info.notes = stripHTML(noteBlock).replace(/^Note\s*/i, '');

  return info;
}

// --- Part A: Alarm setup + v2 migration ---

chrome.runtime.onInstalled.addListener(() => {
  console.log('[CF-Sync] onInstalled fired');
  chrome.alarms.create('cf-poll', { periodInMinutes: 5 });

  chrome.storage.local.get(
    ['seenSubmissions', 'pushLog', 'errorLog', 'todayPushCount', 'lastPushDate', 'v2migrated'],
    (data) => {
      const updates = {};

      // v2 migration: clear seenSubmissions so everything re-pushes with new format
      if (!data.v2migrated) {
        console.log('[CF-Sync] v2 migration — clearing seenSubmissions for re-push');
        updates.seenSubmissions = [];
        updates.v2migrated = true;
      }

      if (!data.seenSubmissions && !updates.seenSubmissions) updates.seenSubmissions = [];
      if (!data.pushLog) updates.pushLog = [];
      if (!data.errorLog) updates.errorLog = [];
      if (data.todayPushCount === undefined) updates.todayPushCount = 0;
      if (!data.lastPushDate) updates.lastPushDate = '';

      if (Object.keys(updates).length > 0) {
        chrome.storage.local.set(updates);
      }
    }
  );
});

chrome.alarms.onAlarm.addListener((alarm) => {
  console.log('[CF-Sync] alarm fired:', alarm.name);
  if (alarm.name === 'cf-poll') {
    pollCF();
  }
});

// --- Part B: pollCF ---

async function pollCF() {
  console.log('[CF-Sync] pollCF() started');
  try {
    const data = await storageGet(['cfHandle', 'seenSubmissions', 'backoffUntil']);
    console.log('[CF-Sync] storage read — cfHandle:', data.cfHandle ? 'SET' : 'EMPTY');

    const handle = (data.cfHandle || '').trim();
    if (!handle) {
      console.log('[CF-Sync] pollCF() aborted — no handle configured');
      return;
    }

    if (data.backoffUntil && Date.now() < data.backoffUntil) {
      console.log('[CF-Sync] pollCF() aborted — in backoff period');
      return;
    }

    const url = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=20`;
    console.log('[CF-Sync] fetching CF API...');
    const res = await fetch(url);
    console.log('[CF-Sync] CF API status:', res.status);

    if (res.status === 503) {
      await chrome.storage.local.set({ backoffUntil: Date.now() + 60000 });
      await appendError('CF API returned 503 — backing off 60s');
      return;
    }

    const json = await res.json();
    if (json.status !== 'OK') {
      await appendError(`CF API error: ${json.comment || 'unknown'}`);
      return;
    }

    const accepted = json.result.filter((s) => s.verdict === 'OK');
    const seen = new Set(data.seenSubmissions || []);
    console.log('[CF-Sync] found', accepted.length, 'AC submissions,', seen.size, 'already seen');

    for (const sub of accepted) {
      if (!seen.has(String(sub.id))) {
        console.log('[CF-Sync] processing new submission:', sub.id);
        await processSubmission(sub);
      }
    }

    console.log('[CF-Sync] pollCF() finished');
  } catch (err) {
    console.error('[CF-Sync] pollCF error:', err.message, err.stack);
    await appendError(err.message);
  }
}

// --- Part C: processSubmission ---

async function processSubmission(sub) {
  try {
    const contestId = sub.contestId;
    const problemIndex = sub.problem.index;
    const problemName = sub.problem.name || problemIndex;
    const subId = sub.id;

    const ext = detectExt(sub.programmingLanguage);
    console.log('[CF-Sync] processSubmission:', subId, '— lang:', sub.programmingLanguage, '→', ext);

    // Fetch source code
    const pageUrl = `https://codeforces.com/contest/${contestId}/submission/${subId}`;
    const res = await fetch(pageUrl);
    console.log('[CF-Sync] submission page status:', res.status);
    const html = await res.text();

    const sourceCode = extractSource(html);
    if (sourceCode === null) {
      console.error('[CF-Sync] source extraction failed for submission', subId);
      await appendError(`Source not found for submission ${subId}`);
      return;
    }

    // Fetch problem statement (non-blocking — fallback on failure)
    let commentHeader;
    try {
      const info = await fetchProblemStatement(contestId, problemIndex);
      if (!info.title) info.title = problemName;
      commentHeader = buildCommentHeader(ext, info);
    } catch (err) {
      console.error('[CF-Sync] problem statement fetch failed:', err.message);
      commentHeader = buildCommentHeader(ext, {
        title: problemName,
        contestId: contestId,
        problemIndex: problemIndex
      });
    }

    const fullContent = commentHeader + '\n\n' + sourceCode;

    const slug = slugify(problemName);
    console.log('[CF-Sync] source extracted, length:', sourceCode.length, '— pushing to GitHub as', slug + '.' + ext);
    await pushToGitHub(sub, ext, slug, fullContent);
  } catch (err) {
    console.error('[CF-Sync] processSubmission error:', err.message, err.stack);
    await appendError(err.message);
  }
}

// --- HTML source extraction (regex — no DOM in service workers) ---

function extractSource(html) {
  const match = html.match(/<pre\s[^>]*id=["']program-source-text["'][^>]*>([\s\S]*?)<\/pre>/);
  if (!match) return null;
  return decodeHTMLEntities(match[1]);
}

function decodeHTMLEntities(str) {
  const entities = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#x27;': "'",
    '&nbsp;': ' '
  };
  return str.replace(/&(?:amp|lt|gt|quot|#39|#x27|nbsp);/g, (m) => entities[m] || m);
}

// --- GitHub push ---

function sanitizeError(msg) {
  return String(msg).replace(/token\s+\S+/gi, 'token [REDACTED]')
                     .replace(/ghp_\S+/g, '[REDACTED]')
                     .replace(/github_pat_\S+/g, '[REDACTED]');
}

function ghHeaders(token) {
  return {
    'Authorization': `token ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'cf-github-sync'
  };
}

async function pushToGitHub(sub, ext, slug, fileContent) {
  const contestId = sub.contestId;
  const problemIndex = sub.problem.index;
  const subId = sub.id;

  try {
    const creds = await storageGet(['githubToken', 'githubOwner', 'githubRepo']);
    const token = (creds.githubToken || '').trim();
    const owner = (creds.githubOwner || '').trim();
    const repo = (creds.githubRepo || '').trim();

    if (!token || !owner || !repo) {
      console.error('[CF-Sync] GitHub credentials not configured');
      await appendError('GitHub credentials not configured');
      return;
    }

    // IST date from submission timestamp
    const offsetMs = (5 * 60 + 30) * 60 * 1000;
    const ist = new Date(sub.creationTimeSeconds * 1000 + offsetMs);
    const year  = ist.getUTCFullYear();
    const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
    const date  = String(ist.getUTCDate()).padStart(2, '0');

    const headers = ghHeaders(token);
    const basePath = `${year}/${month}/${date}/${slug}.${ext}`;
    const baseApiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${basePath}`;

    // Check for collision — if file already exists, append submission ID
    let filePath = basePath;
    let sha;
    console.log('[CF-Sync] GitHub GET (collision check):', basePath);
    try {
      sha = await fetchFileSHA(baseApiUrl, headers);
    } catch (err) {
      console.error('[CF-Sync] GitHub GET error:', sanitizeError(err.message));
      await appendError(sanitizeError(err.message));
      throw err;
    }

    let apiUrl;
    if (sha) {
      // File exists at base path — use name with submission ID
      filePath = `${year}/${month}/${date}/${slug}-${subId}.${ext}`;
      apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
      console.log('[CF-Sync] collision detected, using:', filePath);
      // Get SHA for the new path (in case it also exists — update scenario)
      try {
        sha = await fetchFileSHA(apiUrl, headers);
      } catch (err) {
        console.error('[CF-Sync] GitHub GET error:', sanitizeError(err.message));
        await appendError(sanitizeError(err.message));
        throw err;
      }
    } else {
      apiUrl = baseApiUrl;
    }

    console.log('[CF-Sync] existing SHA:', sha ? 'yes (update)' : 'none (new file)');

    // Encode content (unicode-safe)
    const encoded = btoa(unescape(encodeURIComponent(fileContent)));

    // Build PUT body
    const body = {
      message: `[CF] ${problemIndex} from contest ${contestId} — AC`,
      content: encoded
    };
    if (sha) body.sha = sha;

    // PUT
    console.log('[CF-Sync] GitHub PUT:', filePath);
    let putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(body)
    });
    console.log('[CF-Sync] GitHub PUT status:', putRes.status);

    // Retry once on 409 conflict
    if (putRes.status === 409) {
      console.log('[CF-Sync] 409 conflict — retrying with fresh SHA...');
      try {
        const freshSHA = await fetchFileSHA(apiUrl, headers);
        if (freshSHA) body.sha = freshSHA;
      } catch (err) {
        console.error('[CF-Sync] GitHub GET retry error:', sanitizeError(err.message));
        await appendError(sanitizeError(err.message));
        throw err;
      }

      putRes = await fetch(apiUrl, {
        method: 'PUT',
        headers,
        body: JSON.stringify(body)
      });
      console.log('[CF-Sync] GitHub PUT retry status:', putRes.status);

      if (putRes.status !== 200 && putRes.status !== 201) {
        const msg = `GitHub PUT retry failed: ${putRes.status}`;
        console.error('[CF-Sync]', msg);
        await appendError(msg);
        throw new Error(msg);
      }
    } else if (putRes.status !== 200 && putRes.status !== 201) {
      const msg = `GitHub PUT failed: ${putRes.status}`;
      console.error('[CF-Sync]', msg);
      await appendError(msg);
      throw new Error(msg);
    }

    // Record success
    console.log('[CF-Sync] push successful for submission', subId);
    await recordPush(subId, problemIndex, contestId);
  } catch (err) {
    console.error('[CF-Sync] pushToGitHub error:', sanitizeError(err.message), err.stack);
    await appendError(sanitizeError(err.message));
  }
}

async function fetchFileSHA(apiUrl, headers) {
  const res = await fetch(apiUrl, { headers });
  if (res.status === 200) {
    const json = await res.json();
    return json.sha;
  }
  if (res.status === 404) {
    return undefined;
  }
  throw new Error(`GitHub GET failed: ${res.status}`);
}

async function recordPush(subId, problemIndex, contestId) {
  const data = await storageGet([
    'seenSubmissions', 'todayPushCount', 'lastPushDate', 'pushLog'
  ]);

  // Update seenSubmissions (cap at 500)
  const seen = data.seenSubmissions || [];
  seen.push(String(subId));
  while (seen.length > 500) seen.shift();

  // Update daily counter
  const today = new Date().toISOString().slice(0, 10);
  let count = data.todayPushCount || 0;
  let lastDate = data.lastPushDate || '';
  if (lastDate !== today) {
    count = 0;
    lastDate = today;
  }
  count += 1;

  // Update pushLog (cap at 50)
  const log = data.pushLog || [];
  log.push({
    problem: problemIndex,
    contestId: contestId,
    subId: subId,
    timestamp: new Date().toISOString()
  });
  while (log.length > 50) log.shift();

  await chrome.storage.local.set({
    seenSubmissions: seen,
    todayPushCount: count,
    lastPushDate: lastDate,
    pushLog: log
  });

  // Badge
  chrome.action.setBadgeText({ text: String(count) });
  chrome.action.setBadgeBackgroundColor({ color: '#1a7f37' });
}

// --- Message handler ---

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  console.log('[CF-Sync] message received:', message.type);

  if (message.type === 'MANUAL_POLL') {
    pollCF().then(() => {
      sendResponse({ status: 'done' });
    }).catch((err) => {
      console.error('[CF-Sync] MANUAL_POLL error:', err.message);
      sendResponse({ status: 'error', message: err.message });
    });
    return true;
  }

  if (message.type === 'VERDICT_ACCEPTED') {
    sendResponse({ status: 'processing' });
    (async () => {
      try {
        await new Promise(resolve => setTimeout(resolve, 6000));
        const stored = await chrome.storage.local.get(['cfHandle', 'seenSubmissions']);
        const handle = stored.cfHandle;
        if (!handle) return;
        const seen = stored.seenSubmissions || [];
        const subId = String(message.submissionId);
        if (seen.includes(subId)) return;

        const url = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=10`;
        const resp = await fetch(url);
        const data = await resp.json();
        if (data.status !== 'OK') return;

        let sub = data.result.find(s => String(s.id) === subId);
        if (!sub) {
          const resp2 = await fetch(
            `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=50`
          );
          const data2 = await resp2.json();
          sub = data2.result?.find(s => String(s.id) === subId);
          if (!sub) {
            console.log('[CF-Sync] VERDICT_ACCEPTED: submission not found in API yet, will catch on next poll');
            return;
          }
        }
        await processSubmission(sub);
      } catch (err) {
        console.error('[CF-Sync] VERDICT_ACCEPTED handler error:', err.message);
      }
    })();
    return true;
  }

  if (message.type === 'GET_STATUS') {
    chrome.storage.local.get(
      ['todayPushCount', 'lastPushDate', 'pushLog', 'errorLog'],
      (data) => { sendResponse(data); }
    );
    return true;
  }
});

// --- Storage helpers ---

function storageGet(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, resolve);
  });
}

async function appendError(message) {
  const data = await storageGet(['errorLog']);
  const log = data.errorLog || [];
  log.push({ message, time: new Date().toISOString() });
  while (log.length > MAX_ERROR_LOG) log.shift();
  await chrome.storage.local.set({ errorLog: log });
}
