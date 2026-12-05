import { expect, test } from '@playwright/test';
import { button, consoleNav, dialog, openProject, recipesUrl } from '../console';

test('register a service, save revisions, and deploy the selected configuration', async ({ page }) => {
  const nav = consoleNav(page);
  const main = page.getByRole('main');
  await openProject(page, 'inventory-api');

  await test.step('Connect a GitHub repository and detect its build provider', async () => {
    await button(nav, 'Services').click();
    await button(main, 'Add service').click();
    const register = dialog(page, 'Register service');
    await register.getByRole('searchbox', { name: 'Find a repository' }).fill('inventory');
    await register.getByLabel('GitHub repository', { exact: true }).selectOption('repo-inventory');
    await register.getByLabel('Service slug').fill('desktop-test');
    await button(register, 'Register service').click();
    await expect(page).toHaveURL(/section=repository/);
    await button(main, 'Detect build').click();
    const detection = dialog(page, 'Detect build configuration');
    await detection.getByLabel('Commit SHA').fill('7fa2e91f602ef937f9ad68d41e971d04f7e6cdc2');
    await button(detection, 'Run detection').click();
    await expect(main.getByText('Dockerfile detected in the build context.')).toBeVisible();
  });

  await test.step('Save repository, runtime, and pipeline settings', async () => {
    await button(main, 'Edit configuration').click();
    const repository = dialog(page, 'Repository and build');
    await repository.getByLabel('Default branch').fill('feature/console-test');
    await repository.getByLabel('Build context').fill('backend');
    await button(repository, 'Save revision').click();
    await expect(main.getByText('feature/console-test', { exact: true })).toBeVisible();

    await button(main, 'Runtime settings').click();
    await button(main, 'Edit configuration').click();
    const runtime = dialog(page, 'Runtime settings');
    await runtime.getByLabel('Container port').fill('8080');
    await runtime.getByLabel('Health check path').fill('/ready');
    await button(runtime, 'Save revision').click();
    await expect(main.getByText('/ready', { exact: true })).toBeVisible();

    await button(main, 'Pipeline configuration').click();
    await button(main, 'Edit configuration').click();
    const pipeline = dialog(page, 'Pipeline configuration');
    await pipeline.getByLabel('Test command').fill('npm test');
    await pipeline.getByRole('checkbox', { name: 'Run automatically on push' }).check();
    await pipeline.getByLabel('Branches').fill('main, feature/console-test');
    await button(pipeline, 'Save revision').click();
    await expect(main.getByText('npm test', { exact: true })).toBeVisible();
  });

  await test.step('Add, edit, and remove runtime variables before deploying', async () => {
    await button(nav, 'Settings').click();
    await button(main, 'Variables').click();
    await button(main, 'Add variable').click();
    const add = dialog(page, 'Add variable');
    await add.getByLabel('Variable name').fill('APP_ENV');
    await add.getByLabel('Value', { exact: true }).fill('testing');
    await button(add, 'Save variable').click();
    const variable = main.getByRole('row').filter({ hasText: 'APP_ENV' });
    await expect(variable).toContainText('testing');
    await button(variable, 'Actions for APP_ENV').click();
    await page.getByRole('menuitem', { name: 'Edit variable' }).click();
    const edit = dialog(page, 'Edit variable');
    await edit.getByLabel('Value', { exact: true }).fill('dev');
    await button(edit, 'Save variable').click();
    await expect(variable).toContainText('dev');

    await button(main, 'Add variable').click();
    await add.getByLabel('Variable name').fill('SESSION_SECRET');
    await add.getByLabel('Type', { exact: true }).selectOption('secret');
    await add.getByLabel('Secret reference ID').fill('ref-inventory-session');
    await button(add, 'Save variable').click();
    const secret = main.getByRole('row').filter({ hasText: 'SESSION_SECRET' });
    await expect(secret).toContainText('Stored in secret provider');
    await expect(secret).not.toContainText('ref-inventory-session');
    await button(variable, 'Actions for APP_ENV').click();
    await page.getByRole('menuitem', { name: 'Remove variable' }).click();
    await button(dialog(page, 'Remove variable'), 'Remove variable').click();
    await expect(variable).toHaveCount(0);

    await button(main, 'Run pipeline').click();
    const start = dialog(page, 'Run pipeline');
    await expect(start.getByLabel('Branch, tag or commit SHA')).toHaveValue('feature/console-test');
    await button(start, 'Start run').click();
    await button(main, 'View release').click();
    await expect(main.getByRole('heading', { name: 'Release details' })).toBeVisible();
    await button(main, 'Logs').click();
    await expect(main.getByText('Health check completed', { exact: true })).toBeVisible();
  });
});

test('release links survive reload and rollback opens correlated operation logs', async ({ page }) => {
  const main = page.getByRole('main');
  await page.goto(recipesUrl('deployments', { deployment: 'deploy-18' }));
  await expect(button(main, 'View run')).toBeVisible();
  await page.reload();
  await button(main, 'View run').click();
  await expect(page).toHaveURL(/run=run-18/);
  await page.goBack();
  await expect(button(main, 'View run')).toBeVisible();
  await page.goForward();
  await expect(button(main, 'View release')).toBeVisible();

  await button(consoleNav(page), 'Deployments').click();
  await button(main, 'deploy-16').click();
  await button(main, 'Rollback').click();
  await button(dialog(page, 'Restore release'), 'Request rollback').click();
  await button(main, 'Operation logs').click();
  await expect(main.getByText('Rollback completed.', { exact: true })).toBeVisible();
  await main.getByRole('button', { name: /^Operation / }).click();
  await button(main, 'View release').click();
  await expect(main.getByText('Active', { exact: true })).toBeVisible();
});
