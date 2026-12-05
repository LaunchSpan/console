import { createContext, useContext } from 'react';
import { type Capability } from './api/permissions';
import type { DraftChange, Environment, Organization, Project, Scope, Snapshot } from './api/types';

export type Page = 'overview' | 'architecture' | 'services' | 'resources' | 'pipelines' | 'deployments' | 'observability' | 'variables' | 'operations' | 'settings';
export type ServiceSection = 'repository' | 'runtime' | 'pipeline';
export interface LogContext {
  serviceId?: string;
  runId?: string;
  operationId?: string;
  deploymentId?: string;
  logLevel?: string;
}
export interface View extends LogContext {
  page: Page;
  serviceSection?: ServiceSection;
  nodeId?: string;
  planId?: string;
  metricView?: boolean;
}
export interface Draft { revision: number; changes: DraftChange[]; idempotencyKey: string }

export interface Workspace {
  organization: Organization;
  project: Project;
  environments: Environment[];
  scope: Scope;
  snapshot: Snapshot;
  view: View;
  go: (view: View) => void;
  can: (action: Capability) => boolean;
  draft: Draft | null;
  stage: (changes: DraftChange[]) => void;
  clearDraft: () => void;
  openLogs: (context?: LogContext) => void;
  notify: (message: string) => void;
  refresh: () => void;
}

export const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('An environment is required.');
  return workspace;
}

export const scopeKey = (scope: Scope) => ['environment', scope.projectId, scope.environmentId] as const;
export const pendingPlan = (status?: string) => status === 'PREPARING';
export const pendingRun = (status?: string) => ['QUEUED', 'RUNNING', 'WAITING_FOR_APPROVAL'].includes(status ?? '');
export const pendingOperation = (status?: string) => ['QUEUED', 'RUNNING', 'RECOVERING'].includes(status ?? '');
