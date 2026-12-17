# CF→GitHub Sync

A Chrome extension that automatically commits your accepted Codeforces submissions to a GitHub repository, keeping your contribution heatmap and streak alive.

## How to install

1. **Download** the latest ZIP from the [Releases](https://github.com/shajith240/cf-github-sync/releases) page.
2. **Unzip** it anywhere on your computer.
3. Open Chrome and go to `chrome://extensions`.
4. Enable **Developer Mode** using the toggle in the top-right corner.
5. Click **Load unpacked** and select the unzipped folder.
6. **Pin** the extension from the puzzle-piece icon in the toolbar, then click it and fill in your details.

## Setup

Open the extension popup by clicking its icon in the Chrome toolbar. Fill in four fields:

- **CF Handle** — Your Codeforces username (visible in your profile URL: `codeforces.com/profile/<handle>`).
- **GitHub PAT** — A Personal Access Token. To create one:
  1. Go to GitHub → **Settings** → **Developer Settings** → **Personal Access Tokens** → **Tokens (classic)**.
  2. Click **Generate new token (classic)**.
  3. Select only the **`repo`** scope (full control of private repositories — needed to create and update files).
  4. Click **Generate token** and copy it immediately. You will not be able to see it again.
- **GitHub Owner** — Your GitHub username (or the org that owns the target repo).
- **GitHub Repo** — The name of the repository where solutions will be committed (e.g. `cf-solutions`). Create it on GitHub first if it doesn't exist.

Click **Save**, then use **Test CF connection** to verify your handle works.

## How it works

- Every 5 minutes the extension polls the Codeforces API for your recent submissions and filters for accepted (AC) verdicts.
- When you get an AC on a Codeforces page, the extension detects it instantly and pushes within ~10 seconds — no need to wait for the next poll.
- For each new AC submission, it scrapes the source code and full problem statement from the submission page and commits it to your GitHub repo.
- Each solution file includes a comment header with the problem description, input/output specs, and sample test cases.
- Solutions are organized by date: `{year}/{month}/{date}/{problem-name}.{ext}` (e.g. `2025/03/22/theatre-square.cpp`).

## File structure

```
cf-github-sync/
├── manifest.json              ← MV3 Chrome extension manifest
├── background/
│   └── service-worker.js      ← Polling logic, CF API, GitHub push
├── content/
│   └── cf-detector.js         ← Detects AC verdicts on Codeforces pages
├── popup/
│   ├── popup.html             ← Extension popup UI
│   ├── popup.js               ← Form handling, status display
│   └── popup.css              ← Dark theme styles
├── icons/
│   └── icon128.png            ← Extension icon (128×128)
├── PRIVACY.md                 ← Privacy policy
└── README.md
```

## Known limitations

- Source scraping may fail during active contests when Codeforces restricts access to submission pages.
- The Codeforces API rate-limits requests; the extension backs off for 60 seconds on a 503 response.
- Your GitHub PAT is stored in `chrome.storage.local`, which is not synced across devices — you must configure each browser separately.
- Language detection covers C++, Java, Python, JavaScript, Kotlin, Rust, Go, and C#. Other languages are saved with a `.txt` extension.

## Privacy

See [PRIVACY.md](PRIVACY.md). No data is collected — everything stays on your machine.

## License

MIT
