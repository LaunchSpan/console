import type {
  CanvasLayout, Configuration, Deployment, Detection, DraftChange, GraphEdge, GraphNode, Group,
  Health, Identity, LogEntry, Member, Metrics, Operation, OrgRole, Plan, Project, ProjectRole, Run, Snapshot,
} from './types';
import { permission as p } from './permissions';
import { specSection } from '../serviceConfiguration';

const demoTime = new Date(Date.now() - 5 * 60000).toISOString();
const dateNow = () => new Date().toISOString();
const orgId = 'org-studio';
const identities: Record<ProjectRole, Identity> = {
  OWNER: { id: 'u-tan', display_name: 'Tan Phan', email: 'tan@example.test' },
  ADMIN: { id: 'u-linh', display_name: 'Linh Tran', email: 'linh@example.test' },
  DEVELOPER: { id: 'u-mai', display_name: 'Mai Nguyen', email: 'mai@example.test' },
  VIEWER: { id: 'u-an', display_name: 'An Le', email: 'an@example.test' },
};

const releaseOperator: Identity = { id: 'u-dung', display_name: 'Dung Tran', email: 'dung@example.test' };
const currentIdentity: Identity = { ...identities.OWNER, capabilities: [p.readPlatformHealth] };
const viewer = [p.readEnvironment, p.readConfiguration, p.readRuns, p.readDeployments, p.readLogs, p.readMetrics, p.readPlans, p.readOperations];
const developer = [...viewer, p.createEnvironment, p.editCanvas, p.connectRepository, p.createService,
  p.detectService, p.editApplication, p.editPipeline, p.startRun, p.retryRun, p.rollback, p.createPlan];
const adminCapabilities = [p.createProject, p.readMembers, p.addMember, p.removeMember,
  p.readGroups, p.createGroup, p.editGroup, p.deleteGroup, p.manageGroupMembers, p.manageOrgGroupAccess];
const orgCapabilities = () => [...new Set([
  ...(orgRole() === 'OWNER' ? [...adminCapabilities, p.changeMemberRole] : orgRole() === 'ADMIN' ? adminCapabilities : []),
  ...currentGroups().flatMap(group => group.capabilities),
])];
const currentMembership = () => members.find(member => member.user_id === currentIdentity.id);
const orgRole = (): OrgRole => {
  const membershipRole = currentMembership()?.role;
  return membershipRole === 'OWNER' || membershipRole === 'ADMIN' ? membershipRole : 'MEMBER';
};
const projects: Omit<Project, 'role'>[] = [
  { id: 'project-recipes', organization_id: orgId, slug: 'what-eat-today', name: 'what-eat-today' },
  { id: 'project-inventory', organization_id: orgId, slug: 'inventory-api', name: 'inventory-api' },
];
const members: Member[] = Object.entries(identities).map(([key, identity]) => ({
  id: 'm-' + identity.id, user_id: identity.id, display_name: identity.display_name,
  email: identity.email, role: key === 'OWNER' || key === 'ADMIN' ? key : 'MEMBER',
}));
members.push({ id: 'm-u-dung', user_id: releaseOperator.id, display_name: releaseOperator.display_name, email: releaseOperator.email, role: 'MEMBER' });
const groups: Group[] = [
  { id: 'group-release', name: 'Release operators', description: 'Build and run delivery pipelines.', membership_ids: ['m-u-dung'], capabilities: [] },
  { id: 'group-quality', name: 'Quality assurance', description: 'Review releases and operational signals.', membership_ids: ['m-u-an'], capabilities: [] },
];
const groupProjectGrants = new Map<string, Map<string, string[]>>([
  ['project-recipes', new Map([['group-release', [p.startRun, p.retryRun]]])],
]);
const orgPermissionOptions = [
  { id: p.createProject, label: 'Create projects' },
  { id: p.readMembers, label: 'Read organization members' },
  { id: p.readGroups, label: 'Read organization groups' },
];
const projectPermissionOptions = [
  { id: p.createEnvironment, label: 'Create environments' },
  { id: p.editCanvas, label: 'Edit Canvas layout' },
  { id: p.connectRepository, label: 'Connect repositories' },
  { id: p.createService, label: 'Create services' },
  { id: p.detectService, label: 'Detect build configuration' },
  { id: p.editApplication, label: 'Edit application configuration' },
  { id: p.editPipeline, label: 'Edit pipelines' },
  { id: p.startRun, label: 'Run pipelines' },
  { id: p.retryRun, label: 'Retry pipeline runs' },
  { id: p.rollback, label: 'Request rollbacks' },
  { id: p.createPlan, label: 'Create infrastructure plans' },
];
function currentGroups() {
  const membership = currentMembership();
  return membership ? groups.filter(group => group.membership_ids.includes(membership.id)) : [];
}
function projectGroupCapabilities(project: string) {
  const assignments = groupProjectGrants.get(project);
  return currentGroups().flatMap(group => assignments?.get(group.id) ?? []);
}
const grants = new Map<string, Set<string>>([
  ['project-recipes', new Set(['m-u-mai'])],
]);
const projectRole = (project: string): ProjectRole =>
  orgRole() !== 'MEMBER' ? orgRole() as ProjectRole
    : grants.get(project)?.has('m-' + currentIdentity.id) ? 'DEVELOPER' : 'VIEWER';

function projectCapabilities(project: string) {
  const preset = projectRole(project);
  const inherited = [...viewer, ...projectGroupCapabilities(project)];
  if (preset === 'VIEWER') return [...new Set(inherited)];
  if (preset === 'DEVELOPER') return [...new Set([...developer, ...inherited])];
  return [...developer, p.readProjectAccess, p.grantProjectAccess, p.revokeProjectAccess,
    p.readProjectGroupAccess, p.manageProjectGroupAccess, p.destroyEnvironment, p.approvePlan, p.rejectPlan];
}

