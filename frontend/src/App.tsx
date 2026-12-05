import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity, ArrowDownUp, ArrowLeft, Blocks, Boxes, ChevronRight, CircleHelp,
  Command, Folder, GitBranch, KeyRound, LayoutDashboard, Menu, Moon, Network, Plus, Rocket,
  Languages, Settings, ShieldCheck, Sun, Terminal, UserRoundCog, Users, Workflow, X,
} from 'lucide-react';
import { ApiError, api, demoMode, environmentPath, withQuery } from './api/client';
import { allows, permission as p } from './api/permissions';
import type { DraftChange, Environment, LifecycleEvent, Organization, Project, Scope } from './api/types';
import { AddButton, Dialog, ErrorNote, Field, LoadState, Panel, slugPattern, valueOf } from './components/ui';
import { DirectoryHeading, DirectorySearch, matchesSearch } from './components/AccessUI';
import { WorkspaceContext, scopeKey, type Draft, type LogContext, type Page, type View } from './workspace';
import { readArea, readSelection, readViewDetails, writeLocation, writeScope, type ConsoleArea, type Selection } from './workspaceSelection';
import { ScopeBar } from './components/ScopeBar';
import { languages, useLocale } from './i18n';
import { useLive } from './useLive';
import { Overview, Deployments, Pipelines } from './pages/Delivery';
import { Services, SettingsPage, Members, ProjectAccess } from './pages/Settings';
import { OrganizationGroups } from './pages/Groups';
import { Operations } from './pages/Operations';
import { Variables } from './pages/Variables';
import { PlatformHealthPage } from './pages/PlatformHealth';
const Architecture = lazy(() => import('./pages/Architecture').then(module => ({ default: module.Architecture })));
const Resources = lazy(() => import('./pages/Architecture').then(module => ({ default: module.Resources })));
const LogDock = lazy(() => import('./pages/Logs').then(module => ({ default: module.LogDock })));
const Observability = lazy(() => import('./pages/Observability').then(module => ({ default: module.Observability })));

const navigation = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'architecture', label: 'Architecture', icon: Network },
  { key: 'services', label: 'Services', icon: Boxes },
  { key: 'resources', label: 'Resources', icon: Blocks },
  { key: 'pipelines', label: 'Pipelines', icon: Workflow, access: p.readRuns, secondary: p.startRun },
  { key: 'deployments', label: 'Deployments', icon: Rocket, access: p.readDeployments },
  { key: 'observability', label: 'Observability', icon: Activity, access: p.readLogs, secondary: p.readMetrics },
  { key: 'operations', label: 'Operations', icon: GitBranch, access: p.readPlans, secondary: p.createPlan },
  { key: 'variables', label: 'Variables', icon: KeyRound, access: p.readConfiguration },
  { key: 'settings', label: 'Settings', icon: Settings },
] as const;

const pageCopy: Record<Page, { title: string; description: string }> = {
  overview: { title: 'Overview', description: 'Service health and the releases serving this environment.' },
  architecture: { title: 'Architecture', description: 'Inspect your services, follow their connections, and plan infrastructure changes.' },
  services: { title: 'Services', description: 'Manage application runtime, repository and build configuration.' },
  resources: { title: 'Resources', description: 'Inspect resources and the services that depend on them.' },
  pipelines: { title: 'Pipelines', description: 'Run builds, follow stages, and inspect failures.' },
  deployments: { title: 'Deployments', description: 'View active releases, rollout history, and rollback options.' },
  observability: { title: 'Observability', description: 'Inspect logs and service metrics for this environment.' },
  operations: { title: 'Operations', description: 'Review proposed changes and track infrastructure operations.' },
  variables: { title: 'Variables', description: 'Manage runtime values and secret references for each service.' },
  settings: { title: 'Settings', description: 'Review environment settings and lifecycle controls.' },
};

