# FolioBot

FolioBot answers questions about public GitHub projects and shows where its
answers came from. Add one link to your README. Visitors who install the
extension can open the chat over GitHub, and other visitors can use the web chat.

## Run locally

Use Node.js 22+ and Python 3.12+. Point `folio.config.yaml` at your GitHub account
and choose which public repositories to include.

```sh
npm ci
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python packages/ingest/build.py
npm run dev
```

Open `http://localhost:3000/chat` and try **Which projects use Python?**
The ingester uses the public API. If you hit its anonymous rate limit, run it
with a GitHub token supplied as the `GITHUB_TOKEN` environment variable.

To test the same-page UI, open `chrome://extensions`, enable **Developer
mode**, and **Load unpacked** from `apps/extension`. Add this to a GitHub README
you control, then view the rendered README on the same machine.

```md
[Ask about my projects](http://localhost:3000/chat "README Chat Widget")
```

Click the link and send a question. The conversation should open on GitHub.
For a single project, append `?project=YOUR-REPO` to the chat URL.

## Deploy the retrieval demo

1. Push this project to a public GitHub repository and run **Refresh public
   project index** from Actions. It publishes only the generated `index.json`
   to a separate `data` branch.
2. Import the repository into Vercel Hobby for personal, non-commercial use.
   Select `apps/web` as the project root and allow access to files outside that
   root so Vercel can resolve the npm workspace. Set `INDEX_URL` to
   `https://raw.githubusercontent.com/OWNER/REPO/data/index.json`.
3. Check `/api/health` and ask a question on `/chat`.
4. Change the README link to the deployed HTTPS chat URL. Extension users
   can allow that server in **FolioBot extension → Details → Extension
   options**. The extension sends only chat text and project scope to the
   approved server.
5. Test the link in a browser with the extension and a browser without it.

FolioBot uses full-text retrieval over indexed public material.
It requires no Hugging Face API key, Redis database, or paid infrastructure.

## Optional Hugging Face answers

The model is disabled until the Hugging Face and Upstash variables in
`.env.example` and both budget values are set. Use a dedicated free-tier Redis
database for this deployment. Set `HF_MODEL` to a specific priced provider and
model. Confirm the model and available credit in Hugging Face, then set
`FOLIO_TOTAL_BUDGET_MICRO_USD` below your available credit (one dollar is
1,000,000 micro-USD). Set `FOLIO_REQUEST_RESERVE_MICRO_USD` at or above that
provider's worst-case charge for each request, with margin for tokenization
and any billed reasoning tokens. The server sends at most 500 question
characters, 2,400 evidence characters, a fixed system prompt, and a
300-token completion request. Recheck the reserve before changing models
or prices. Keep provider-side billing safeguards in place.

FolioBot reserves the full configured amount before each model call and
does not refund unused reservations. The budget counter persists across
months. If Redis or the model is unavailable or a limit is reached, FolioBot
returns source excerpts. Set `FOLIO_DISABLED=true` to turn off inference.

### Public source coverage

With `sources.index_source: true`, the ingester reads the default branch’s Git
tree and selects public READMEs, docs, dependency manifests, implementation
files, and tests. It ranks entry points and uses a fixed per-repository budget.
It skips private repositories, symlinks, generated artifacts, dependency
folders, binary files, and common sensitive paths. Small notebooks contribute Markdown
and code cells. Notebook outputs are excluded. It redacts common
secret patterns from selected text. Use the config’s repository exclusions to
keep a public project entirely out of the index.

The public `data` branch contains selected excerpts and commit-pinned GitHub
links. Code citations link to line ranges where available. FolioBot can use source evidence
when a README is missing. Coverage is bounded, so a missing result does not
establish that a feature is absent. When optional inference is enabled, only
the retrieved evidence (up to 2,400 characters before JSON encoding) and the
question are sent to the model. Ingestion itself uses no model credits.

### Shared answers for frequent questions

FolioBot can reuse generated answers to common project overview, technology
stack, install, and local-run questions for 24 hours. The same Upstash database
handles answer caching and spend limits. Cache hits skip model calls and budget
reservations. On a cache miss a short Redis lock prevents duplicate generation
for concurrent requests. While the first answer is being generated, concurrent
visitors receive the cited retrieval fallback.

The model, prompt, project, selected evidence, and citation URLs are part of the
cache key. Updates to the retrieved code or source revision automatically use a
new key. FolioBot caches only completed model answers for recognized templates.
It does not pre-generate answers with your credit. Portfolio-wide repo listings
and language filters are answered directly from the index.

The [golden question set](evals/common-questions.json) covers common wording and
is checked by the automated tests.