function projectLabel(project: string) {
  const base = projectRole(project);
  return base === 'VIEWER' ? currentGroups().find(group => groupProjectGrants.get(project)?.get(group.id)?.length)?.name ?? base : base;
}

const healthy: Health = {
  status: 'HEALTHY', observed_at: demoTime, desired_tasks: 2, healthy_tasks: 2,
  running_tasks: 2, active_deployment_id: 'deploy-18', endpoint_url: 'https://recipes.apps.example.test',
};
const topology: GraphNode[] = [
  { id: 'edge', name: 'Shared ALB', kind: 'gateway', status: 'READY', detail: 'HTTPS ingress' },
  { id: 'svc-recipes', name: 'recipes-api', kind: 'http', status: 'HEALTHY', service_id: 'svc-recipes', detail: 'ECS Fargate' },
  { id: 'db-recipes', name: 'recipes-db', kind: 'postgres', status: 'READY', resource_id: 'db-recipes', detail: 'PostgreSQL' },
  { id: 'cache-recipes', name: 'recipes-cache', kind: 'redis', status: 'READY', resource_id: 'cache-recipes', detail: 'Redis' },
  { id: 'storage-recipes', name: 'recipe-assets', kind: 's3', status: 'READY', resource_id: 'storage-recipes', detail: 'Amazon S3' },
];

const topologyEdges: GraphEdge[] = [
  { id: 'ingress', source: 'edge', target: 'svc-recipes', kind: 'route', label: 'HTTPS' },
  { id: 'bind-db', source: 'svc-recipes', target: 'db-recipes', kind: 'binding', binding_id: 'bind-db', label: '5432', status: 'READY' },
  { id: 'bind-cache', source: 'svc-recipes', target: 'cache-recipes', kind: 'binding', binding_id: 'bind-cache', label: '6379', status: 'READY' },
  { id: 'bind-assets', source: 'svc-recipes', target: 'storage-recipes', kind: 'binding', binding_id: 'bind-assets', label: 'IAM', status: 'READY' },
];

interface DemoEnvironment {
  snapshot: Snapshot;
  runs: Run[];
  deployments: Deployment[];
  plans: Plan[];
  drafts: Map<string, DraftChange[]>;
  operations: Map<string, Operation>;
  logs: LogEntry[];
  configurations: Map<string, Configuration>;
  detections: Map<string, Detection & { service_id: string }>;
}

function emptyEnvironment(id: string, slug: string, kind: Snapshot['kind'], expires_at?: string): DemoEnvironment {
  return {
    snapshot: { id, slug, kind, expires_at, environment_revision: 1, desired_revision: 1, event_cursor: '0',
      services: [], graph: { nodes: [], edges: [] }, canvas_layout: { nodes: {} } },
    runs: [], deployments: [], plans: [], drafts: new Map(), operations: new Map(), logs: [],
    configurations: new Map(), detections: new Map(),
  };
}

const recipes = emptyEnvironment('env-recipes-dev', 'dev', 'DEV');
Object.assign(recipes.snapshot, {
  environment_revision: 7, desired_revision: 5, observed_at: demoTime,
  services: [{ id: 'svc-recipes', slug: 'recipes-api', kind: 'HTTP', repository_id: 'repo-recipes',
    repository: 'launchspan/what-eat-today', default_branch: 'main', active_deployment_id: 'deploy-18', health: healthy }],
  graph: { nodes: topology, edges: topologyEdges },
  canvas_layout: { nodes: {
    edge: { x: 0, y: 140 }, 'svc-recipes': { x: 267, y: 140 },
    'db-recipes': { x: 550, y: 0 }, 'cache-recipes': { x: 550, y: 140 }, 'storage-recipes': { x: 550, y: 280 },
  }},
});
recipes.configurations.set('svc-recipes', {
  application_revision: 3,
  pipeline_revision: 2,
  application_spec: {
    source: { repository_id: 'repo-recipes', branch: 'main' },
    build: { provider: 'dockerfile', root_directory: 'backend' },
    runtime: { port: 3000, healthcheck: '/health', cpu: 256, memory_mib: 512,
      variables: { APP_ENV: 'dev' }, secret_references: { DATABASE_URL: 'secret-recipes-db' } },
  },
  pipeline_spec: {
    name: 'recipes-ci-cd', application_spec_revision: 3,
    trigger: { event: 'push', branches: ['main'] },
    stages: [
      { id: 'checkout', type: 'checkout' },
      { id: 'test', type: 'command', command: 'npm test', timeout_seconds: 300 },
      { id: 'build', type: 'container_build' },
      { id: 'push', type: 'registry_push' },
      { id: 'infra_check', type: 'infrastructure_validation' },
      { id: 'deploy', type: 'ecs_deployment' },
      { id: 'health', type: 'healthcheck' },
    ],
  },
});
const seedRun: Run = {
  id: 'run-18', service_id: 'svc-recipes', commit_sha: '7fa2e91f602ef937f9ad68d41e971d04f7e6cdc2',
  ref: 'main', trigger: 'push', created_at: demoTime, status: 'SUCCEEDED',
  application_revision: 3, pipeline_revision: 2,
  deployment_id: 'deploy-18',
  stages: ['Checkout', 'Install', 'Test', 'Build', 'Deploy', 'Health check'].map(name => ({ name, status: 'SUCCEEDED' })),
  image_digest: 'sha256:' + '38cfaa10'.repeat(8),
};
recipes.runs.push(seedRun, { ...seedRun, id: 'run-17', status: 'FAILED', deployment_id: null, reason: 'Tests returned exit code 1.',
  stages: [{ name: 'Checkout', status: 'SUCCEEDED' }, { name: 'Test', status: 'FAILED', reason: 'Exit code 1' }] },
  { ...seedRun, id: 'run-16', deployment_id: 'deploy-16', commit_sha: '0cba246', created_at: '2026-12-04T14:03:00Z' });
