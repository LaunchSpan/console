import type { Locator, Page } from '@playwright/test';

export const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true });
export const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
export const consoleNav = (page: Page) => page.getByRole('navigation', { name: 'Console navigation' });
export const workspaceScope = (page: Page) => page.getByRole('navigation', { name: 'Workspace scope' });

export async function openProject(page: Page, name = 'what-eat-today') {
  await page.goto('/');
  await button(page, `Open project ${name}`).click();
}

export function recipesUrl(view: string, details: Record<string, string> = {}) {
  const query = new URLSearchParams({ organization: 'org-studio', project: 'project-recipes', environment: 'env-recipes-dev', view, ...details });
  return `/?${query}`;
}
