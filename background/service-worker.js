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
    ['seenSubmissions', 'seenLCSubmissions', 'pushLog', 'errorLog', 'todayPushCount', 'lastPushDate', 'v2migrated', 'lcUsername'],
    (data) => {
      const updates = {};

      // v2 migration: clear seenSubmissions so everything re-pushes with new format
      if (!data.v2migrated) {
        console.log('[CF-Sync] v2 migration — clearing seenSubmissions for re-push');
        updates.seenSubmissions = [];
        updates.v2migrated = true;
      }

      if (!data.seenSubmissions && !updates.seenSubmissions) updates.seenSubmissions = [];
      if (!data.seenLCSubmissions) updates.seenLCSubmissions = [];
      if (!data.pushLog) updates.pushLog = [];
      if (!data.errorLog) updates.errorLog = [];
      if (data.todayPushCount === undefined) updates.todayPushCount = 0;
      if (!data.lastPushDate) updates.lastPushDate = '';
      if (data.lcUsername === undefined) updates.lcUsername = '';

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
    pollLeetCode();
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

    // Fetch source code with credentials (sends login cookies)
    const pageUrl = `https://codeforces.com/contest/${contestId}/submission/${subId}`;
    const res = await fetch(pageUrl, {
      credentials: 'include',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Cache-Control': 'no-cache'
      }
    });
    console.log('[CF-Sync] submission page status:', res.status);
    const html = await res.text();

    // Diagnostic logging
    console.log('[CF-Sync] page HTML length:', html.length);
    console.log('[CF-Sync] has program-source-text:', html.includes('program-source-text'));
    console.log('[CF-Sync] has submissionSourceCodePlain:', html.includes('submissionSourceCodePlain'));
    console.log('[CF-Sync] has login form:', html.includes('handle') && html.includes('password'));
    console.log('[CF-Sync] pre tag count:', (html.match(/<pre/g) || []).length);

    // Check if redirected to login page
    if (html.includes('name="handleOrEmail"') || (html.includes('name="handle"') && html.includes('name="password"'))) {
      console.error('[CF-Sync] source fetch: not logged in — open codeforces.com and log in in this browser, then try again');
      await appendError('CF source fetch: not logged in — open codeforces.com and log in');
      return;
    }

    const sourceCode = extractCFSource(html);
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

    // Build file path with IST date
    const offsetMs = (5 * 60 + 30) * 60 * 1000;
    const ist = new Date(sub.creationTimeSeconds * 1000 + offsetMs);
    const year  = ist.getUTCFullYear();
    const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
    const date  = String(ist.getUTCDate()).padStart(2, '0');
    const filePath = `codeforces/${year}/${month}/${date}/${slug}.${ext}`;
    const commitMsg = `[CF] ${problemIndex} from contest ${contestId} — AC`;

    await pushToGitHub(filePath, fullContent, commitMsg, sub.id, 'seenSubmissions');
  } catch (err) {
    console.error('[CF-Sync] processSubmission error:', err.message, err.stack);
    await appendError(err.message);
  }
}

// --- Part D: LeetCode polling ---