recipes.deployments.push({
  id: 'deploy-18', service_id: 'svc-recipes', run_id: seedRun.id, status: 'HEALTHY',
  commit_sha: seedRun.commit_sha, created_at: demoTime, image_digest: seedRun.image_digest, endpoint_url: healthy.endpoint_url,
}, {
  id: 'deploy-16', service_id: 'svc-recipes', run_id: 'run-16', status: 'HEALTHY', can_rollback: true,
  commit_sha: '0cba246', created_at: '2026-12-04T14:03:00Z', image_digest: 'sha256:' + '2d9ae010'.repeat(8),
});
recipes.plans.push({
  id: 'plan-07', kind: 'CHANGE', status: 'APPROVED', base_environment_revision: 6,
  created_at: demoTime, plan_checksum: 'e50ed1cb'.repeat(8), operation_id: 'op-07',
  changes: [{ target: 'recipes-cache', action: 'create_resource', after: { kind: 'redis' }, rollout_required: true }],
});
recipes.operations.set('op-07', {
  id: 'op-07', status: 'SUCCEEDED',
  steps: ['Provision Redis', 'Configure binding', 'Roll out service', 'Verify connection'].map(name => ({ name, status: 'SUCCEEDED' })),
});
[
  ['build', 'Checkout 7fa2e91 on main'],
  ['build', 'Test suite passed (24 tests)'],
  ['build', 'Pushed container image to ECR'],
  ['runtime', 'recipes-api listening on port 3000'],
  ['runtime', 'PostgreSQL and Redis connections ready'],
  ['runtime', 'GET /health — 200'],
].forEach(([source, message], i) => recipes.logs.push({
  id: 'log-' + i, timestamp: new Date(Date.parse(demoTime) + i * 1000).toISOString(),
  level: 'INFO', source, message, service_id: 'svc-recipes', run_id: 'run-18', deployment_id: 'deploy-18',
}));

recipes.logs.push({
  id: 'log-test-failed', timestamp: new Date(Date.parse(demoTime) - 60000).toISOString(),
  level: 'ERROR', source: 'build', message: 'Test command exited with code 1', service_id: 'svc-recipes', run_id: 'run-17',
});

const environments = new Map<string, DemoEnvironment[]>([
  ['project-recipes', [recipes, emptyEnvironment('env-recipes-preview', 'preview-42', 'PREVIEW', '2026-12-06T08:42:00Z')]],
  ['project-inventory', [emptyEnvironment('env-inventory-dev', 'dev', 'DEV')]],
]);
const connected = new Map([['project-recipes', new Set(['repo-recipes'])]]);
const repositories = [
  { id: 'repo-recipes', full_name: 'launchspan/what-eat-today', default_branch: 'main' },
  { id: 'repo-inventory', full_name: 'launchspan/inventory-api', default_branch: 'main' },
];
const json = (value: unknown, status = 200) => Response.json(value, { status });
const error = (status: number, code: string, message: string) => json({ code, message, request_id: 'demo-' + newId() }, status);
const missing = () => error(404, 'NOT_FOUND', 'The requested item was not found in this scope.');
const forbidden = () => error(403, 'FORBIDDEN', 'Your role cannot perform this action.');
const invalid = (message: string) => error(422, 'VALIDATION_FAILED', message);
const noContent = () => new Response(null, { status: 204 });
const newId = () => Math.random().toString(36).slice(2, 10);

interface Subscriber { send: (id: string, data: unknown) => void; filter: (data: LogEntry) => boolean }
const live = new Map<string, Set<Subscriber>>();

function publish(data: DemoEnvironment, type: string, message: string) {
  const id = String(Number(data.snapshot.event_cursor ?? 0) + 1);
  data.snapshot.event_cursor = id;
  for (const sub of live.get(data.snapshot.id + '/events') ?? []) sub.send(id, { type, message, observed_at: dateNow() });
}

function addLog(data: DemoEnvironment, entry: Omit<LogEntry, 'timestamp' | 'id'>) {
  const item = { ...entry, timestamp: dateNow(), id: newId() };
  data.logs.push(item);
  for (const sub of live.get(data.snapshot.id + '/logs') ?? []) {
    if (sub.filter(item)) sub.send(item.id, item);
  }
}

const logFields = ['source', 'service_id', 'run_id', 'deployment_id', 'operation_id'] as const;
function matchesLog(entry: LogEntry, query: URLSearchParams) {
  return logFields.every(field => !query.has(field) || query.get(field) === entry[field])
    && (!query.has('from') || entry.timestamp >= query.get('from')!)
    && (!query.has('to') || entry.timestamp <= query.get('to')!);
}

function stream(channel: string, query: URLSearchParams, signal?: AbortSignal | null) {
  const encoder = new TextEncoder();
  const group = live.get(channel) ?? new Set<Subscriber>();
  live.set(channel, group);
  let remove: () => void = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const subscription = {
        send: (id: string, data: unknown) => controller.enqueue(encoder.encode(`id: ${id}\ndata: ${JSON.stringify(data)}\n\n`)),
        filter: (data: LogEntry) => matchesLog(data, query),
      };
      group.add(subscription);
      controller.enqueue(encoder.encode(': connected\n\n'));
      remove = () => { group.delete(subscription); signal?.removeEventListener('abort', abort); };
      function abort() { remove(); controller.close(); }
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    },
    cancel() { remove(); },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

