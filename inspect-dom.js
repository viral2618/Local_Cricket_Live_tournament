const { chromium } = require('@playwright/test');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/login');
  await page.waitForLoadState('networkidle');

  // Admin tab click
  await page.click('button:has-text("Admin")');
  await page.waitForTimeout(1500);

  const h1 = await page.locator('h1').textContent();
  console.log('H1:', h1);

  const yellowEls = await page.locator('[class*="yellow"]').allTextContents();
  console.log('Yellow elements:', JSON.stringify(yellowEls.slice(0, 5)));

  // Sign Up click
  await page.click('button:has-text("Sign Up")');
  await page.waitForTimeout(500);
  const h1After = await page.locator('h1').textContent();
  console.log('H1 after signup click:', h1After);

  // Password strength
  await page.fill('input[type="password"]', 'weak');
  await page.waitForTimeout(500);
  const allSmallText = await page.locator('p').allTextContents();
  console.log('All p texts:', JSON.stringify(allSmallText));

  // Error message test
  await page.goto('http://localhost:3000/login');
  await page.waitForLoadState('networkidle');
  await page.click('button:has-text("Admin")');
  await page.fill('input[type="email"]', 'wrong@test.com');
  await page.fill('input[type="password"]', 'WrongPass@123');
  await page.click('button[type="submit"]');
  await page.waitForTimeout(5000);
  const allDivText = await page.locator('div').filter({ hasText: /invalid|error|wrong|credentials/i }).allTextContents();
  console.log('Error divs:', JSON.stringify(allDivText.slice(0, 5)));

  // Match created message
  await page.goto('http://localhost:3000/login');
  await page.waitForLoadState('networkidle');
  await page.click('button:has-text("Admin")');
  await page.fill('input[type="email"]', process.env.TEST_ADMIN_EMAIL || 'viralmak32@gmail.com');
  await page.fill('input[type="password"]', process.env.TEST_ADMIN_PASSWORD || '');
  await page.click('button[type="submit"]');
  await page.waitForURL('http://localhost:3000/admin', { timeout: 15000 }).catch(() => {});
  await page.click('button:has-text("Matches")');
  await page.fill('input[placeholder*="Match Title"]', 'DOM Test Match');
  await page.fill('input[placeholder*="Venue"]', 'Test');
  await page.click('button:has-text("+ Create Match")');
  await page.waitForTimeout(3000);
  const greenDivs = await page.locator('[class*="green"]').allTextContents();
  console.log('Green divs after match create:', JSON.stringify(greenDivs.slice(0, 5)));

  await browser.close();
})().catch(e => console.error(e.message));
