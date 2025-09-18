## AI Code Reviewer for Pull Requests (GitHub Actions)

Automated, provider-agnostic AI code reviews that post concise feedback on your Pull Requests. This action fetches the PR diff, applies your review rules from `instructions.md`, sends it to an LLM, and comments directly on the PR.

### Key features
- **Provider-agnostic**: Works with Gemini (default), OpenAI, Anthropic, Azure OpenAI, OpenRouter, or local engines like Ollama.
- **Zero infra**: Runs fully in GitHub Actions on PR events.
- **Customizable reviews**: You can add or change instructions on `instructions.md`.
- **Safe-by-default**: Uses the repo-scoped `GITHUB_TOKEN`; no codebase checkout required beyond the action.

### Repository structure
- `.github/workflows/review.yml` — CI workflow that triggers on PR events and runs the reviewer.
- `reviewer.js` — Node script that fetches the diff, calls the model, and posts a PR comment.
- `instructions.md` — Your review instructions. Edit to change style, categories, and strictness.

## Quick start
1. Create or reuse a repository with these files (`.github/workflows/review.yml`, `reviewer.js`, `instructions.md`, `package.json`).
2. Add the required secret(s) for your chosen model provider (see “Configure models”).
3. Open or update a Pull Request. The action will run and post feedback automatically.

## How it works
1. Workflow triggers on PR open/synchronize/reopen.
2. It installs dependencies and reads `instructions.md`.
3. It fetches the PR diff via the GitHub API.
4. It prompts the selected model with your instructions + diff.
5. It posts the model’s feedback as a PR comment.

## Configure models (provider-agnostic)
The default implementation uses Google Gemini. You can swap providers by editing the small "call model" section in `reviewer.js`.

### 1) Gemini (default)
- Secret: `GEMINI_API_KEY`
- Endpoint: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
- Default model in this repo: `gemini-2.0-flash`

Minimal variables required by the workflow:
- `GITHUB_TOKEN` — injected automatically by GitHub Actions
- `GEMINI_API_KEY` — First, get the API key from here `https://aistudio.google.com/apikey` then add it under Github Repository Settings → Secrets and variables → Actions

### 2) OpenAI (gpt-4o, o4-mini, etc.)
Replace the model call in `reviewer.js` with an HTTPS POST to `https://api.openai.com/v1/chat/completions` and set:
- Secret: `OPENAI_API_KEY` and you can get from here `https://platform.openai.com/api-keys`
- Example body (simplified):
```json
{
  "model": "gpt-4o-mini",
  "messages": [
    { "role": "system", "content": "<instructions>" },
    { "role": "user", "content": "Diff: ..." }
  ]
}
```
> Tip: Keep the same request/response shape in `reviewer.js`: read `instructions.md` + diff, send to model, parse the returned text, then call the GitHub comment API.

## Setup: GitHub Actions secrets
Add provider secrets in Repository Settings → Secrets and variables → Actions.

- `GITHUB_TOKEN`: Provided automatically in workflows. Ensure the workflow has `pull-requests: write` permission (already set in `.github/workflows/review.yml`).
- Provider key(s): One of `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AZURE_OPENAI_API_KEY`, `OPENROUTER_API_KEY`, etc.

If you swap providers, update `reviewer.js` accordingly and add the corresponding secret.

## Customizing review behavior
- Edit `instructions.md` to control:
  - Tone and strictness (e.g., “strict senior frontend engineer”)
  - Output sections (Naming, Syntax, Performance, Readability, Accessibility)
  - Constraints (short, actionable, no tool explanations)
- Large diffs: Consider asking the model to prioritize critical files and flag large, risky changes.

## File-by-file overview
- `.github/workflows/review.yml`
  - Triggers on PR open/sync/reopen
  - Sets Node 20, installs deps, runs `node reviewer.js`
  - Requires `GITHUB_TOKEN` (auto) and provider API key(s) as secrets
- `reviewer.js`
  - Reads env vars: token(s), repo, PR number
  - Loads `instructions.md`
  - Fetches the PR diff via GitHub REST
  - Sends prompt to the model and posts a PR comment
- `instructions.md`
  - Your concise rubric for the AI reviewer output

## Security and permissions
- The workflow sets `contents: read`, `pull-requests: write`, and `issues: write` to post comments safely.
- Never print secrets to logs. This repo only echoes repository metadata for debugging.
- Prefer short-lived keys or org-level secrets with least privilege.