function startRun(data: DemoEnvironment, serviceId: string, ref: string, commitSha?: string, previous?: Run) {
  const service = data.snapshot.services.find(item => item.id === serviceId);
  if (!service) return missing();
  const configuration = data.configurations.get(serviceId);
  const run: Run = {
    id: 'run-' + newId(), service_id: serviceId, status: 'QUEUED', ref, commit_sha: commitSha ?? newId(),
    created_at: dateNow(), trigger: previous ? 'retry' : 'manual',
    application_revision: previous ? previous.application_revision : configuration?.application_revision ?? undefined,
    pipeline_revision: previous ? previous.pipeline_revision : configuration?.pipeline_revision ?? undefined,
    stages: ['Checkout', 'Test', 'Build', 'Push image', 'Deploy', 'Health check'].map(name => ({ name, status: 'QUEUED' })),
  };
  data.runs.unshift(run);
  const deploymentId = 'deploy-' + newId();
  publish(data, 'run.queued', 'Pipeline queued');
  run.stages?.forEach((step, index, steps) => setTimeout(() => {
    run.status = index === steps.length - 1 ? 'SUCCEEDED' : 'RUNNING';
    step.status = 'SUCCEEDED';
    step.completed_at = dateNow();
    addLog(data, { source: index < 4 ? 'build' : 'runtime', level: 'INFO', service_id: serviceId,
      run_id: run.id, deployment_id: index >= 4 ? deploymentId : undefined, message: step.name + ' completed' });
    if (run.status === 'SUCCEEDED') {
      const deployment: Deployment = {
        id: deploymentId, service_id: serviceId, run_id: run.id, commit_sha: run.commit_sha,
        status: 'HEALTHY', created_at: dateNow(), endpoint_url: service.kind === 'HTTP' ? `https://${service.slug}.apps.example.test` : null,
      };
      data.deployments.filter(item => item.service_id === serviceId).forEach(item => { item.can_rollback = true; });
      data.deployments.unshift(deployment);
      run.deployment_id = deployment.id;
      service.active_deployment_id = deployment.id;
      service.health = { status: 'HEALTHY', observed_at: dateNow(), desired_tasks: 1, running_tasks: 1, healthy_tasks: 1,
        active_deployment_id: deployment.id, endpoint_url: deployment.endpoint_url };
      const node = data.snapshot.graph.nodes.find(item => item.service_id === serviceId);
      if (node) node.status = 'HEALTHY';
      data.snapshot.observed_at = dateNow();
    }
    publish(data, 'run.updated', step.name + ' completed');
  }, (index + 1) * 550));
  return json({ run_id: run.id }, 202);
}

function applyDraft(data: DemoEnvironment, draft: DraftChange[]) {
  const graph = data.snapshot.graph;
  for (const change of draft) {
    switch (change.type) {
      case 'create_resource': {
        const id = 'resource-' + newId();
        graph.nodes.push({ id, resource_id: id, name: change.name, kind: change.kind, status: 'READY' });
        break;
      }
      case 'bind_resource': {
        const target = graph.nodes.find(node => 'resource_name' in change
          ? node.name === change.resource_name : node.resource_id === change.resource_id);
        const source = graph.nodes.find(node => node.service_id === change.service_id);
        if (source && target) {
          const id = 'binding-' + newId();
          graph.edges.push({ id, source: source.id, target: target.id, binding_id: id, status: 'READY', kind: 'binding' });
        }
        break;
      }
      case 'set_replicas': {
        const service = data.snapshot.services.find(item => item.id === change.service_id);
        if (service?.health) {
          service.health.desired_tasks = change.replicas;
          service.health.running_tasks = change.replicas;
          service.health.healthy_tasks = change.replicas;
        }
        break;
      }
      case 'unbind_resource':
        graph.edges = graph.edges.filter(edge => edge.binding_id !== change.binding_id);
        break;
      case 'delete_resource': {
        const node = graph.nodes.find(item => item.resource_id === change.resource_id);
        graph.nodes = graph.nodes.filter(item => item !== node);
        graph.edges = graph.edges.filter(edge => edge.target !== node?.id);
        if (node) delete data.snapshot.canvas_layout.nodes[node.id];
        break;
      }
      case 'destroy_environment':
        data.snapshot.services = [];
        data.snapshot.graph = { nodes: [], edges: [] };
        data.snapshot.canvas_layout = { nodes: {} };
        break;
    }
  }
  data.snapshot.environment_revision++;
  data.snapshot.desired_revision = (data.snapshot.desired_revision ?? 0) + 1;
  data.snapshot.observed_at = dateNow();
}

function groupAccessValues(value: unknown, options: { id: string }[], current: string[]) {
  if (!Array.isArray(value) || !value.every(item => typeof item === 'string')) return undefined;
  const locked = current.filter(item => !options.some(option => option.id === item));
  if (locked.some(item => !value.includes(item))
    || value.some(item => !locked.includes(item) && !options.some(option => option.id === item))) return undefined;
  return [...new Set<string>(value)];
}

function routeOrganizationGroups(method: string, groupId: string | undefined, resource: string | undefined,
  membershipId: string | undefined, body: { name?: string; description?: string; capabilities?: unknown }) {
  const caps = orgCapabilities();
  const grantable = caps.includes(p.manageOrgGroupAccess) ? orgPermissionOptions : [];
  if (!groupId && method === 'GET') return caps.includes(p.readGroups) ? json({ items: groups, grantable_capabilities: grantable }) : forbidden();
  if (!groupId && method === 'POST') {
    if (!caps.includes(p.createGroup)) return forbidden();
    if (!body.name?.trim() || groups.some(group => group.name.toLowerCase() === body.name?.trim().toLowerCase())) {
      return invalid('Use an available group name.');
    }
    const group: Group = { id: 'group-' + newId(), name: body.name.trim(), description: body.description, membership_ids: [], capabilities: [] };
    groups.push(group);
    return json(group, 201);
  }

  const group = groups.find(item => item.id === groupId);
  if (!group) return missing();
  if (!resource && method === 'PATCH') {
    if (!caps.includes(p.editGroup)) return forbidden();
    if (!body.name?.trim() || groups.some(item => item !== group && item.name.toLowerCase() === body.name?.trim().toLowerCase())) {
      return invalid('Use an available group name.');
    }
    group.name = body.name.trim();
    group.description = body.description;
    return json(group);
  }
  if (!resource && method === 'DELETE') {
    if (!caps.includes(p.deleteGroup)) return forbidden();
    groups.splice(groups.indexOf(group), 1);
    for (const assignments of groupProjectGrants.values()) assignments.delete(group.id);
    return noContent();
  }
  if (resource === 'members' && membershipId && ['PUT', 'DELETE'].includes(method)) {
    if (!caps.includes(p.manageGroupMembers)) return forbidden();
    if (!members.some(member => member.id === membershipId)) return missing();
    const ids = new Set(group.membership_ids);
    if (method === 'PUT') ids.add(membershipId);
    else ids.delete(membershipId);
    group.membership_ids = [...ids];
    return noContent();
  }
  if (resource === 'access' && method === 'PUT') {
    if (!caps.includes(p.manageOrgGroupAccess)) return forbidden();
    const selected = groupAccessValues(body.capabilities, grantable, group.capabilities);
    if (!selected) return invalid('Choose permissions that can be delegated in this organization.');
    group.capabilities = selected;
    return noContent();
  }
  return missing();
}