const readTheme = () => localStorage.getItem('launchspan-theme') === 'dark' ? 'dark' : 'light';
const isPage = (value: string | null): value is Page => navigation.some(item => item.key === value);
function readPage(): View {
  const query = new URLSearchParams(location.search);
  const page = query.get('view');
  return { page: isPage(page) ? page : 'architecture', ...readViewDetails(query) };
}

export default function App() {
  const { t, locale, setLocale } = useLocale();
  const queryClient = useQueryClient();
  const [workspaceView, setWorkspaceView] = useState<ConsoleArea>(readArea);
  const inProject = workspaceView === 'project';
  const [view, setView] = useState<View>(readPage);
  const [selection, setSelection] = useState<Selection>(readSelection);
  const recent = useRef({ project: new Map<string, string>(), environment: new Map<string, string>() });
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [dock, setDock] = useState<{ open: boolean; context: LogContext }>({ open: false, context: {} });
  const [dialog, setDialog] = useState<'project' | 'environment' | 'navigation' | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState(readTheme);
  const [notice, setNotice] = useState('');
  const [projectSearch, setProjectSearch] = useState('');

  const identity = useQuery({ queryKey: ['me'], queryFn: ({ signal }) => api.me(signal) });
  const orgs = useQuery({
    queryKey: ['organizations'], queryFn: ({ signal }) => api.organizations(signal), enabled: identity.isSuccess,
  });
  const organization = orgs.data?.items.find(item => item.id === selection.organizationId) ?? orgs.data?.items[0];
  const projects = useQuery({
    queryKey: ['projects', organization?.id], queryFn: ({ signal }) => api.projects(organization!.id, signal), enabled: !!organization,
  });
  const selectedProject = projects.data?.items.find(item => item.id === selection.projectId);
  const project = selectedProject ?? (inProject && !selection.projectId ? projects.data?.items[0] : undefined);
  const readEnvironment = allows(project?.capabilities, p.readEnvironment);
  const environments = useQuery({
    queryKey: ['environments', project?.id], queryFn: ({ signal }) => api.environments(project!.id, signal),
    enabled: inProject && !!project && readEnvironment,
  });
  const environment = selection.environmentId ? environments.data?.items.find(item => item.id === selection.environmentId)
    : environments.data?.items.find(item => item.kind === 'DEV') ?? environments.data?.items[0];
  const organizationId = organization?.id ?? '';
  const projectId = project?.id ?? '';
  const environmentId = environment?.id ?? '';
  const draftKey = JSON.stringify([identity.data?.id, organizationId, projectId, environmentId]);

  useEffect(() => {
    function restoreLocation() {
      setWorkspaceView(readArea());
      setView(readPage());
      setSelection(readSelection());
      setDock({ open: false, context: {} });
      setDialog(null);
      setNotice('');
      setSidebarOpen(false);
    }
    window.addEventListener('popstate', restoreLocation);
    return () => window.removeEventListener('popstate', restoreLocation);
  }, []);

  useEffect(() => {
    if (!orgs.isSuccess || (organizationId && !projects.isSuccess)
      || (inProject && projectId && readEnvironment && !environments.isSuccess)) return;
    writeScope({
      organizationId,
      projectId: inProject || workspaceView === 'access' ? projectId || selection.projectId : '',
      environmentId: inProject ? environmentId || selection.environmentId : '',
    });
  }, [orgs.isSuccess, projects.isSuccess, environments.isSuccess, organizationId, projectId, environmentId, selection.projectId, selection.environmentId, readEnvironment, inProject, workspaceView]);

  function rememberProjectScope() {
    if (!inProject || !projectId) return;
    recent.current.project.set(organizationId, projectId);
    if (environmentId) recent.current.environment.set(projectId, environmentId);
  }

  function changeArea(area: Exclude<ConsoleArea, 'project'>, target = { organizationId, projectId: '', environmentId: '' }) {
    rememberProjectScope();
    setSelection(target);
    setWorkspaceView(area);
    setSidebarOpen(false);
    setNotice('');
    setDock({ open: false, context: {} });
    writeLocation(area, target);
  }

  function navigate(next: View, target = { organizationId, projectId: projectId || selection.projectId, environmentId: environmentId || selection.environmentId }) {
    setView(next);
    setWorkspaceView('project');
    setSidebarOpen(false);
    if (next.page === 'observability' && !next.metricView) {
      setDock(current => current.open ? { ...current, open: false } : current);
    }
    writeLocation('project', target, next);
  }

  function selectScope(next: Selection, nextPage?: Page) {
    rememberProjectScope();
    setSelection(next);
    setDock(current => ({ open: current.open, context: {} }));
    setNotice('');
    navigate({
      page: nextPage ?? (workspaceView === 'project' ? view.page : 'architecture'),
      metricView: workspaceView === 'project' && view.page === 'observability' ? view.metricView : undefined,
    }, next);
  }

  function changeOrganization(id: string) {
    if (id === organizationId) return;
    setProjectSearch('');
    const rememberedProject = recent.current.project.get(id) ?? '';
    const next = { organizationId: id, projectId: rememberedProject, environmentId: recent.current.environment.get(rememberedProject) ?? '' };
    if (inProject) selectScope(next);
    else changeArea('projects', { organizationId: id, projectId: '', environmentId: '' });
  }

  function changeProject(id: string) {
    if (id === projectId && workspaceView === 'project') return;
    const nextEnvironment = recent.current.environment.get(id) ?? (id === selection.projectId ? selection.environmentId : '');
    selectScope({ organizationId, projectId: id, environmentId: nextEnvironment });
  }

  function changeEnvironment(id: string) {
    if (id === environmentId && workspaceView === 'project') return;
    selectScope({ organizationId, projectId, environmentId: id });
  }

  function updateDraft(change: (previous: Draft | null) => Draft | null) {
    setDrafts(current => {
      const next = change(current[draftKey] ?? null);
      const updated = { ...current };
      if (next) updated[draftKey] = next;
      else delete updated[draftKey];
      return updated;
    });
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('launchspan-theme', next);
  }

  const orgCanCreate = allows(organization?.capabilities, p.createProject);
  const projectItems = projects.data?.items ?? [];
  const visibleProjects = projectItems.filter(item => matchesSearch(projectSearch, item.name, item.slug));
  const orgCanReadMembers = allows(organization?.capabilities, p.readMembers);
  const orgCanReadGroups = allows(organization?.capabilities, p.readGroups);
  const canReadPlatformHealth = allows(identity.data?.capabilities, p.readPlatformHealth);
  const canCreateEnvironment = allows(project?.capabilities, p.createEnvironment);
  const canReadLogs = allows(project?.capabilities, p.readLogs);
  const canReadMetrics = allows(project?.capabilities, p.readMetrics);
  const observabilityActive = workspaceView === 'project' && view.page === 'observability';
  const metricsActive = observabilityActive && canReadMetrics && (!!view.metricView || !canReadLogs);
  const canReadAccess = (item?: Project) => allows(item?.capabilities, p.readProjectAccess) || allows(item?.capabilities, p.readProjectGroupAccess);
  const canReadProjectAccess = canReadAccess(project);
  const officeNav = [
    { area: 'projects', label: 'Projects', icon: Folder, visible: true },
    { area: 'members', label: 'Members', icon: Users, visible: orgCanReadMembers },
    { area: 'groups', label: 'Groups', icon: UserRoundCog, visible: orgCanReadGroups },
    { area: 'health', label: 'Platform health', icon: Activity, visible: canReadPlatformHealth },
  ] as const;
  const visibleNav = navigation.filter(item => (item.key === 'operations' && allows(project?.capabilities, p.readOperations)) || !('access' in item) || allows(project?.capabilities, item.access)
    || ('secondary' in item && allows(project?.capabilities, item.secondary)));
  const topError = identity.error ?? orgs.error;
  const signIn = import.meta.env.VITE_SIGN_IN_URL;
  const initials = identity.data?.display_name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

  return <div className="app" data-theme={theme}>
    <a href="#workspace-content" className="skip-link">{t("Skip to content")}</a>
    <header className="app-header">
      <div className="topbar">
      <div className="topbar-start">
        <button className="icon-button mobile-menu" type="button" aria-label={t("Toggle navigation")} aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(open => !open)}><Menu size={20} /></button>
        <button className="brand" type="button" aria-label="LaunchSpan" onClick={() => changeArea('projects')}>
          <span className="brand-mark"><Blocks size={19} strokeWidth={2.4} /></span><span>LaunchSpan</span>
        </button>
        {inProject && <button className="text-button workspace-back-top" aria-label={t('Back to workspace')} onClick={() => changeArea('projects')}>
          <ArrowLeft size={15} /><span>{t('Back to workspace')}</span>
        </button>}

      </div>
      <div className="topbar-actions">
        <label className="locale-switch"><Languages size={16} />
          <select aria-label={t('Language')} value={locale} onChange={event => setLocale(event.target.value)}>
            {languages.map(language => <option value={language} key={language}>{new Intl.DisplayNames([language], { type: 'language' }).of(language)}</option>)}
          </select>
        </label>
        {demoMode && <span className="demo-indicator"><span className="demo-dot" aria-hidden="true" />{t('Demo')}</span>}
        <button className="icon-button quick-action" aria-label={t("Open navigation shortcuts")} onClick={() => setDialog('navigation')}><Command size={17} /></button>
        <button className="icon-button" aria-label={t(theme === 'dark' ? 'Use light theme' : 'Use dark theme')} onClick={toggleTheme}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={17} />}</button>
        {identity.data && <span className="avatar" title={identity.data.display_name} aria-label={identity.data.display_name}>{initials}</span>}
      </div>
      </div>
      <ScopeBar organization={organization} organizations={orgs.data?.items ?? []}
        project={project} projects={projects.data?.items ?? []}
        environment={environment} environments={environments.data?.items ?? []}
        pending={{ organizations: identity.isPending || (identity.isSuccess && orgs.isPending),
          projects: !!organization && projects.isPending, environments: !!project && readEnvironment && environments.isPending }}
        chooseOrganization={changeOrganization} chooseProject={changeProject} chooseEnvironment={changeEnvironment}
        showProjectScope={inProject}
        createEnvironment={inProject && canCreateEnvironment ? () => setDialog('environment') : undefined}>
        {inProject && canCreateEnvironment && <button type="button" className="button scope-new-environment" onClick={() => setDialog('environment')}>
          <Plus size={15} />{t('Create environment')}
        </button>}
      </ScopeBar>
    </header>

    <div className="shell">
      {sidebarOpen && <button className="sidebar-scrim" aria-label={t("Close navigation")} onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <nav aria-label={t("Console navigation")}>
          {inProject ? <>
          <p className="nav-label">{t("PROJECT")}</p>
          {visibleNav.filter(item => item.key !== 'observability').map(({ key, label, icon: Icon }) => <button key={key} type="button" className={workspaceView === 'project' && view.page === key ? 'nav-on' : ''}
            aria-current={workspaceView === 'project' && view.page === key ? 'page' : undefined} onClick={() => navigate({ page: key })}>
            <Icon size={17} /><span>{t(label)}</span>
          </button>)}
          {(canReadLogs || canReadMetrics) && <>
            <p className="nav-label workspace-label">{t('Observability')}</p>
            {canReadLogs && <button type="button" className={observabilityActive && !metricsActive ? 'nav-on' : ''}
              aria-current={observabilityActive && !metricsActive ? 'page' : undefined} onClick={() => navigate({ page: 'observability' })}>
              <Terminal size={17} />{t('Logs')}
            </button>}
            {canReadMetrics && <button type="button" className={metricsActive ? 'nav-on' : ''}
              aria-current={metricsActive ? 'page' : undefined} onClick={() => navigate({ page: 'observability', metricView: true })}>
              <Activity size={17} />{t('Metrics')}
            </button>}
          </>}
          </> : <>
            <p className="nav-label">{t('Organization')}</p>
            {officeNav.filter(item => item.visible).map(({ area, icon: Icon, label }) =>
              <button type="button" key={area} className={workspaceView === area || (area === 'projects' && workspaceView === 'access') ? 'nav-on' : ''}
                aria-current={workspaceView === area ? 'page' : undefined} onClick={() => changeArea(area)}><Icon size={17} />{t(label)}</button>)}
          </>}
        </nav>

        <footer className="sidebar-footer">
          <CircleHelp size={16} /><div><strong>{organization?.name ?? 'LaunchSpan'}</strong><span>{t(demoMode ? 'Sample workspace' : 'Developer workspace')}</span></div>
        </footer>
      </aside>

      <main id="workspace-content" className="workspace">
        {notice && <div className="toast" role="status"><span>{notice}</span><button className="icon-button" aria-label={t("Dismiss notification")} onClick={() => setNotice('')}><X size={16} /></button></div>}
        {topError ? <div className="landing-content">
          <h1>{t(topError instanceof ApiError && topError.status === 401 ? 'Sign in to LaunchSpan' : 'Unable to open the workspace')}</h1>
          <ErrorNote error={topError} />
          {signIn && <a className="button primary" href={signIn}>{t("Sign in")}</a>}
          <button className="button" onClick={() => { void identity.refetch(); if (identity.isSuccess) void orgs.refetch(); }}>{t("Try again")}</button>
        </div> : workspaceView === 'health' ? canReadPlatformHealth ? <PlatformHealthPage /> : <LoadState pending={identity.isPending} empty={t('Platform health is unavailable with your current access.')} />
          : <LoadState pending={identity.isPending || orgs.isPending} empty={!organization ? t('Your account has no organization membership.') : undefined}>
          {organization && workspaceView === 'members' && <Members key={organization.id} organization={organization} notify={setNotice} />}
          {organization && workspaceView === 'groups' && (orgCanReadGroups
            ? <OrganizationGroups key={organization.id} organization={organization} notify={setNotice} />
            : <div className="page-body"><LoadState empty={t('Group access is unavailable.')} /></div>)}
          {organization && workspaceView === 'access' && (project && canReadProjectAccess
            ? <ProjectAccess key={project.id} organization={organization} project={project} notify={setNotice}
              back={() => changeArea('projects')} openProject={() => changeProject(project.id)} />
            : <div className="page-body"><LoadState pending={projects.isPending} error={projects.error}
              empty={t('Project access is unavailable.')} /></div>)}
          {organization && inProject && !project && selection.projectId && <div className="page-body">
            <LoadState pending={projects.isPending} error={projects.error} retry={() => void projects.refetch()}>
              <p>{t('This project is unavailable in the selected organization.')}</p>
              <div><button className="button" onClick={() => changeArea('projects')}>{t('All projects')}</button></div>
            </LoadState>
          </div>}
          {organization && (workspaceView === 'projects' || (inProject && !project && !selection.projectId)) && <>
            <DirectoryHeading scope={organization.name} title={t('Projects')}
              actions={orgCanCreate && <AddButton onClick={() => setDialog('project')}>{t('Create project')}</AddButton>} />
            <div className="page-body directory-body">
              {!!projectItems.length && <div className="project-directory-toolbar"><DirectorySearch label={t('Find a project')} value={projectSearch} onChange={setProjectSearch} />
                <span className="directory-count">{t('Projects: {count}', { count: visibleProjects.length })}</span></div>}
              <LoadState pending={projects.isPending} error={projects.error} retry={() => void projects.refetch()}
                empty={!projectItems.length ? t(orgCanCreate ? 'Create a project to get started.' : 'No projects') : !visibleProjects.length ? t('No matching results.') : undefined}>
                <div className="project-directory">{visibleProjects.map(item => <article className="panel project-directory-card" key={item.id}>
                  <div className="project-directory-title"><span className="directory-mark"><Folder size={22} /></span>
                    <div><h2>{item.name}</h2>{item.slug !== item.name && <p>{item.slug}</p>}</div>
                  </div>
                  <div className="project-directory-actions">
                    {canReadAccess(item) && <button className="button button-quiet" onClick={() => {
                      changeArea('access', { organizationId, projectId: item.id, environmentId: '' });
                    }} aria-label={t('Manage access for {project}', { project: item.name })}><ShieldCheck size={15} />{t('Manage access')}</button>}
                    {allows(item.capabilities, p.readEnvironment) && <button className="button project-open" onClick={() => changeProject(item.id)}
                      aria-label={t('Open project {project}', { project: item.name })}>{t('Open project')}<ChevronRight size={15} /></button>}
                  </div>
                </article>)}</div>
              </LoadState>
            </div>
          </>}
          {organization && project && workspaceView === 'project' && (readEnvironment ?
            <LoadState pending={environments.isPending} error={environments.error} retry={() => void environments.refetch()}>
              {environment ? <EnvironmentWorkspace key={project.id + '/' + environment.id} organization={organization} project={project}
                environment={environment} environments={environments.data?.items ?? []}
                view={visibleNav.some(item => item.key === view.page) ? view : { page: 'overview' }} go={navigate}
                draft={drafts[draftKey] ?? null} updateDraft={updateDraft}
                dock={dock} toggleDock={() => setDock(current => ({ ...current, open: !current.open }))}
                openLogs={context => setDock({ open: true, context: context ?? {} })}
                notify={setNotice} createEnvironment={canCreateEnvironment ? () => setDialog('environment') : undefined} />
                : <><div className="page-heading"><div><h1>{project.name}</h1><p>{t("Manage the environments for this project.")}</p></div></div>
                  <div className="page-body"><Panel title={t('Environments')} action={canCreateEnvironment && <AddButton onClick={() => setDialog('environment')}>{t('Create environment')}</AddButton>}>
                    <LoadState empty={t(selection.environmentId ? 'This environment is unavailable. Choose another environment.' : 'This project has no environments yet.')} />
                  </Panel></div></>}
            </LoadState>
            : <div className="landing-content"><h1>{project.name}</h1><p>{t("Environment access is unavailable for this project.")}</p></div>)}
        </LoadState>}
      </main>
    </div>

    {dialog === 'project' && organization && orgCanCreate && <Dialog title={t("Create project")} confirm={t("Create project")} close={() => setDialog(null)}
      submit={async form => {
        await api.createProject({ organization_id: organization.id, name: valueOf(form, 'project-name'), slug: valueOf(form, 'project-slug') });
        await queryClient.invalidateQueries({ queryKey: ['projects', organization.id] });
        setProjectSearch('');
        changeArea('projects', { organizationId: organization.id, projectId: '', environmentId: '' });
        setNotice(t("Project created."));
      }}>
      <Field name="project-name" label={t("Project name")}><input id="project-name" name="project-name" required maxLength={80} /></Field>
      <Field name="project-slug" label={t("Project slug")} hint={t("Use lowercase letters, numbers and hyphens.")}><input id="project-slug" name="project-slug" required pattern={slugPattern} maxLength={63} /></Field>
    </Dialog>}

    {dialog === 'environment' && inProject && project && canCreateEnvironment && <EnvironmentDialog project={project} environments={environments.data?.items ?? []}
      close={() => setDialog(null)} onCreated={async created => {
        await queryClient.invalidateQueries({ queryKey: ['environments', project.id] });
        selectScope({ organizationId, projectId: project.id, environmentId: created.id }, 'architecture');
        setNotice(t("Environment created."));
      }} />}
    {dialog === 'navigation' && <Dialog title={t("Go to a page")} confirm={t("Close")} close={() => setDialog(null)} submit={() => undefined}>
      <div className="shortcut-list">{inProject ? visibleNav.map(item => <button key={item.key} type="button" className="button"
        onClick={() => { navigate({ page: item.key }); setDialog(null); }}><item.icon size={17} />{t(item.label)}<ArrowDownUp size={13} /></button>)
        : officeNav.filter(item => item.visible).map(item => <button key={item.area} type="button" className="button"
          onClick={() => { changeArea(item.area); setDialog(null); }}><item.icon size={17} />{t(item.label)}</button>)}</div>
    </Dialog>}
  </div>;
}

