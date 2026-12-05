import { expect, test } from '@playwright/test';

test('API client keeps project, environment, and idempotency metadata on mutations', async ({ page }) => {
  await page.goto('/tests/component-fixture/');
  const captured = await page.evaluate(async () => {
    const modulePath = '/src/api/client.ts';
    const { createApi } = await import(modulePath) as typeof import('../../src/api/client');
    const requests: { path: string; method?: string; key: string | null; body: unknown }[] = [];
    const api = createApi(async (path, init) => {
      requests.push({
        path, method: init.method, key: new Headers(init.headers).get('Idempotency-Key'),
        body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
      });
      return Response.json({ run_id: 'run-example' }, { status: 202 });
    });
    const scope = { projectId: 'project-123', environmentId: 'env/preview' };
    await api.startRun(scope, { service_id: 'service-456', ref: 'main' }, 'test-request-key');
    await api.setProjectGroupAccess(scope.projectId, 'group-789', ['run.create']);
    return requests;
  });
  expect(captured).toEqual([
    { path: '/v1/projects/project-123/environments/env%2Fpreview/runs', method: 'POST', key: 'test-request-key', body: { service_id: 'service-456', ref: 'main' } },
    { path: '/v1/projects/project-123/group-access/group-789', method: 'PUT', key: null, body: { capabilities: ['run.create'] } },
  ]);
});
