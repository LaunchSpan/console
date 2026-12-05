import type {
  CanvasLayout, Collection, Configuration, Deployment, Detection, DraftChange,
  Environment, Filters, GitHubRepository, Group, GroupDirectory, Health, Identity, LogEntry, Member, Metrics, Operation, PlatformHealth,
  Organization, Plan, Project, ProjectGrant, ProjectGroup, Run, Scope, Service,
} from './types';

export const demoMode = import.meta.env.VITE_DEMO_MODE === 'true'
  || (import.meta.env.DEV && !import.meta.env.VITE_API_BASE_URL && import.meta.env.VITE_DEMO_MODE !== 'false');

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
type Transport = (path: string, init: RequestInit) => Promise<Response>;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const transport: Transport = async (path, init) => {
  if (demoMode) {
    const { demoTransport } = await import('./demo');
    return demoTransport(path, init);
  }
  return fetch(baseUrl + path, { ...init, credentials: 'include' });
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public requestId?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function ensureOk(response: Response) {
  if (response.ok) return;
  const body = await response.json().catch(() => ({}));
  throw new ApiError(
    response.status,
    body.code ?? `HTTP_${response.status}`,
    body.message ?? response.statusText ?? 'The request failed.',
    body.request_id ?? response.headers.get('X-Request-ID') ?? undefined,
  );
}

export const projectPath = (id: string) => '/v1/projects/' + encodeURIComponent(id);
export const environmentPath = (scope: Scope) => projectPath(scope.projectId) + '/environments/' + encodeURIComponent(scope.environmentId);
const servicePath = (scope: Scope, id: string) => environmentPath(scope) + '/services/' + encodeURIComponent(id);
const organizationPath = (id: string) => '/v1/organizations/' + encodeURIComponent(id);
const detailPath = (path: string, id: string) => path + '/' + encodeURIComponent(id);

export function withQuery(path: string, filters: Filters = {}) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') query.set(name, String(value));
  }
  return query.size ? path + '?' + query.toString() : path;
}

