import type { View } from './workspace';

export type ConsoleArea = 'project' | 'projects' | 'members' | 'groups' | 'access' | 'health';

export function readArea(): ConsoleArea {
  const query = new URLSearchParams(location.search);
  const area = query.get('area');
  if (area === 'projects' || area === 'members' || area === 'groups' || area === 'access' || area === 'health') return area;
  return query.has('view') || query.has('environment') ? 'project' : 'projects';
}

export interface Selection { organizationId: string; projectId: string; environmentId: string }

export function readSelection(): Selection {
  const query = new URLSearchParams(location.search);
  return {
    organizationId: query.get('organization') ?? '',
    projectId: query.get('project') ?? '',
    environmentId: query.get('environment') ?? '',
  };
}

type UrlValue = string | undefined;
function updateUrl(entries: Record<string, UrlValue>, push = false) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(entries)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== location.href) {
    if (push) history.pushState(null, '', url);
    else history.replaceState(null, '', url);
  }
}

const scopeParams = (selection: Selection) => ({
  organization: selection.organizationId, project: selection.projectId, environment: selection.environmentId,
});

export function writeScope(selection: Selection) {
  updateUrl(scopeParams(selection));
}

export function readViewDetails(query: URLSearchParams): Omit<View, 'page'> {
  const section = query.get('section');
  return {
    serviceSection: section === 'repository' || section === 'runtime' || section === 'pipeline' ? section : undefined,
    nodeId: query.get('node') ?? undefined,
    metricView: query.get('tab') === 'metrics',
    serviceId: query.get('service') ?? undefined,
    runId: query.get('run') ?? undefined,
    planId: query.get('plan') ?? undefined,
    operationId: query.get('operation') ?? undefined,
    deploymentId: query.get('deployment') ?? undefined,
    logLevel: query.get('level') ?? undefined,
  };
}

export function writeLocation(area: ConsoleArea, scope: Selection, view?: View, push = true) {
  updateUrl({ ...scopeParams(scope), area: area === 'project' ? undefined : area, view: view?.page,
    tab: view?.page === 'observability' && view.metricView ? 'metrics' : undefined, section: view?.serviceSection,
    service: view?.serviceId, node: view?.nodeId, run: view?.runId, plan: view?.planId, operation: view?.operationId,
    deployment: view?.deploymentId, level: view?.logLevel }, push);
}
