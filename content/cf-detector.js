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