export function createApi(send: Transport) {
  async function request<T>(path: string, method: Method, body?: unknown, signal?: AbortSignal, key?: string): Promise<T> {
    const headers = new Headers({ Accept: 'application/json' });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (key) headers.set('Idempotency-Key', key);
    const response = await send(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
    await ensureOk(response);
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  }

  const get = <T>(path: string, signal?: AbortSignal) => request<T>(path, 'GET', undefined, signal);
  const list = async <T>(path: string, filters?: Filters, signal?: AbortSignal): Promise<Collection<T>> => {
    const result = await get<Collection<T> | T[]>(withQuery(path, filters), signal);
    return Array.isArray(result) ? { items: result } : result;
  };
  const enqueue = <T>(path: string, body?: unknown, key: string = crypto.randomUUID()) => request<T>(path, 'POST', body, undefined, key);
  const env = (scope: Scope, path: string) => environmentPath(scope) + '/' + path;

  return {
    me: (signal?: AbortSignal) => get<Identity>('/v1/me', signal),
    platformHealth: (signal?: AbortSignal) => get<PlatformHealth>('/v1/health', signal),
    organizations: (signal?: AbortSignal) => list<Organization>('/v1/organizations', undefined, signal),
    projects: (id: string, signal?: AbortSignal) => list<Project>('/v1/projects', { organization_id: id }, signal),
    createProject: (body: { organization_id: string; name: string; slug: string }) =>
      request<Project>('/v1/projects', 'POST', body),
    members: (id: string, signal?: AbortSignal) => list<Member>(organizationPath(id) + '/members', undefined, signal),
    addMember: (id: string, email: string) => request<Member>(organizationPath(id) + '/members', 'POST', { email }),
    removeMember: (org: string, member: string) => request<void>(detailPath(organizationPath(org) + '/members', member), 'DELETE'),
    changeMemberRole: (org: string, member: string, role: 'ADMIN' | 'MEMBER') =>
      request<Member>(detailPath(organizationPath(org) + '/members', member), 'PATCH', { role }),
    groups: (id: string, signal?: AbortSignal) => get<GroupDirectory<Group>>(organizationPath(id) + '/groups', signal),
    createGroup: (id: string, body: { name: string; description: string }) =>
      request<Group>(organizationPath(id) + '/groups', 'POST', body),
    updateGroup: (id: string, group: string, body: { name: string; description: string }) =>
      request<Group>(detailPath(organizationPath(id) + '/groups', group), 'PATCH', body),
    deleteGroup: (id: string, group: string) =>
      request<void>(detailPath(organizationPath(id) + '/groups', group), 'DELETE'),
    addGroupMember: (id: string, group: string, membership: string) =>
      request<void>(detailPath(detailPath(organizationPath(id) + '/groups', group) + '/members', membership), 'PUT'),
    removeGroupMember: (id: string, group: string, membership: string) =>
      request<void>(detailPath(detailPath(organizationPath(id) + '/groups', group) + '/members', membership), 'DELETE'),
    setOrganizationGroupAccess: (id: string, group: string, capabilities: string[]) =>
      request<void>(detailPath(organizationPath(id) + '/groups', group) + '/access', 'PUT', { capabilities }),
    projectGroupAccess: (id: string, signal?: AbortSignal) =>
      get<GroupDirectory<ProjectGroup>>(projectPath(id) + '/group-access', signal),
    setProjectGroupAccess: (id: string, group: string, capabilities: string[]) =>
      request<void>(detailPath(projectPath(id) + '/group-access', group), 'PUT', { capabilities }),
    revokeProjectGroupAccess: (id: string, group: string) =>
      request<void>(detailPath(projectPath(id) + '/group-access', group), 'DELETE'),
    grants: (id: string, signal?: AbortSignal) => list<ProjectGrant>(projectPath(id) + '/access', undefined, signal),
    grantDeveloper: (project: string, member: string) => request<void>(detailPath(projectPath(project) + '/access', member), 'PUT'),
    revokeDeveloper: (project: string, member: string) => request<void>(detailPath(projectPath(project) + '/access', member), 'DELETE'),
    environments: (id: string, signal?: AbortSignal) => list<Environment>(projectPath(id) + '/environments', undefined, signal),
    createEnvironment: (id: string, body: { slug: string; kind: Environment['kind']; ttl_seconds?: number; source_environment_id?: string }) =>
      request<Environment>(projectPath(id) + '/environments', 'POST', body),
    repositories: (id: string, signal?: AbortSignal) => list<GitHubRepository>(projectPath(id) + '/github-connections', undefined, signal),
    snapshot: (scope: Scope, signal?: AbortSignal) => get<import('./types').Snapshot>(environmentPath(scope), signal),
    saveLayout: (scope: Scope, nodes: CanvasLayout['nodes']) => request<CanvasLayout>(env(scope, 'canvas-layout'), 'PUT', { nodes }),
    connectRepository: (project: string, repository_id: string) =>
      request<{ repository_id: string }>(projectPath(project) + '/github-connections', 'POST', { repository_id }),
    registerService: (scope: Scope, body: { slug: string; kind: Service['kind']; repository_id: string }) =>
      request<Service>(env(scope, 'services'), 'POST', body),
    detect: (scope: Scope, service: string, commit_sha: string, key?: string) =>
      enqueue<{ detection_id: string }>(servicePath(scope, service) + '/detections', { commit_sha }, key),
    detection: (scope: Scope, service: string, id: string, signal?: AbortSignal) =>
      get<Detection>(detailPath(servicePath(scope, service) + '/detections', id), signal),
    configuration: (scope: Scope, service: string, signal?: AbortSignal) =>
      get<Configuration>(servicePath(scope, service) + '/configuration', signal),
    saveRevision: (scope: Scope, service: string, kind: 'application' | 'pipeline', expected_revision: number | null, spec: Record<string, unknown>) =>
      request<{ revision_id: string }>(servicePath(scope, service) + '/' + kind + '-revisions', 'POST', { expected_revision, spec }),
    health: (scope: Scope, service: string, signal?: AbortSignal) => get<Health>(servicePath(scope, service) + '/health', signal),
    runs: (scope: Scope, filters?: Filters, signal?: AbortSignal) => list<Run>(env(scope, 'runs'), filters, signal),
    run: (scope: Scope, id: string, signal?: AbortSignal) => get<Run>(detailPath(env(scope, 'runs'), id), signal),
    startRun: (scope: Scope, body: { service_id: string; ref?: string; commit_sha?: string }, key?: string) =>
      enqueue<{ run_id: string }>(env(scope, 'runs'), body, key),
    retryRun: (scope: Scope, id: string, key?: string) => enqueue<{ run_id: string }>(detailPath(env(scope, 'runs'), id) + '/retry', undefined, key),
    deployments: (scope: Scope, filters?: Filters, signal?: AbortSignal) => list<Deployment>(env(scope, 'deployments'), filters, signal),
    deployment: async (scope: Scope, id: string, serviceId?: string, signal?: AbortSignal) => {
      let cursor: string | undefined;
      const visited = new Set<string>();
      do {
        const page = await list<Deployment>(env(scope, 'deployments'), { cursor, service_id: serviceId }, signal);
        const release = page.items.find(item => item.id === id);
        if (release) return release;
        cursor = page.next_cursor ?? undefined;
        if (!cursor || visited.has(cursor)) break;
        visited.add(cursor);
      } while (true);
      throw new ApiError(404, 'NOT_FOUND', 'This release is unavailable in the selected environment.');
    },
    rollback: (scope: Scope, id: string, key?: string) =>
      enqueue<{ operation_id: string }>(detailPath(env(scope, 'deployments'), id) + '/rollback', undefined, key),
    plans: (scope: Scope, filters?: Filters, signal?: AbortSignal) => list<Plan>(env(scope, 'plans'), filters, signal),
    plan: (scope: Scope, id: string, signal?: AbortSignal) => get<Plan>(detailPath(env(scope, 'plans'), id), signal),
    createPlan: (scope: Scope, base_environment_revision: number, changes: DraftChange[], key?: string) =>
      enqueue<{ plan_id: string }>(env(scope, 'plans'), { base_environment_revision, changes }, key),
    approvePlan: (scope: Scope, id: string, plan_checksum: string, environmentSlug?: string, key?: string) => {
      const destroy_confirmation = environmentSlug === undefined ? undefined
        : { environment_slug: environmentSlug, data_impact_confirmed: true };
      return enqueue<{ operation_id: string }>(detailPath(env(scope, 'plans'), id) + '/approve', { plan_checksum, destroy_confirmation }, key);
    },
    rejectPlan: (scope: Scope, id: string, reason?: string) =>
      request<Plan>(detailPath(env(scope, 'plans'), id) + '/reject', 'POST', reason ? { reason } : undefined),
    operation: (scope: Scope, id: string, signal?: AbortSignal) => get<Operation>(detailPath(env(scope, 'operations'), id), signal),
    retryOperation: (scope: Scope, id: string, key?: string) =>
      enqueue<{ operation_id: string }>(detailPath(env(scope, 'operations'), id) + '/retry', undefined, key),
    logs: (scope: Scope, filters?: Filters, signal?: AbortSignal) => list<LogEntry>(env(scope, 'logs'), filters, signal),
    metrics: (scope: Scope, filters?: Filters, signal?: AbortSignal) => get<Metrics>(withQuery(env(scope, 'metrics'), filters), signal),
    async stream(path: string, signal: AbortSignal, lastId: string | undefined, onEvent: (data: string, event: string, id?: string) => void, onOpen?: () => void) {
      const headers = new Headers({ Accept: 'text/event-stream' });
      if (lastId) headers.set('Last-Event-ID', lastId);
      const response = await send(path, { headers, method: 'GET', signal, cache: 'no-store' });
      await ensureOk(response);
      if (!response.body || !response.headers.get('Content-Type')?.includes('text/event-stream')) {
        throw new Error('The API did not return an event stream.');
      }
      onOpen?.();
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      let data: string[] = [];
      let event = 'message';
      let eventId: string | undefined;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += chunk.value;
          let newline = buffer.search(/[\r\n]/);
          while (newline >= 0 && !(newline === buffer.length - 1 && buffer[newline] === '\r')) {
            const line = buffer.slice(0, newline);
            const separator = buffer.slice(newline, newline + 2) === '\r\n' ? 2 : 1;
            buffer = buffer.slice(newline + separator);
            const [field, ...rest] = line.split(':');
            const value = rest.join(':').replace(/^ /, '');
            if (!line) {
              if (data.length) onEvent(data.join('\n'), event, eventId);
              data = [];
              event = 'message';
              eventId = undefined;
            } else if (field === 'data') {
              data.push(value);
            } else if (field === 'event') {
              event = value;
            } else if (field === 'id' && !value.includes('\0')) {
              eventId = value;
            }
            newline = buffer.search(/[\r\n]/);
          }
        }
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    },
  };
}

export const api = createApi(transport);
