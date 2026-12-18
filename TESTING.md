# UI Testing Guide

This project uses **Vitest + React Testing Library** for component unit tests and **Playwright (Chromium only)** for visual regression and accessibility tests.

## Folder Structure

```text
tests/
├── unit/       # Vitest + React Testing Library component tests (*.test.tsx)
├── visual/     # Playwright visual screenshot tests at 1440px & 390px (*.spec.ts)
└── a11y/       # Playwright + @axe-core/playwright accessibility audits (*.spec.ts)
```

## Running Tests

| Command | Description |
| :--- | :--- |
| `npm run test:unit` | Run all Vitest component unit tests |
| `npm run test:visual` | Compare desktop (`1440px`) and mobile (`390px`) screenshots against baselines |
| `npm run test:visual:update` | Record or update visual baseline screenshots |
| `npm run test:a11y` | Scan main pages with axe-core and fail on `serious` or `critical` issues |
| `npm run test:all` | Run unit, visual, and accessibility suites sequentially |

`playwright.config.ts` automatically starts the Next.js dev server (`packages/web`) on `http://localhost:3000` (or reuses an already-running local server).

## Updating Visual Baselines

When an intentional UI change causes `npm run test:visual` to report pixel diffs:

1. Inspect the diff images generated inside `test-results/`.
2. If the new UI looks correct, update the baseline snapshots:
   ```bash
   npm run test:visual:update
   ```
3. Re-run `npm run test:visual` to confirm all snapshots pass, then commit the updated `.png` files under `tests/visual/`.

## Debugging Failures

- **Unit tests (watch mode):** `npx vitest`
- **Playwright interactive UI mode:** `npx playwright test --project=visual --ui` (or `--project=a11y`)
- **Step-through debugger:** `npx playwright test --project=visual --debug`
- **Inspect saved test artifacts / traces:** `npx playwright show-report`

## VS Code Extensions

Recommended extensions are listed in `.vscode/extensions.json`:

- **Playwright Test for VSCode** (`ms-playwright.playwright`)
- **Vitest** (`vitest.explorer`)

In VS Code, open the Extensions panel (`Ctrl+Shift+X` / `Cmd+Shift+X`), search `@recommended`, and click **Install** for both.
