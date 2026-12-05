import { expect, test } from '@playwright/test';
import { allows, permission } from '../src/api/permissions';

test('capabilities allow only the actions returned by the API', () => {
  expect(allows([permission.startRun], permission.startRun)).toBe(true);
  expect(allows([permission.startRun], permission.createPlan)).toBe(false);
  expect(allows(['OWNER'], permission.destroyEnvironment)).toBe(false);
  expect(allows(undefined, permission.manageProjectGroupAccess)).toBe(false);
});

test.describe('shared components', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tests/component-fixture/');
  });

  test('action menu supports keyboard selection and Escape restores focus', async ({ page }) => {
    const trigger = page.getByRole('button', { name: 'Example actions' });
    await expect(page.getByRole('button', { name: 'Empty actions' })).toHaveCount(0);
    await trigger.focus();
    await trigger.press('ArrowDown');
    const edit = page.getByRole('menuitem', { name: 'Edit example' });
    const remove = page.getByRole('menuitem', { name: 'Remove example' });
    await expect(edit).toBeFocused();
    await edit.press('End');
    await expect(remove).toBeFocused();
    await remove.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.press('ArrowUp');
    await expect(remove).toBeFocused();
    await remove.press('Enter');
    await expect(page.getByLabel('Selected action')).toHaveText('Removed');
    await expect(page.getByRole('menu')).toBeHidden();
  });

  test('scope picker searches, selects, and hides project controls outside a project', async ({ page }) => {
    const scope = page.getByRole('navigation', { name: 'Workspace scope' });
    const environment = scope.getByRole('button', { name: 'Environment', exact: true });
    await environment.click();
    const search = scope.getByRole('searchbox', { name: 'Find an environment' });
    await expect(search).toBeFocused();
    await search.fill('not-a-match');
    await expect(scope.getByText('No matching results.')).toBeVisible();
    await search.fill('preview-42');
    await search.press('Enter');
    await expect(environment).toHaveText(/preview-42/);
    await expect(environment).toBeFocused();
    await expect(search).toBeHidden();
    await page.getByRole('checkbox', { name: 'Project scope' }).uncheck();
    await expect(environment).toHaveCount(0);
    await expect(scope.getByRole('button', { name: 'Organization' })).toBeVisible();
  });

  test('directory search matches Vietnamese names and Enter does not submit a form', async ({ page }) => {
    const search = page.getByRole('searchbox', { name: 'Find a person' });
    await search.fill('do mai');
    await expect(page.getByRole('listitem')).toHaveText(['Đỗ Mai']);
    await search.press('Enter');
    await expect(page.getByLabel('Search form submissions')).toHaveText('0');
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(search).toBeFocused();
    await expect(page.getByRole('listitem')).toHaveText(['Đỗ Mai', 'Trần An']);
  });

  test('dialog retains input and retries the same request after an error', async ({ page }) => {
    const attempts: { key: string; body: string | null }[] = [];
    await page.route('**/tests/component-fixture/save', async route => {
      attempts.push({ key: route.request().headers()['idempotency-key'], body: route.request().postData() });
      await route.fulfill({ status: attempts.length === 1 ? 503 : 204 });
    });
    await page.getByRole('button', { name: 'Open editor' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit example' });
    const input = dialog.getByLabel('Example name');
    const save = dialog.getByRole('button', { name: 'Save example' });
    await input.fill('release');
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('The example could not be saved.');
    await expect(input).toHaveValue('release');
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByLabel('Saved example')).toHaveText('release');
    expect(attempts).toHaveLength(2);
    expect(attempts[0].key).toBeTruthy();
    expect(attempts[0]).toEqual(attempts[1]);
  });

  test('destructive dialog focuses Cancel and Escape leaves data alone', async ({ page }) => {
    await page.getByRole('button', { name: 'Open removal' }).click();
    const dialog = page.getByRole('dialog', { name: 'Remove example' });
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toBeFocused();
    await cancel.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByLabel('Saved example')).toHaveText('');
  });
});
