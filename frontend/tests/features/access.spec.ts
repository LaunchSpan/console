import { expect, test } from '@playwright/test';
import { button, consoleNav, dialog, workspaceScope } from '../console';

test('group permissions are managed outside the app and scoped to one project', async ({ page }) => {
  const nav = consoleNav(page);
  const main = page.getByRole('main');
  const scope = workspaceScope(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
  await expect(button(scope, 'Environment')).toHaveCount(0);

  await button(nav, 'Groups').click();
  await button(main, 'Create group').click();
  const createGroup = dialog(page, 'Create group');
  await createGroup.getByLabel('Group name').fill('Delivery QA');
  await button(createGroup, 'Create group').click();
  await expect(main.getByRole('heading', { name: 'Delivery QA' })).toBeVisible();
  await button(main, 'Add group member').click();
  const addMember = dialog(page, 'Add group member');
  await addMember.getByLabel('Organization member').selectOption('m-u-an');
  await button(addMember, 'Add group member').click();
  await expect(main.getByText('An Le', { exact: true })).toBeVisible();

  await button(main, 'Edit organization permissions').click();
  const organization = dialog(page, 'Edit organization permissions');
  await organization.getByRole('checkbox', { name: 'Read organization groups', exact: true }).check();
  await button(organization, 'Save permissions').click();
  await expect(organization).toBeHidden();
  await expect(main.getByText('Read organization groups', { exact: true })).toBeVisible();

  await button(nav, 'Projects').click();
  await button(main, 'Manage access for what-eat-today').click();
  await button(main, 'Grant group access').click();
  const grant = dialog(page, 'Grant group access');
  const save = button(grant, 'Save permissions');
  await expect(save).toBeDisabled();
  await grant.getByLabel('Organization group').selectOption({ label: 'Delivery QA' });
  await grant.getByRole('searchbox', { name: 'Find a permission' }).fill('run.create');
  await grant.getByRole('checkbox', { name: 'Run pipelines', exact: true }).check();
  await expect(grant.getByText('To add: 1', { exact: true })).toBeVisible();
  await save.click();

  const group = main.getByRole('listitem').filter({ hasText: 'Delivery QA' });
  await expect(group.getByText('Run pipelines', { exact: true })).toBeVisible();
  await button(nav, 'Projects').click();
  await button(main, 'Manage access for inventory-api').click();
  await expect(main.getByText('No group grants on this project.')).toBeVisible();
  await expect(group).toHaveCount(0);

  await button(nav, 'Projects').click();
  await button(main, 'Manage access for what-eat-today').click();
  await button(group, 'Edit permissions').click();
  const edit = dialog(page, 'Edit project permissions');
  await edit.getByRole('checkbox', { name: 'Run pipelines', exact: true }).uncheck();
  await edit.getByRole('checkbox', { name: 'Retry pipeline runs', exact: true }).check();
  await expect(edit.getByText('To remove: 1', { exact: true })).toBeVisible();
  await button(edit, 'Save permissions').click();
  await expect(group.getByText('Retry pipeline runs', { exact: true })).toBeVisible();
  await button(group, 'Group actions for Delivery QA').click();
  await page.getByRole('menuitem', { name: 'Revoke group permissions' }).click();
  const revoke = dialog(page, 'Revoke group permissions');
  await expect(revoke.getByText('Revoke the permissions granted to Delivery QA on what-eat-today.')).toBeVisible();
  await button(revoke, 'Revoke').click();
  await expect(group).toHaveCount(0);
  await button(main, 'Open project').click();
  await expect(button(scope, 'Environment')).toBeVisible();
  await expect(button(nav, 'Groups')).toHaveCount(0);
  await expect(button(nav, 'Members')).toHaveCount(0);
});

test('member search and direct grant creation and revocation', async ({ page }) => {
  const nav = consoleNav(page);
  const main = page.getByRole('main');
  await page.goto('/');
  await button(nav, 'Members').click();
  await main.getByRole('searchbox', { name: 'Find a member' }).fill('an@example');
  await expect(main.getByRole('row').filter({ hasText: 'An Le' })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'Mai Nguyen' })).toHaveCount(0);
  await button(nav, 'Projects').click();
  await button(main, 'Manage access for what-eat-today').click();
  await button(main, 'Direct grants').click();
  await button(main, 'Grant Developer').click();
  const grant = dialog(page, 'Grant Developer access');
  await grant.getByLabel('Organization member').selectOption({ label: 'An Le' });
  await button(grant, 'Grant Developer').click();
  const direct = main.getByRole('listitem').filter({ hasText: 'An Le' });
  await expect(direct).toContainText('Developer');
  await button(direct, 'Member actions for An Le').click();
  await page.getByRole('menuitem', { name: 'Revoke direct access' }).click();
  const revoke = dialog(page, 'Revoke direct access');
  await expect(revoke.getByText('Other group grants and organization access still apply.')).toBeVisible();
  await button(revoke, 'Revoke').click();
  await expect(direct).toHaveCount(0);
});
