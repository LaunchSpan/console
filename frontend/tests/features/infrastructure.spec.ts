import { expect, test } from '@playwright/test';
import { button, consoleNav, dialog, openProject, recipesUrl, workspaceScope } from '../console';

test('preview copies application settings without carrying over secret references', async ({ page }) => {
  const nav = consoleNav(page);
  const main = page.getByRole('main');
  await openProject(page);
  await button(nav, 'Variables').click();
  await expect(main.getByRole('row').filter({ hasText: 'DATABASE_URL' })).toBeVisible();
  await button(page, 'Create environment').click();
  const create = dialog(page, 'Create environment');
  await create.getByLabel('Environment slug').fill('preview-ci');
  await create.getByLabel('Copy configuration from').selectOption('env-recipes-dev');
  await button(create, 'Create environment').click();
  await expect(workspaceScope(page).getByText('preview-ci', { exact: true })).toBeVisible();
  await button(nav, 'Variables').click();
  await expect(main.getByRole('row').filter({ hasText: 'APP_ENV' })).toContainText('dev');
  await expect(main.getByRole('row').filter({ hasText: 'DATABASE_URL' })).toHaveCount(0);
  await button(nav, 'Deployments').click();
  await expect(main.getByText('No deployments yet.')).toBeVisible();
});

test('stage infrastructure, approve the plan, and inspect operation logs', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto(recipesUrl('architecture'));
  await button(main, 'Add resource').click();
  const resource = dialog(page, 'Add resource');
  await resource.getByLabel('Resource name').fill('ci-cache');
  await resource.getByLabel('Resource type').selectOption('redis');
  await button(resource, 'Add to draft').click();
  await button(main, 'Review draft').click();
  await button(main, 'Create plan').click();
  await button(dialog(page, 'Create infrastructure plan'), 'Prepare plan').click();
  await button(main, 'Approve plan').click();
  await button(dialog(page, 'Approve infrastructure plan'), 'Approve and apply').click();
  await button(main, 'Operation logs').click();
  await expect(main.getByText('Apply completed.', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: /^Operation / }).click();
  await expect(main.getByRole('heading', { name: 'Operation', exact: true })).toBeVisible();
  await button(consoleNav(page), 'Resources').click();
  const newResource = main.getByRole('row').filter({ hasText: 'ci-cache' });
  await button(newResource, 'Inspect').click();
  await expect(main.getByRole('heading', { name: 'Inspector', exact: true })).toBeVisible();
  await button(main, 'Open architecture').click();
  await expect(page).toHaveURL(/view=architecture.*node=/);
  await expect(main.getByRole('heading', { name: 'ci-cache', exact: true })).toBeVisible();
});

test('a stale environment link requires choosing a valid scope', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto(recipesUrl('variables', { environment: 'removed-environment' }));
  await expect(main.getByText('This environment is unavailable. Choose another environment.')).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Service variables' })).toHaveCount(0);
  await expect(page).toHaveURL(/environment=removed-environment/);
  await button(workspaceScope(page), 'Environment').click();
  await button(page, 'dev Development').click();
  await expect(main.getByRole('heading', { name: 'Service variables' })).toBeVisible();
});

test('destroy requires the exact preview slug before removing only that scope', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto(recipesUrl('settings', { environment: 'env-recipes-preview' }));
  await button(main, 'Stage destroy').click();
  await button(dialog(page, 'Stage environment destruction'), 'Stage destroy').click();
  await button(main, 'Create plan').click();
  await button(dialog(page, 'Create infrastructure plan'), 'Prepare plan').click();
  await button(main, 'Review destroy approval').click();
  const approve = dialog(page, 'Approve environment destruction');
  await approve.getByLabel('Type preview-42 to confirm').fill('wrong-preview');
  await approve.getByRole('checkbox', { name: 'I confirm the data impact in this plan.' }).check();
  await button(approve, 'Approve destroy').click();
  await expect(approve.getByRole('alert')).toContainText('Enter the exact environment slug and confirm data impact.');
  await approve.getByLabel('Type preview-42 to confirm').fill('preview-42');
  await button(approve, 'Approve destroy').click();
  await expect(main.getByText('This environment is unavailable. Choose another environment.')).toBeVisible();
  await button(workspaceScope(page), 'Environment').click();
  await expect(button(page, 'dev Development')).toBeVisible();
  await expect(page.getByRole('button', { name: /^preview-42 Preview/ })).toHaveCount(0);
});

test('create a project and its first development environment', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto('/');
  await button(main, 'Create project').click();
  const project = dialog(page, 'Create project');
  await project.getByLabel('Project name').fill('New Console App');
  await project.getByLabel('Project slug').fill('new-console-app');
  await button(project, 'Create project').click();
  await button(main, 'Open project New Console App').click();
  await expect(main.getByText('This project has no environments yet.')).toBeVisible();
  await button(main, 'Create environment').click();
  const environment = dialog(page, 'Create environment');
  await environment.getByLabel('Environment type').selectOption('DEV');
  await environment.getByLabel('Environment slug').fill('dev');
  await button(environment, 'Create environment').click();
  await expect(workspaceScope(page).getByText('dev', { exact: true })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Architecture', exact: true })).toBeVisible();
});