function routeProjectGroups(project: string, method: string, groupId: string | undefined, values: unknown) {
  const caps = projectCapabilities(project);
  const assignments = groupProjectGrants.get(project) ?? new Map<string, string[]>();
  const grantable = caps.includes(p.manageProjectGroupAccess) ? projectPermissionOptions : [];
  if (!groupId && method === 'GET') {
    if (!caps.includes(p.readProjectGroupAccess)) return forbidden();
    return json({ items: groups.map(({ id, name, description }) => ({
      id, name, description, capabilities: assignments.get(id) ?? [],
    })), grantable_capabilities: grantable });
  }
  if (!groupId || !groups.some(group => group.id === groupId)) return missing();
  if (!caps.includes(p.manageProjectGroupAccess)) return forbidden();
  const current = assignments.get(groupId) ?? [];
  if (method === 'PUT') {
    const selected = groupAccessValues(values, grantable, current);
    if (!selected) return invalid('Choose permissions that can be delegated on this project.');
    if (selected.length) assignments.set(groupId, selected);
    else assignments.delete(groupId);
  } else if (method === 'DELETE') {
    if (current.some(value => !grantable.some(option => option.id === value))) return forbidden();
    assignments.delete(groupId);
  } else return missing();
  groupProjectGrants.set(project, assignments);
  return noContent();
}

