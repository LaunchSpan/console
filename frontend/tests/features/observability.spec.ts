import { expect, test } from '@playwright/test';
import { button, consoleNav, recipesUrl } from '../console';

test('metrics open service logs with the error filter and retain it in the URL', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto(recipesUrl('observability', { tab: 'metrics', service: 'svc-recipes' }));
  await expect(main.getByRole('heading', { name: 'Request latency' })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Network egress' })).toBeVisible();
  await button(main, 'View error logs').click();
  await expect(main.getByLabel('Log level')).toHaveValue('ERROR');
  await expect(main.getByText('Test command exited with code 1', { exact: true })).toBeVisible();
  await expect(main.getByText('Checkout 7fa2e91 on main', { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/level=ERROR/);
  await page.reload();
  await expect(main.getByLabel('Log level')).toHaveValue('ERROR');
});

test('run logs preserve their correlation when opening the full log view', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto(recipesUrl('pipelines', { run: 'run-17' }));
  await button(main, 'Run logs').click();
  const drawer = page.getByRole('region', { name: 'Environment log drawer' });
  await expect(drawer.getByText('Test command exited with code 1', { exact: true })).toBeVisible();
  await button(drawer, 'Pause live logs').click();
  await expect(button(drawer, 'Resume live logs')).toBeVisible();
  await button(drawer, 'Resume live logs').click();
  await button(drawer, 'Open full logs').click();
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(/view=observability.*run=run-17/);
  await button(main, 'Run run-17').click();
  await expect(main.getByRole('heading', { name: 'Pipeline runs' })).toBeVisible();
  await expect(button(main, 'Retry run')).toBeVisible();
});

test('platform health and Vietnamese navigation work in the management workspace', async ({ page }) => {
  const nav = consoleNav(page);
  const main = page.getByRole('main');
  await page.goto('/');
  await button(nav, 'Platform health').click();
  await expect(main.getByRole('row').filter({ hasText: 'Platform PostgreSQL' })).toBeVisible();
  const header = page.getByRole('banner');
  await expect(header.getByRole('combobox')).toHaveCount(1);
  await header.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await expect(main.getByRole('heading', { name: 'Trạng thái nền tảng' })).toBeVisible();
  const localizedNav = page.getByRole('navigation', { name: 'Điều hướng Console' });
  await expect(button(localizedNav, 'Dự án')).toBeVisible();
  await page.reload();
  await expect(header.getByRole('combobox', { name: 'Ngôn ngữ' })).toHaveValue('vi');
});