async function pollLeetCode() {
  try {
    console.log('[LC-Sync] pollLeetCode() started');
    const stored = await chrome.storage.local.get([
      'lcUsername',
      'seenLCSubmissions',
      'lcBackoffUntil'
    ]);

    const username = stored.lcUsername;
    if (!username || username.trim() === '') {
      console.log('[LC-Sync] no LC username configured, skipping');
      return;
    }

    if (stored.lcBackoffUntil && Date.now() < stored.lcBackoffUntil) {
      console.log('[LC-Sync] in backoff period, skipping');
      return;
    }

    const seen = stored.seenLCSubmissions || [];

    const resp = await fetch('https://leetcode.com/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query recentAcSubmissions($username: String!, $limit: Int!) {
          recentAcSubmissionList(username: $username, limit: $limit) {
            id title titleSlug timestamp lang
          }
        }`,
        variables: { username: username.trim(), limit: 20 }
      })
    });

    if (!resp.ok) {
      if (resp.status === 429) {
        await chrome.storage.local.set({ lcBackoffUntil: Date.now() + 60000 });
      }
      console.error('[LC-Sync] GraphQL request failed:', resp.status);
      return;
    }

    const data = await resp.json();
    const submissions = data?.data?.recentAcSubmissionList || [];
    console.log(`[LC-Sync] found ${submissions.length} recent AC submissions`);

    const newSubs = submissions.filter(s => !seen.includes(String(s.id)));
    console.log(`[LC-Sync] ${newSubs.length} new to process`);

    for (const sub of newSubs) {
      await processLCSubmission(sub);
    }

    console.log('[LC-Sync] pollLeetCode() finished');
  } catch (err) {
    console.error('[LC-Sync] pollLeetCode error:', err.message, err.stack);
  }
}

async function processLCSubmission(sub) {
  try {
    console.log(`[LC-Sync] processing: ${sub.id} — ${sub.title} — ${sub.lang}`);

    const langMap = {
      cpp: 'cpp', c: 'c', java: 'java',
      python: 'py', python3: 'py', pypy: 'py', pypy3: 'py',
      javascript: 'js', typescript: 'ts',
      kotlin: 'kt', rust: 'rs', golang: 'go',
      csharp: 'cs', swift: 'swift', scala: 'scala',
      ruby: 'rb', php: 'php'
    };
    const ext = langMap[sub.lang] || 'txt';

    let sourceCode = null;
    try {
      sourceCode = await fetchLCSource(sub.id);
      console.log(`[LC-Sync] source fetched directly, length: ${sourceCode.length}`);
    } catch (err) {
      console.error(`[LC-Sync] source fetch failed: ${err.message}`);
      return;
    }

    if (!sourceCode || sourceCode.trim().length === 0) {
      console.error(`[LC-Sync] empty source for submission ${sub.id}`);
      return;
    }

    let problemData = null;
    try {
      problemData = await fetchLCProblem(sub.titleSlug);
    } catch (err) {
      console.log(`[LC-Sync] problem fetch failed, continuing without: ${err.message}`);
    }

    const header = buildLCCommentHeader(sub, problemData, ext);
    const fullContent = header + '\n\n' + sourceCode;

    const offsetMs = (5 * 60 + 30) * 60 * 1000;
    const ist = new Date(parseInt(sub.timestamp) * 1000 + offsetMs);
    const year  = ist.getUTCFullYear();
    const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
    const date  = String(ist.getUTCDate()).padStart(2, '0');
    const slug  = slugify(sub.title);

    const filePath = `leetcode/${year}/${month}/${date}/${slug}.${ext}`;

    await pushToGitHub(
      filePath,
      fullContent,
      `[LC] ${sub.title} — Accepted`,
      sub.id,
      'seenLCSubmissions'
    );
  } catch (err) {
    console.error(`[LC-Sync] processLCSubmission error: ${err.message}`, err.stack);
  }
}

async function getLCCsrfToken() {
  try {
    const cookies = await chrome.cookies.getAll({ domain: 'leetcode.com', name: 'csrftoken' });
    if (cookies.length > 0) return cookies[0].value;
  } catch (e) {
    console.log('[LC-Sync] cookie read failed:', e.message);
  }
  try {
    const resp = await fetch('https://leetcode.com/', {
      credentials: 'include',
      method: 'HEAD'
    });
    const setCookie = resp.headers.get('set-cookie') || '';
    const match = setCookie.match(/csrftoken=([^;]+)/);
    if (match) return match[1];
  } catch (e) {}
  return '';
}

async function fetchLCSource(submissionId) {
  // Method 1: GraphQL submissionDetails query
  const query = `
    query submissionDetails($submissionId: Int!) {
      submissionDetails(submissionId: $submissionId) {
        code
        lang { name verboseName }
        question { title titleSlug }
      }
    }
  `;

  try {
    const csrfToken = await getLCCsrfToken();
    const headers = {
      'Content-Type': 'application/json',
      'Referer': 'https://leetcode.com'
    };
    if (csrfToken) headers['x-csrftoken'] = csrfToken;

    const resp = await fetch('https://leetcode.com/graphql/', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        query,
        variables: { submissionId: parseInt(submissionId) }
      })
    });

    if (!resp.ok) {
      console.log('[LC-Sync] GraphQL source fetch status:', resp.status);
      throw new Error('GraphQL failed: ' + resp.status);
    }

    const data = await resp.json();
    console.log('[LC-Sync] submissionDetails response:', JSON.stringify(data).substring(0, 200));

    const code = data?.data?.submissionDetails?.code;
    if (code && code.length > 0) return code;
    throw new Error('No code in response');

  } catch (err) {
    console.log('[LC-Sync] Method 1 (GraphQL) failed:', err.message);

    // Method 2: submission detail page with credentials
    const pageResp = await fetch(
      `https://leetcode.com/submissions/detail/${submissionId}/`,
      {
        credentials: 'include',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Referer': 'https://leetcode.com'
        }
      }
    );

    const html = await pageResp.text();
    console.log('[LC-Sync] submission page length:', html.length);
    console.log('[LC-Sync] has __NEXT_DATA__:', html.includes('__NEXT_DATA__'));
    console.log('[LC-Sync] has submissionData:', html.includes('submissionData'));

    // Try to extract from __NEXT_DATA__
    const marker = '__NEXT_DATA__';
    const idx = html.indexOf(marker);
    if (idx !== -1) {
      try {
        const jsonStart = html.indexOf('{', idx);
        let depth = 0, jsonEnd = jsonStart;
        for (let i = jsonStart; i < Math.min(html.length, jsonStart + 500000); i++) {
          if (html[i] === '{') depth++;
          else if (html[i] === '}') {
            depth--;
            if (depth === 0) { jsonEnd = i + 1; break; }
          }
        }
        const json = JSON.parse(html.substring(jsonStart, jsonEnd));
        const code = json?.props?.pageProps?.submissionData?.code
                  || json?.props?.pageProps?.submission?.code
                  || json?.props?.initialState?.submissionDetail?.submissionDetail?.code;
        if (code) return code;
      } catch (e) {
        console.log('[LC-Sync] JSON parse error:', e.message);
      }
    }

    throw new Error('All LC source methods failed');
  }
}