async function route(path: string, init: RequestInit): Promise<Response> {
  const url = new URL(path, 'https://demo.example.test');
  const [, , category, projectId, group, environmentId, section, recordId, action, subId] =
    url.pathname.split('/').map(decodeURIComponent);
  const method = init.method ?? 'GET';
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const admin = orgRole() === 'OWNER' || orgRole() === 'ADMIN';

  if (category === 'me' && method === 'GET') return json(currentIdentity);
  if (category === 'health' && method === 'GET') {
    if (projectId === 'live') return json({ status: 'live' });
    if (projectId === 'ready') return json({ status: 'ready' });
    if (projectId) return missing();
    if (!currentIdentity.capabilities?.includes(p.readPlatformHealth)) return forbidden();
    return json({ status: 'HEALTHY', observed_at: dateNow(), components: [
      { id: 'api', status: 'HEALTHY' }, { id: 'postgresql', status: 'HEALTHY' },
      { id: 'worker', status: 'HEALTHY', last_heartbeat_at: dateNow() },
    ] });
  }
  if (category === 'organizations') {
    if (!projectId && method === 'GET') return json(currentMembership()
      ? [{ id: orgId, name: 'LaunchSpan Studio', slug: 'studio', role: orgRole(), capabilities: orgCapabilities() }] : []);
    if (projectId !== orgId || !currentMembership()) return missing();
    if (group === 'groups') return routeOrganizationGroups(method, environmentId, section, recordId, body);
    if (group !== 'members') return missing();
    const caps = orgCapabilities();
    if (!caps.includes(method === 'GET' ? p.readMembers : method === 'POST' ? p.addMember : method === 'PATCH' ? p.changeMemberRole : p.removeMember)) {
      return forbidden();
    }
    if (method === 'GET') return json(members.map(member => ({
      ...member,
      can_remove: member.role === 'MEMBER',
      can_grant_developer: member.role === 'MEMBER',
      allowed_role_changes: orgRole() === 'OWNER' && member.role !== 'OWNER'
        ? [member.role === 'ADMIN' ? 'MEMBER' : 'ADMIN'] : [],
    })));
    if (method === 'POST' && !environmentId) {
      if (!body.email || members.some(item => item.email === body.email)) return invalid('Enter a new member email.');
      const member: Member = { id: 'member-' + newId(), user_id: 'user-' + newId(),
        email: body.email, display_name: body.email.split('@')[0], role: 'MEMBER' };
      members.push(member);
      return json(member, 201);
    }
    const member = members.find(item => item.id === environmentId);
    if (!member) return missing();
    if (method === 'PATCH' && orgRole() === 'OWNER' && member.role !== 'OWNER' && ['MEMBER', 'ADMIN'].includes(body.role)) {
      member.role = body.role;
      if (body.role === 'ADMIN') for (const set of grants.values()) set.delete(member.id);
      return json(member);
    }
    if (method === 'DELETE' && member.role === 'MEMBER') {
      members.splice(members.indexOf(member), 1);
      for (const set of grants.values()) set.delete(member.id);
      for (const group of groups) group.membership_ids = group.membership_ids.filter(id => id !== member.id);
      return noContent();
    }
    return forbidden();
  }

  if (category !== 'projects' || !currentMembership()) return missing();
  if (!projectId) {
    if (method === 'GET') {
      const organization = url.searchParams.get('organization_id');
      return json(projects.filter(project => !organization || organization === project.organization_id)
        .map(project => ({ ...project, role: projectLabel(project.id), capabilities: projectCapabilities(project.id) })));
    }
    if (!orgCapabilities().includes(p.createProject)) return forbidden();
    if (method !== 'POST' || body.organization_id !== orgId) return missing();
    if (!body.slug || projects.some(project => project.slug === body.slug)) return invalid('Use an available project slug.');
    const project = { id: 'project-' + newId(), organization_id: orgId, slug: body.slug, name: body.name };
    projects.push(project);
    environments.set(project.id, []);
    return json({ ...project, role: projectLabel(project.id), capabilities: projectCapabilities(project.id) }, 201);
  }
  if (!projects.some(project => project.id === projectId)) return missing();
  if (group === 'group-access') return routeProjectGroups(projectId, method, environmentId, body.capabilities);
  const capabilities = projectCapabilities(projectId);
  const actionPermissions: Record<string, string> = {
    'POST:github-connections': p.connectRepository,
    'POST:environments': p.createEnvironment,
    'PUT:canvas-layout': p.editCanvas,
    'POST:services': p.createService,
    'POST:services/detections': p.detectService,
    'POST:services/application-revisions': p.editApplication,
    'POST:services/pipeline-revisions': p.editPipeline,
    'POST:runs': p.startRun,
    'POST:runs/retry': p.retryRun,
    'POST:deployments/rollback': p.rollback,
    'POST:plans': p.createPlan,
    'POST:plans/approve': p.approvePlan,
    'POST:plans/reject': p.rejectPlan,
  };
  const required = actionPermissions[[method + ':' + (section ?? group), action].filter(Boolean).join('/')];
  if (required && !capabilities.includes(required)) return forbidden();
  const allEnvs = environments.get(projectId) ?? [];

  if (group === 'access') {
    if (!admin) return forbidden();
    const set = grants.get(projectId) ?? new Set<string>();
    grants.set(projectId, set);
    if (method === 'GET') return json([...set].map(membership_id => ({ membership_id, role: 'DEVELOPER' })));
    if (!environmentId || !members.some(item => item.id === environmentId && item.role === 'MEMBER')) return missing();
    if (method === 'PUT') set.add(environmentId);
    else if (method === 'DELETE') set.delete(environmentId);
    else return missing();
    return noContent();
  }

  if (group === 'github-connections') {
    const repos = connected.get(projectId) ?? new Set<string>();
    if (method === 'GET') {
      if (!capabilities.includes(p.connectRepository) && !capabilities.includes(p.createService)) return forbidden();
      return json({ items: repositories.filter(repo => capabilities.includes(p.connectRepository) || repos.has(repo.id))
        .map(repo => ({ ...repo, connected: repos.has(repo.id) })) });
    }
    if (method !== 'POST') return missing();
    if (!repositories.some(repo => repo.id === body.repository_id)) return invalid('Enter an authorized repository ID.');
    repos.add(body.repository_id);
    connected.set(projectId, repos);
    return json({ repository_id: body.repository_id }, 201);
  }
  if (group !== 'environments') return missing();
  if (!environmentId) {
    if (method === 'GET') return json(allEnvs.map(({ snapshot: { id, slug, kind, expires_at } }) => ({ id, slug, kind, expires_at })));
    if (method !== 'POST') return missing();
    if (!body.slug || allEnvs.some(item => item.snapshot.slug === body.slug)) return invalid('Use an available environment slug.');
    const id = 'env-' + newId();
    const expiry = body.kind === 'PREVIEW' && body.ttl_seconds ? new Date(Date.now() + body.ttl_seconds * 1000).toISOString() : undefined;
    const next = emptyEnvironment(id, body.slug, body.kind, expiry);
    const source = allEnvs.find(item => item.snapshot.id === body.source_environment_id);
    if (source) {
      for (const service of source.snapshot.services) {
        const newService = { ...service, id: 'svc-' + newId(), active_deployment_id: null,
          health: { status: 'NOT_DEPLOYED' } };
        next.snapshot.services.push(newService);
        next.snapshot.graph.nodes.push({ id: newService.id, name: newService.slug, kind: newService.kind.toLowerCase(),
          service_id: newService.id, status: 'NOT_DEPLOYED' });
        const configuration = source.configurations.get(service.id);
        if (configuration) {
          const config = structuredClone(configuration);
          for (const section of ['build', 'runtime']) {
            delete specSection(config.application_spec[section]).secret_references;
          }
          if (config.application_revision != null) config.application_revision = 1;
          if (config.pipeline_revision != null) {
            config.pipeline_revision = 1;
            config.pipeline_spec.application_spec_revision = config.application_revision;
          }
          next.configurations.set(newService.id, config);
        }
      }
    }
    allEnvs.push(next);
    return json({ id, slug: body.slug, kind: body.kind, expires_at: expiry }, 201);
  }

  const data = allEnvs.find(item => item.snapshot.id === environmentId);
  if (!data) return missing();
  const snapshot = data.snapshot;
  if (!section && method === 'GET') return json(snapshot);

  if (section === 'canvas-layout' && method === 'PUT') {
    const nodes = body.nodes as CanvasLayout['nodes'];
    if (!nodes || Object.entries(nodes).some(([id, pos]) =>
      !snapshot.graph.nodes.some(node => node.id === id) || !Number.isFinite(pos.x) || !Number.isFinite(pos.y))) {
      return invalid('Some layout positions do not belong to this environment.');
    }
    snapshot.canvas_layout = { nodes, updated_at: dateNow() };
    return json(snapshot.canvas_layout);
  }

  if (section === 'services') {
    if (!recordId && method === 'POST') {
      if (!body.slug || !connected.get(projectId)?.has(body.repository_id)) return invalid('Connect the repository before registering a service.');
      if (snapshot.services.some(item => item.slug === body.slug)) return invalid('Use an available service slug.');
      const source = repositories.find(repo => repo.id === body.repository_id);
      const service = { id: 'svc-' + newId(), slug: body.slug, kind: body.kind, repository_id: body.repository_id,
        repository: source?.full_name, default_branch: source?.default_branch, health: { status: 'NOT_DEPLOYED' } };
      snapshot.services.push(service);
      snapshot.graph.nodes.push({ id: service.id, name: service.slug, kind: service.kind.toLowerCase(),
        service_id: service.id, status: 'NOT_DEPLOYED' });
      publish(data, 'service.created', service.slug + ' registered');
      return json(service, 201);
    }
    const service = snapshot.services.find(item => item.id === recordId);
    if (!service) return missing();
    if (action === 'health' && method === 'GET') return json(service.health ?? { status: 'UNKNOWN' });
    const config = data.configurations.get(service.id) ?? {
      application_revision: null, pipeline_revision: null, application_spec: {}, pipeline_spec: {},
    };
    if (action === 'configuration' && method === 'GET') return json(config);
    if ((action === 'application-revisions' || action === 'pipeline-revisions') && method === 'POST') {
      const revisionField = action === 'application-revisions' ? 'application_revision' : 'pipeline_revision';
      const specField = action === 'application-revisions' ? 'application_spec' : 'pipeline_spec';
      if (config[revisionField] !== body.expected_revision) return error(409, 'REVISION_CONFLICT', 'Reload the current revision before saving.');
      config[revisionField] = (config[revisionField] ?? 0) + 1;
      config[specField] = body.spec;
      if (action === 'application-revisions') {
        const branch = specSection(config.application_spec.source).branch;
        if (typeof branch === 'string') service.default_branch = branch;
        if (config.pipeline_revision != null) {
          config.pipeline_revision++;
          config.pipeline_spec = { ...config.pipeline_spec, application_spec_revision: config.application_revision };
        }
      }
      data.configurations.set(service.id, config);
      return json({ revision_id: String(config[revisionField]) }, 201);
    }
    if (action === 'detections') {
      if (method === 'GET' && subId) {
        const detection = data.detections.get(subId);
        return detection?.service_id === service.id ? json(detection) : missing();
      }
      if (method === 'POST' && !subId) {
        if (!body.commit_sha) return invalid('Enter the commit SHA.');
        const detection: Detection & { service_id: string } = {
          id: 'detection-' + newId(), service_id: service.id, status: 'QUEUED',
        };
        data.detections.set(detection.id, detection);
        setTimeout(() => {
          Object.assign(detection, { status: 'SUCCEEDED', provider: 'Dockerfile',
            evidence: ['Dockerfile detected in the build context.'], fields_to_confirm: ['Container port', 'Health check path'] });
          publish(data, 'detection.updated', 'Detection completed');
        }, 1100);
        return json({ detection_id: detection.id }, 202);
      }
    }
  }

  if (section === 'runs') {
    if (!recordId && method === 'GET') return collection(data.runs, url.searchParams);
    if (!recordId && method === 'POST') {
      if (!body.ref && !body.commit_sha) return invalid('Enter a branch, tag, or commit.');
      return startRun(data, body.service_id, body.ref ?? body.commit_sha, body.commit_sha);
    }
    const run = data.runs.find(item => item.id === recordId);
    if (!run) return missing();
    if (method === 'GET') return json(run);
    if (action === 'retry' && method === 'POST' && run.status === 'FAILED') return startRun(data, run.service_id, run.ref ?? 'main', run.commit_sha, run);
  }
  if (section === 'deployments') {
    if (method === 'GET' && !recordId) return collection(data.deployments, url.searchParams);
    const deployment = data.deployments.find(item => item.id === recordId);
    if (!deployment) return missing();
    if (action === 'rollback' && method === 'POST') {
      const service = snapshot.services.find(item => item.id === deployment.service_id);
      if (!service || service.active_deployment_id === deployment.id || !deployment.can_rollback) {
        return error(409, 'ROLLBACK_INCOMPATIBLE', 'This release cannot be restored.');
      }
      const op: Operation = { id: 'operation-' + newId(), status: 'RUNNING', steps: [{ name: 'Restore compatible release', status: 'RUNNING' }] };
      data.operations.set(op.id, op);
      addLog(data, { source: 'operation', level: 'INFO', operation_id: op.id, deployment_id: deployment.id,
        service_id: service.id, message: 'Restoring compatible release.' });
      setTimeout(() => {
        service.active_deployment_id = deployment.id;
        if (service.health) service.health.active_deployment_id = deployment.id;
        op.status = 'SUCCEEDED';
        op.steps![0].status = 'SUCCEEDED';
        addLog(data, { source: 'operation', level: 'INFO', operation_id: op.id, deployment_id: deployment.id,
          service_id: service.id, message: 'Rollback completed.' });
        publish(data, 'deployment.rollback', 'Rollback completed');
      }, 1300);
      return json({ operation_id: op.id }, 202);
    }
  }
  if (section === 'plans') {
    if (!recordId && method === 'GET') return collection(data.plans, url.searchParams);
    if (!recordId && method === 'POST') {
      if (body.base_environment_revision !== snapshot.environment_revision) return error(409, 'PLAN_STALE', 'Refresh the environment before creating a plan.');
      const changes = body.changes as DraftChange[];
      if (!Array.isArray(changes)) return invalid('The draft must contain changes.');
      const destroy = changes.some(item => item.type === 'destroy_environment');
      if (destroy && !admin) return forbidden();
      const plan: Plan = {
        id: 'plan-' + newId(), kind: destroy ? 'DESTROY' : 'CHANGE', status: 'PREPARING', created_at: dateNow(),
        base_environment_revision: body.base_environment_revision, plan_checksum: newId().padEnd(64, '0'),
        expires_at: new Date(Date.now() + 3600000).toISOString(),
        changes: changes.map(item => ({ action: item.type, target: 'name' in item ? item.name
          : 'service_id' in item ? item.service_id : 'resource_id' in item ? item.resource_id : snapshot.slug,
        after: item.type === 'destroy_environment' || item.type === 'delete_resource' ? null : item, rollout_required: true })),
      };
      data.plans.unshift(plan);
      data.drafts.set(plan.id, changes);
      setTimeout(() => {
        plan.status = changes.length ? 'PENDING_APPROVAL' : 'NO_CHANGES';
        publish(data, 'plan.updated', 'Plan is ready for review');
      }, 850);
      return json({ plan_id: plan.id }, 202);
    }
    const plan = data.plans.find(item => item.id === recordId);
    if (!plan) return missing();
    if (method === 'GET' && !action) return json(plan);
    if (plan.status !== 'PENDING_APPROVAL' || plan.base_environment_revision !== snapshot.environment_revision) {
      return error(409, 'PLAN_STALE', 'This plan can no longer be reviewed.');
    }
    if (action === 'reject' && method === 'POST') {
      plan.status = 'REJECTED';
      plan.reason = body.reason;
      publish(data, 'plan.rejected', 'Plan rejected');
      return json(plan);
    }
    if (action === 'approve' && method === 'POST') {
      if (body.plan_checksum !== plan.plan_checksum) return invalid('The plan checksum does not match.');
      if (plan.kind === 'DESTROY' && (body.destroy_confirmation?.environment_slug !== snapshot.slug
        || body.destroy_confirmation?.data_impact_confirmed !== true)) return invalid('Confirm the environment name and data impact.');
      const op: Operation = {
        id: 'operation-' + newId(), status: 'RUNNING',
        steps: [{ name: 'Apply approved changes', status: 'RUNNING' }, { name: 'Verify resources', status: 'QUEUED' }],
      };
      data.operations.set(op.id, op);
      plan.status = 'APPROVED';
      plan.operation_id = op.id;
      addLog(data, { source: 'operation', level: 'INFO', operation_id: op.id, message: 'Applying approved plan.' });
      setTimeout(() => {
        applyDraft(data, data.drafts.get(plan.id) ?? []);
        op.status = 'SUCCEEDED';
        op.steps?.forEach(item => { item.status = 'SUCCEEDED'; });
        addLog(data, { source: 'operation', level: 'INFO', operation_id: op.id, message: 'Apply completed.' });
        if (plan.kind === 'DESTROY') {
          allEnvs.splice(allEnvs.indexOf(data), 1);
          publish(data, 'environment.destroyed', 'Environment destroyed');
        } else {
          publish(data, 'operation.updated', 'Apply completed');
        }
      }, 1500);
      return json({ operation_id: op.id }, 202);
    }
  }
  if (section === 'operations' && recordId) {
    const operation = data.operations.get(recordId);
    if (!operation) return missing();
    if (method === 'GET') return json(operation);
    if (action === 'retry' && method === 'POST' && operation.can_retry) {
      operation.status = 'RUNNING';
      addLog(data, { source: 'operation', level: 'INFO', operation_id: operation.id, message: 'Retry started.' });
      setTimeout(() => {
        operation.status = 'SUCCEEDED';
        addLog(data, { source: 'operation', level: 'INFO', operation_id: operation.id, message: 'Retry completed.' });
        publish(data, 'operation.updated', 'Retry completed');
      }, 1200);
      return json({ operation_id: operation.id }, 202);
    }
  }
  if (section === 'logs' && method === 'GET') {
    if (recordId === 'stream') return stream(environmentId + '/logs', url.searchParams, init.signal);
    return collection(data.logs.filter(item => matchesLog(item, url.searchParams)).slice().reverse(), url.searchParams);
  }
  if (section === 'events' && recordId === 'stream' && method === 'GET') {
    return stream(environmentId + '/events', url.searchParams, init.signal);
  }
  if (section === 'metrics' && method === 'GET') {
    const serviceId = url.searchParams.get('service_id');
    const services = snapshot.services.filter(service => (!serviceId || service.id === serviceId) && service.health?.status === 'HEALTHY');
    const metrics: Metrics = { status: services.length ? 'available' : 'unavailable', observed_at: snapshot.observed_at, points: [] };
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (metrics.status === 'available') metrics.points = Array.from({ length: 97 }, (_, i) => ({
      timestamp: new Date(Date.parse(demoTime) - (96 - i) * 60000).toISOString(),
      cpu_percent: Math.round(25 + Math.sin(i * .9) * 9 + (i % 5) * 2),
      memory_percent: Math.round(46 + Math.sin(i * .35) * 5 + (i % 3)),
      running_tasks: services.reduce((sum, item) => sum + (item.health?.running_tasks ?? 0), 0),
      request_latency_ms: services.some(item => item.kind === 'HTTP') ? Math.round(47 + Math.sin(i * .8) * 14) : null,
      network_egress_kib_per_second: Math.round(78 + Math.cos(i * .3) * 20),
    })).filter(point => (!from || point.timestamp >= from) && (!to || point.timestamp <= to));
    return json(metrics);
  }
  return missing();
}

function collection<T extends object>(items: T[], params: URLSearchParams) {
  const service = params.get('service_id');
  const filtered = service ? items.filter(item => 'service_id' in item && item.service_id === service) : items;
  const cursor = Number(params.get('cursor') ?? 0);
  return json({ items: filtered.slice(cursor, cursor + 30), next_cursor: cursor + 30 < filtered.length ? String(cursor + 30) : null });
}

const requests = new Map<string, { body: string; result: Promise<Response> }>();
export async function demoTransport(path: string, init: RequestInit) {
  init.signal?.throwIfAborted();
  const key = new Headers(init.headers).get('Idempotency-Key');
  if (!key) return route(path, init);
  const scope = currentIdentity.id + ':' + init.method + ':' + path + ':' + key;
  const body = String(init.body ?? '');
  let entry = requests.get(scope);
  if (entry && entry.body !== body) return error(409, 'IDEMPOTENCY_CONFLICT', 'Use a new request key for different inputs.');
  if (!entry) {
    entry = { body, result: route(path, init) };
    requests.set(scope, entry);
  }
  return (await entry.result).clone();
}
