import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Result } from 'axe-core';

const MAIN_PAGES = [
  { name: 'Landing', path: '/' },
  { name: 'Home', path: '/home' },
  { name: 'Matches', path: '/matches' },
  { name: 'Turfs', path: '/turfs' },
  { name: 'Alerts', path: '/alerts' },
  { name: 'Chat', path: '/chat' },
  { name: 'Login', path: '/login' },
] as const;

function formatViolations(pageName: string, pagePath: string, violations: Result[]): string {
  const lines: string[] = [
    `\n=== Accessibility violations on ${pageName} (${pagePath}) ===`,
    `Found ${violations.length} serious/critical rule violation(s):\n`,
  ];

  violations.forEach((violation, idx) => {
    lines.push(
      `${idx + 1}. [${violation.impact?.toUpperCase() ?? 'UNKNOWN'}] ${violation.id}: ${violation.help}`,
      `   Description: ${violation.description}`,
      `   Help URL:    ${violation.helpUrl}`,
      `   Affected elements (${violation.nodes.length}):`
    );

    violation.nodes.forEach((node, nodeIdx) => {
      const target = node.target.join(' ');
      const fix = (node.failureSummary ?? 'See Help URL for remediation guidance')
        .replace(/\n+/g, ' | ')
        .trim();
      lines.push(
        `     ${nodeIdx + 1}) Element: ${target}`,
        `        HTML:    ${node.html.slice(0, 140)}`,
        `        How to fix: ${fix}`
      );
    });

    lines.push('');
  });

  return lines.join('\n');
}

test.describe('Accessibility audit (@axe-core/playwright)', () => {
  for (const target of MAIN_PAGES) {
    test(`${target.name} (${target.path}) has no serious or critical violations`, async ({ page }) => {
      await page.goto(target.path, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);

      const results = await new AxeBuilder({ page }).analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical'
      );

      if (blocking.length > 0) {
        const report = formatViolations(target.name, target.path, blocking);
        console.error(report);
        expect(blocking.length, report).toBe(0);
      }
    });
  }
});
