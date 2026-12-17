// --- Codeforces verdict detection ---
if (window.location.hostname === 'codeforces.com') {
  const seenIds = new Set();

  function checkVerdicts() {
    const accepted = document.querySelectorAll(
      'span.verdict-accepted, .status-verdict-cell span[class*="accepted"]'
    );
    accepted.forEach(el => {
      const row = el.closest('tr');
      if (!row) return;
      const rowId = row.id || '';
      const idFromRow = rowId.replace(/\D/g, '');
      const link = row.querySelector('a[href*="/submission/"]');
      const idFromLink = link ? link.href.match(/\/submission\/(\d+)/)?.[1] : null;
      const subId = idFromLink || idFromRow;
      if (!subId || seenIds.has(subId)) return;
      seenIds.add(subId);
      console.log('[CF-Sync detector] accepted verdict found:', subId);
      chrome.runtime.sendMessage({ type: 'VERDICT_ACCEPTED', submissionId: subId });
    });
  }

  checkVerdicts();

  const observer = new MutationObserver(() => checkVerdicts());
  observer.observe(document.body, { childList: true, subtree: true });

  window.addEventListener('beforeunload', () => observer.disconnect());

  console.log('[CF-Sync detector] content script loaded, watching for verdicts');
}

// --- LeetCode verdict detection ---
if (window.location.hostname === 'leetcode.com') {
  const lcSeenIds = new Set();

  function checkLCVerdict() {
    const resultEl = document.querySelector(
      '[data-e2e-locator="submission-result"]'
    );
    if (resultEl && resultEl.textContent.trim() === 'Accepted') {
      const match = window.location.href.match(/submissions\/detail\/(\d+)/);
      if (match) {
        const subId = match[1];
        if (!lcSeenIds.has(subId)) {
          lcSeenIds.add(subId);
          console.log('[LC-Sync content] detected AC:', subId);
          setTimeout(() => {
            chrome.runtime.sendMessage({
              type: 'LC_VERDICT_ACCEPTED',
              submissionId: subId
            });
          }, 3000);
        }
      }
    }
  }

  const lcObserver = new MutationObserver(() => checkLCVerdict());
  lcObserver.observe(document.body, { childList: true, subtree: true });
  checkLCVerdict();

  window.addEventListener('beforeunload', () => lcObserver.disconnect());

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'FETCH_LC_SOURCE') {
      const url = `https://leetcode.com/submissions/detail/${message.submissionId}/`;
      fetch(url, { credentials: 'include' })
        .then(r => r.text())
        .then(html => {
          let source = null;

          const marker = '__NEXT_DATA__';
          const idx = html.indexOf(marker);
          if (idx !== -1) {
            try {
              const jsonStart = html.indexOf('{', idx);
              let depth = 0;
              let jsonEnd = jsonStart;
              for (let i = jsonStart; i < html.length; i++) {
                if (html[i] === '{') depth++;
                else if (html[i] === '}') {
                  depth--;
                  if (depth === 0) { jsonEnd = i + 1; break; }
                }
              }
              const json = JSON.parse(html.substring(jsonStart, jsonEnd));
              source = json?.props?.pageProps?.submissionData?.code
                    || json?.props?.pageProps?.submission?.code
                    || json?.query?.submissionData?.code;
            } catch (e) {
              console.log('[LC-Sync content] JSON parse failed:', e.message);
            }
          }

          if (!source) {
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');
            const el = doc.querySelector('pre')
                     || doc.querySelector('textarea');
            if (el) source = el.textContent;
          }

          if (source) {
            sendResponse({ source: source.trim() });
          } else {
            sendResponse({ error: 'could not extract LC source' });
          }
        })
        .catch(err => sendResponse({ error: err.message }));
      return true;
    }
  });

  console.log('[LC-Sync detector] content script loaded, watching for verdicts');
}