async function fetchLCProblem(titleSlug) {
  const resp = await fetch('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: `query questionContent($titleSlug: String!) {
        question(titleSlug: $titleSlug) {
          title difficulty content
          topicTags { name }
          hints
        }
      }`,
      variables: { titleSlug }
    })
  });
  const data = await resp.json();
  return data?.data?.question || null;
}

function buildLCCommentHeader(sub, problem, ext) {
  const link = `https://leetcode.com/problems/${sub.titleSlug}/`;
  const difficulty = problem?.difficulty || 'Unknown';
  const tags = problem?.topicTags?.map(t => t.name).join(', ') || '';

  let body = '';
  if (problem?.content) {
    body = stripHTML(problem.content);
  }

  const hints = problem?.hints?.length
    ? problem.hints.map((h, i) => `Hint ${i + 1}: ${stripHTML(h)}`).join('\n')
    : '';

  const isPy = ext === 'py' || ext === 'rb';
  const prefix = isPy ? '#' : ' *';
  const open  = isPy ? '' : '/*';
  const close = isPy ? '' : ' */';

  const lines = [
    `Problem: ${sub.title}`,
    `Difficulty: ${difficulty}`,
    `Link: ${link}`,
    `Language: ${sub.lang}`,
    `Topics: ${tags}`,
    ``,
    `── Problem ${'─'.repeat(44)}`,
    ...body.split('\n').filter(l => l.trim()),
    ``,
  ];

  if (hints) {
    lines.push(`── Hints ${'─'.repeat(45)}`);
    lines.push(...hints.split('\n'));
    lines.push(``);
  }

  const bodyLines = lines.map(l => `${prefix} ${l}`).join('\n');

  if (isPy) return bodyLines;
  return open + '\n' + bodyLines + '\n' + close;
}

// --- HTML source extraction (regex — no DOM in service workers) ---

function decodeHtmlEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ');
}

