# Privacy Policy

## Data stored locally

CF→GitHub Sync stores the following data in `chrome.storage.local` on your machine:

- **Codeforces handle** — your CF username, used to poll the CF API for submissions.
- **GitHub Personal Access Token** — used exclusively to authenticate PUT requests to the GitHub API when committing solution files. It is never transmitted to any other server or endpoint.
- **GitHub owner and repo name** — used to build the GitHub API URL for commits.
- **Seen submission IDs** — a list of CF submission IDs already pushed, to avoid duplicates.
- **Push log and error log** — recent activity shown in the popup, stored locally.

All data stays on your machine. The only network requests the extension makes are:

1. **Codeforces API** (`codeforces.com/api/`) — to fetch your recent submissions.
2. **Codeforces submission pages** (`codeforces.com/contest/...`) — to scrape source code and problem statements.
3. **GitHub API** (`api.github.com`) — to commit solution files to your repository.

## No data collection

The developer does not collect, store, or have access to any of your data. There are no analytics, no tracking scripts, no telemetry, and no external servers involved. The extension runs entirely on your local machine.
