export type OrgRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type ProjectRole = 'OWNER' | 'ADMIN' | 'DEVELOPER' | 'VIEWER';
export type EnvKind = 'DEV' | 'PREVIEW';
export type ServiceKind = 'HTTP' | 'WORKER';
export type ResourceKind = 'postgres' | 'redis' | 's3' | 'sqs';

export interface Identity {
  id: string;
  display_name: string;
  email: string;
  capabilities?: string[];
}

export interface GitHubRepository {
  id: string;
  full_name: string;
  default_branch?: string;
  connected: boolean;
}

export interface PlatformHealth {
  status: string;
  observed_at?: string;
  components: { id: string; status: string; reason?: string | null; last_heartbeat_at?: string | null }[];
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  role?: string;
  capabilities?: string[];
}

export interface Project {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  role?: string;
  capabilities?: string[];
}

export interface Member {
  id: string;
  user_id: string;
  display_name: string;
  email: string;
  role: string;
  can_remove?: boolean;
  can_grant_developer?: boolean;
  allowed_role_changes?: Array<'ADMIN' | 'MEMBER'>;
}

export interface PermissionOption {
  id: string;
  label: string;
}

export interface Group {
  id: string;
  name: string;
  description?: string;
  membership_ids: string[];
  capabilities: string[];
}

export interface ProjectGroup {
  id: string;
  name: string;
  description?: string;
  capabilities: string[];
}

export interface GroupDirectory<T> {
  items: T[];
  grantable_capabilities: PermissionOption[];
}

export interface ProjectGrant {
  membership_id: string;
  role: 'DEVELOPER';
}

export interface Environment {
  id: string;
  slug: string;
  kind: EnvKind;
  expires_at?: string | null;
}

export interface Position { x: number; y: number }

export interface CanvasLayout {
  nodes: Record<string, Position>;
  updated_at?: string | null;
}

export interface Health {
  status: string;
  stale?: boolean;
  reason_code?: string | null;
  observed_at?: string | null;
  desired_tasks?: number | null;
  running_tasks?: number | null;
  healthy_tasks?: number | null;
  active_deployment_id?: string | null;
  endpoint_url?: string | null;
  rollout_status?: string | null;
}

export interface Service {
  id: string;
  slug: string;
  kind: ServiceKind;
  repository_id: string;
  repository?: string;
  default_branch?: string;
  active_deployment_id?: string | null;
  health?: Health;
}

export interface GraphNode {
  id: string;
  kind: string;
  name: string;
  status?: string;
  reason_code?: string | null;
  observed_at?: string | null;
  stale?: boolean;
  service_id?: string;
  resource_id?: string;
  detail?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: string;
  status?: string;
  binding_id?: string;
  label?: string;
}

export interface Snapshot extends Environment {
  environment_revision: number;
  desired_revision?: number;
  observed_at?: string | null;
  event_cursor?: string | null;
  services: Service[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  canvas_layout: CanvasLayout;
}

export interface Step {
  id?: string;
  name: string;
  status: string;
  started_at?: string | null;
  completed_at?: string | null;
  reason?: string | null;
}

export interface Run {
  id: string;
  service_id: string;
  commit_sha?: string;
  ref?: string;
  status: string;
  created_at?: string;
  application_revision?: number;
  pipeline_revision?: number;
  image_digest?: string;
  plan_id?: string | null;
  deployment_id?: string | null;
  reason?: string | null;
  trigger?: string;
  stages?: Step[];
}

export interface Deployment {
  id: string;
  service_id: string;
  run_id?: string;
  commit_sha?: string;
  status: string;
  created_at?: string;
  image_digest?: string;
  endpoint_url?: string | null;
  reason?: string | null;
  can_rollback?: boolean;
}

export type DraftChange =
  | { type: 'create_resource'; kind: ResourceKind; name: string }
  | { type: 'bind_resource'; service_id: string; resource_name: string }
  | { type: 'bind_resource'; service_id: string; resource_id: string }
  | { type: 'set_replicas'; service_id: string; replicas: number }
  | { type: 'unbind_resource'; binding_id: string }
  | { type: 'delete_resource'; resource_id: string }
  | { type: 'destroy_environment' };

export interface PlanChange {
  target?: string;
  action?: string;
  before?: unknown;
  after?: unknown;
  permission_effects?: unknown;
  network_effects?: unknown;
  data_impact?: unknown;
  rollout_required?: boolean;
}

export interface Plan {
  id: string;
  kind: string;
  status: string;
  created_at?: string;
  expires_at?: string | null;
  plan_checksum?: string | null;
  operation_id?: string | null;
  base_environment_revision?: number;
  reason?: string | null;
  changes?: PlanChange[];
}

export interface Operation {
  id: string;
  status: string;
  reason?: string | null;
  can_retry?: boolean;
  steps?: Step[];
}

export interface LogEntry {
  id?: string;
  timestamp: string;
  source: string;
  level?: string;
  message: string;
  service_id?: string;
  run_id?: string;
  deployment_id?: string;
  operation_id?: string;
}

export interface LifecycleEvent {
  type?: string;
  message?: string;
  observed_at?: string;
}

export interface MetricPoint {
  timestamp: string;
  cpu_percent?: number | null;
  memory_percent?: number | null;
  running_tasks?: number | null;
  request_latency_ms?: number | null;
  network_egress_kib_per_second?: number | null;
}

export interface Metrics {
  status: string;
  points: MetricPoint[];
  observed_at?: string | null;
}

export interface Detection {
  id: string;
  status: string;
  provider?: string;
  evidence?: string[];
  warnings?: string[];
  fields_to_confirm?: string[];
  reason?: string | null;
}

export interface Configuration {
  application_revision: number | null;
  pipeline_revision: number | null;
  application_spec: Record<string, unknown>;
  pipeline_spec: Record<string, unknown>;
}

export interface Collection<T> { items: T[]; next_cursor?: string | null }
export interface Scope { projectId: string; environmentId: string }
export type Filters = Record<string, string | number | undefined>;
