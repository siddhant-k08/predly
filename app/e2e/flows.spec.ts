import { expect, test, type Page } from "@playwright/test";

const SHORT_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{4}…[1-9A-HJ-NP-Za-km-z]{4}/;

test.beforeAll(async ({ browser }) => {
  console.log(`browser: ${browser.browserType().name()} ${browser.version()}`);
});

const PAGES = [
  { path: "/", heading: /Leverage on live prediction/ },
  { path: "/market", heading: "Markets" },
  { path: "/portfolio", heading: "Portfolio" },
  { path: "/earn", heading: "Earn" },
  { path: "/faucet", heading: "Faucet" },
  { path: "/docs", heading: "Leveraged prediction markets" },
];

for (const p of PAGES) {
  test(`${p.path} renders`, async ({ page }) => {
    const res = await page.goto(p.path);
    expect(res?.status(), p.path).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: p.heading })).toBeVisible();
  });
}

test("a market opens from the list", async ({ page }) => {
  await page.goto("/market");
  const link = page.locator('a[href^="/market/"]').first();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/market\/[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

async function walletButton(page: Page) {
  const button = page.getByRole("button", { name: SHORT_ADDRESS });
  await expect(button).toBeVisible();
  return SHORT_ADDRESS.exec((await button.innerText()).trim())![0];
}

test("a burner wallet stays connected across the navbar and a reload, and a disconnect sticks", async ({ page }) => {
  await page.goto("/portfolio");
  await page.getByRole("button", { name: "Use burner wallet" }).click();
  const address = await walletButton(page);

  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [label, heading] of [["Markets", "Markets"], ["Earn", "Earn"], ["Faucet", "Faucet"], ["Portfolio", "Portfolio"]] as const) {
    await nav.getByRole("link", { name: label }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(await walletButton(page), `wallet after opening ${label}`).toBe(address);
  }

  await page.reload();
  expect(await walletButton(page), "wallet after a reload").toBe(address);

  await page.getByRole("button", { name: address }).click();
  await page.getByRole("menuitem", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Connect" })).toBeVisible();
  await expect(page.getByRole("button", { name: SHORT_ADDRESS })).toHaveCount(0);
});

test("docs navigation works and the theme choice survives a reload", async ({ page }) => {
  await page.goto("/docs");
  const sidebar = page.getByRole("navigation", { name: "Documentation", exact: true });
  if (await sidebar.isVisible()) {
    await sidebar.getByRole("link", { name: "Architecture" }).click();
  } else {
    await page.getByText("Browse topics").click();
    await page.getByRole("navigation", { name: "Documentation topics" }).getByRole("link", { name: "Architecture" }).click();
  }
  await expect(page).toHaveURL(/\/docs\/architecture$/);
  await expect(page.getByRole("heading", { level: 1, name: "System architecture" })).toBeVisible();

  const theme = page.getByRole("switch", { name: "Dark mode" });
  const flipped = (await theme.getAttribute("aria-checked")) === "true" ? "false" : "true";
  await theme.click();
  await expect(theme).toHaveAttribute("aria-checked", flipped);
  await page.reload();
  await expect(page.getByRole("switch", { name: "Dark mode" })).toHaveAttribute("aria-checked", flipped);
});

test("docs search finds a section by its content and opens it", async ({ page }) => {
  await page.goto("/docs");
  await page.getByRole("button", { name: /Search the docs/ }).click();
  await page.getByRole("textbox", { name: "Search the docs" }).fill("bankruptcy price");
  await page.getByRole("dialog", { name: "Search documentation" }).getByRole("link", { name: /Liquidation price/ }).first().click();
  await expect(page).toHaveURL(/\/docs\/liquidation#liquidation-price$/);
  await expect(page.getByRole("heading", { level: 2, name: "Liquidation price" })).toBeInViewport();
});