function EnvironmentDialog({ project, environments, close, onCreated }: {
  project: Project; environments: Environment[]; close: () => void; onCreated: (env: Environment) => Promise<void>;
}) {
  const { t } = useLocale();
  const [kind, setKind] = useState<Environment['kind']>('PREVIEW');
  return <Dialog title={t("Create environment")} confirm={t("Create environment")} close={close} submit={async form => {
    const source = valueOf(form, 'source');
    await onCreated(await api.createEnvironment(project.id, { slug: valueOf(form, 'env-slug'), kind,
      ...(kind === 'PREVIEW' && { ttl_seconds: Number(valueOf(form, 'ttl')) * 3600, source_environment_id: source || undefined }),
    }));
  }}>
    <Field name="env-kind" label={t("Environment type")}><select id="env-kind" value={kind} onChange={e => setKind(e.target.value as Environment['kind'])}><option value="PREVIEW">{t("Preview")}</option><option value="DEV">{t("Development")}</option></select></Field>
    <Field name="env-slug" label={t("Environment slug")}><input id="env-slug" name="env-slug" required pattern={slugPattern} placeholder="preview-42" maxLength={63} /></Field>
    {kind === 'PREVIEW' && <>
      <Field name="ttl" label={t("Lifetime (hours)")}><input id="ttl" name="ttl" type="number" defaultValue={24} required min={1} /></Field>
      <Field name="source" label={t("Copy configuration from")}><select id="source" name="source"><option value="">{t("Empty environment")}</option>
        {environments.filter(item => item.kind === 'DEV').map(item => <option key={item.id} value={item.id}>{item.slug}</option>)}</select></Field>
    </>}
  </Dialog>;
}