function extractCFSource(html) {
  // Method 1: standard id="program-source-text"
  let idx = html.indexOf('id="program-source-text"');
  if (idx !== -1) {
    const tagEnd = html.indexOf('>', idx);
    const contentStart = tagEnd + 1;
    const contentEnd = html.indexOf('</pre>', contentStart);
    if (contentEnd !== -1 && contentEnd > contentStart) {
      const raw = html.substring(contentStart, contentEnd).trim();
      if (raw.length > 10) return decodeHtmlEntities(raw);
    }
  }

  // Method 2: submissionSourceCodePlain (newer CF layout)
  idx = html.indexOf('submissionSourceCodePlain');
  if (idx !== -1) {
    const start = html.indexOf('>', idx) + 1;
    const end = html.indexOf('</pre>', start);
    if (end !== -1 && end > start) {
      const raw = html.substring(start, end).trim();
      if (raw.length > 10) return decodeHtmlEntities(raw);
    }
  }

  // Method 3: <pre> inside div with class containing "source"
  idx = html.indexOf('class="source"');
  if (idx === -1) idx = html.indexOf("class='source'");
  if (idx !== -1) {
    const preStart = html.indexOf('<pre', idx);
    if (preStart !== -1) {
      const contentStart = html.indexOf('>', preStart) + 1;
      const contentEnd = html.indexOf('</pre>', contentStart);
      if (contentEnd !== -1) {
        const raw = html.substring(contentStart, contentEnd).trim();
        if (raw.length > 10) return decodeHtmlEntities(raw);
      }
    }
  }

  // Method 4: any <pre> tag with substantial content (skip short ones)
  let searchFrom = 0;
  let preCount = 0;
  while (true) {
    idx = html.indexOf('<pre', searchFrom);
    if (idx === -1) break;
    const contentStart = html.indexOf('>', idx) + 1;
    const contentEnd = html.indexOf('</pre>', contentStart);
    if (contentEnd !== -1) {
      const raw = html.substring(contentStart, contentEnd).trim();
      preCount++;
      if (raw.length > 100 && preCount >= 3) {
        return decodeHtmlEntities(raw);
      }
    }
    searchFrom = idx + 1;
  }

  return null;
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

async function pushToGitHub(filePath, fileContent, commitMessage, subId, seenKey) {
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

    const headers = ghHeaders(token);
    const baseApiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;

    // Check for collision — if file already exists, append submission ID
    let finalPath = filePath;
    let sha;
    console.log('[CF-Sync] GitHub GET (collision check):', filePath);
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
      const dotIdx = filePath.lastIndexOf('.');
      const pathNoExt = filePath.substring(0, dotIdx);
      const ext = filePath.substring(dotIdx);
      finalPath = `${pathNoExt}-${subId}${ext}`;
      apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${finalPath}`;
      console.log('[CF-Sync] collision detected, using:', finalPath);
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
      message: commitMessage,
      content: encoded
    };
    if (sha) body.sha = sha;

    // PUT
    console.log('[CF-Sync] GitHub PUT:', finalPath);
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
    await recordPush(subId, seenKey, commitMessage);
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

async function recordPush(subId, seenKey, commitMessage) {
  const data = await storageGet([
    seenKey, 'todayPushCount', 'lastPushDate', 'pushLog'
  ]);

  // Update seen list (cap at 500)
  const seen = data[seenKey] || [];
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
    message: commitMessage,
    subId: subId,
    timestamp: new Date().toISOString()
  });
  while (log.length > 50) log.shift();

  const updates = {
    todayPushCount: count,
    lastPushDate: lastDate,
    pushLog: log
  };
  updates[seenKey] = seen;
  await chrome.storage.local.set(updates);

  // Badge
  chrome.action.setBadgeText({ text: String(count) });
  chrome.action.setBadgeBackgroundColor({ color: '#1a7f37' });
}

// --- Message handler ---

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  console.log('[CF-Sync] message received:', message.type);

  if (message.type === 'MANUAL_POLL') {
    Promise.all([pollCF(), pollLeetCode()]).then(() => {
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

  if (message.type === 'LC_VERDICT_ACCEPTED') {
    sendResponse({ status: 'processing' });
    (async () => {
      try {
        await new Promise(r => setTimeout(r, 4000));
        const stored = await chrome.storage.local.get(['lcUsername', 'seenLCSubmissions']);
        const username = stored.lcUsername;
        if (!username) return;
        const seen = stored.seenLCSubmissions || [];
        const subId = String(message.submissionId);
        if (seen.includes(subId)) return;

        const resp = await fetch('https://leetcode.com/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `query recentAcSubmissions($username: String!, $limit: Int!) {
              recentAcSubmissionList(username: $username, limit: $limit) {
                id title titleSlug timestamp lang
              }
            }`,
            variables: { username, limit: 20 }
          })
        });
        const data = await resp.json();
        const sub = data?.data?.recentAcSubmissionList?.find(
          s => String(s.id) === subId
        );
        if (sub) await processLCSubmission(sub);
        else console.log('[LC-Sync] submission not in recent list yet, will catch on next poll');
      } catch (err) {
        console.error('[LC-Sync] LC_VERDICT_ACCEPTED error:', err.message);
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