interface DockState { open: boolean; context: LogContext }

function EnvironmentWorkspace({ organization, project, environment, environments, view, go, notify, createEnvironment,
  draft, updateDraft, dock, openLogs, toggleDock }: {
  organization: Organization; project: Project; environment: Environment; environments: Environment[];
  view: View; go: (v: View) => void; notify: (message: string) => void; draft: Draft | null;
  updateDraft: (change: (previous: Draft | null) => Draft | null) => void;
  dock: DockState; openLogs: (context?: LogContext) => void; toggleDock: () => void;
  createEnvironment?: () => void;
}) {
  const scope: Scope = { projectId: project.id, environmentId: environment.id };
  const client = useQueryClient();
  const snapshot = useQuery({ queryKey: [...scopeKey(scope), 'snapshot'], queryFn: ({ signal }) => api.snapshot(scope, signal) });
  const refresh = () => { void client.invalidateQueries({ queryKey: scopeKey(scope) }); };

  function stage(changes: DraftChange[]) {
    updateDraft(existing => ({
      revision: existing?.revision ?? snapshot.data!.environment_revision,
      changes: [...(existing?.changes ?? []), ...changes],
      idempotencyKey: crypto.randomUUID(),
    }));
  }

  return <LoadState pending={snapshot.isPending} error={snapshot.error} retry={() => void snapshot.refetch()}>
    {snapshot.data && <EnvironmentContent context={{
      organization, project, environments, scope, snapshot: snapshot.data, view, go,
      can: action => allows(project.capabilities, action),
      draft, stage, clearDraft: () => updateDraft(() => null), notify, refresh, openLogs,
    }} createEnvironment={createEnvironment} dock={dock} toggleDock={toggleDock}
    stream={<EnvironmentStream scope={scope} cursor={snapshot.data.event_cursor} refresh={event => {
        refresh();
        if (event.type === 'environment.destroyed') {
          void client.invalidateQueries({ queryKey: ['environments', project.id] });
        }
      }}
      reread={async () => (await snapshot.refetch()).data?.event_cursor}
      onDenied={() => {
        void client.invalidateQueries({ queryKey: ['projects', organization.id] });
        void client.invalidateQueries({ queryKey: ['environments', project.id] });
        refresh();
      }} />} />}
  </LoadState>;
}

function EnvironmentStream({ scope, cursor, refresh, reread, onDenied }: {
  scope: Scope; cursor?: string | null; refresh: (event: LifecycleEvent) => void; reread: () => Promise<string | null | undefined>;
  onDenied: () => void;
}) {
  const { t } = useLocale();
  const [initialCursor] = useState(cursor);
  const status = useLive<LifecycleEvent>({
    path: withQuery(environmentPath(scope) + '/events/stream', { cursor: initialCursor ?? undefined }),
    cursor: initialCursor,
    onMessage: refresh,
    onExpired: reread,
    onDenied,
  });
  return <span className="stream-status"><span className={status === 'live' ? 'online' : ''} />{
    t(status === 'live' ? 'Live updates' : status === 'offline' ? 'Updates paused' : status === 'reconnecting' ? 'Reconnecting' : 'Connecting')
  }</span>;
}

function EnvironmentContent({ context, createEnvironment, stream, dock, toggleDock }: {
  context: import('./workspace').Workspace; createEnvironment?: () => void;
  stream: ReactNode; dock: DockState; toggleDock: () => void;
}) {
  const { t } = useLocale();
  const { view, can } = context;
  const page = pageCopy[view.page];
  const metricsView = view.page === 'observability' && can(p.readMetrics) && (!!view.metricView || !can(p.readLogs));
  const logsView = view.page === 'observability' && !metricsView;
  const title = view.page === 'observability' ? metricsView ? 'Metrics' : 'Logs' : page.title;
  const showDock = can(p.readLogs) && !logsView;
  return <WorkspaceContext.Provider value={context}>
    <div className="page-heading">
      <div><h1>{t(title)}</h1><p>{t(page.description)}</p></div>
      <div className="page-actions">
        {stream}
      </div>
    </div>
    <div className={`page-body ${view.page === 'architecture' ? 'architecture-page' : ''}`}>
      <Suspense fallback={<LoadState pending />}>
      {view.page === 'overview' && <Overview />}
      {view.page === 'architecture' && <Architecture key={view.nodeId} />}
      {view.page === 'services' && <Services />}
      {view.page === 'resources' && <Resources />}
      {view.page === 'pipelines' && <Pipelines />}
      {view.page === 'deployments' && <Deployments />}
      {view.page === 'variables' && <Variables />}
      {view.page === 'observability' && <Observability key={[view.serviceId, view.runId, view.deploymentId, view.operationId, view.metricView, view.logLevel].join(':')} />}
      {view.page === 'operations' && <Operations />}
      {view.page === 'settings' && <SettingsPage createEnvironment={createEnvironment} />}
      </Suspense>
    </div>
    {showDock && <Suspense><LogDock open={dock.open} context={dock.context} toggle={toggleDock}
      key={[dock.context.serviceId, dock.context.runId, dock.context.deploymentId, dock.context.operationId].join(':')} /></Suspense>}
  </WorkspaceContext.Provider>;
}
