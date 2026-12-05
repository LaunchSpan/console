import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, ChevronRight, GitCommitHorizontal, Link2, Play, Plus, ScanSearch, ShieldCheck, Terminal, Trash2, UserMinus, UserRoundCog, Users } from 'lucide-react';
import { ApiError, api, demoMode } from '../api/client';
import { allows, permission as p } from '../api/permissions';
import type { Configuration, Member, Organization, Project, Service } from '../api/types';
import { ActionMenu, type MenuAction } from '../components/ActionMenu';
import { DirectoryHeading, DirectorySearch, matchesSearch, MemberIdentity } from '../components/AccessUI';
import { AddButton, Dialog, Field, LoadState, Panel, safeUrl, slugPattern, Status, Table, timeLabel, valueOf, words } from '../components/ui';
import { useLocale } from '../i18n';
import { pendingRun, scopeKey, type ServiceSection, useWorkspace } from '../workspace';
import { RunDialog, ServiceSummary } from './Delivery';
import { ProjectGroupGrants } from './Groups';
import { ServiceConfiguration } from './ServiceConfiguration';

export function Services() {
  const { snapshot, view, go, can } = useWorkspace();
  const { t } = useLocale();
  const [register, setRegister] = useState(false);
  const selected = snapshot.services.find(item => item.id === view.serviceId);
  const create = can(p.createService) || can(p.connectRepository);
  return <>
    {!selected ? <Panel title={t('Environment services')} action={create ? <AddButton onClick={() => setRegister(true)}>{t('Add service')}</AddButton> : undefined}>
      {view.serviceId ? <LoadState empty={t('This service is unavailable in the selected environment.')} /> : <ServiceSummary services={snapshot.services} />}
    </Panel> : <ServiceDetails key={selected.id} service={selected} />}
    {!selected && snapshot.services.length === 0 && create && <Panel>
      <div className="panel-text"><button className="button" onClick={() => setRegister(true)}><Plus size={15} />{t('Connect or register a service')}</button></div>
    </Panel>}
    {(selected || view.serviceId) && <div><button className="button" onClick={() => go({ page: 'services' })}><ArrowLeft size={15} />{t('All services')}</button></div>}
    {register && <RegisterDialog close={() => setRegister(false)} />}
  </>;
}

function RegisterDialog({ close }: { close: () => void }) {
  const { scope, can, go, refresh, notify } = useWorkspace();
  const { t } = useLocale();
  const connect = can(p.connectRepository);
  const register = can(p.createService);
  const [connectedId, setConnectedId] = useState<string>();
  const [inputId, setInputId] = useState<string>();
  const [repoId, setRepoId] = useState('');
  const [search, setSearch] = useState('');
  const repos = useQuery({ queryKey: ['github-connections', scope.projectId], queryFn: ({ signal }) => api.repositories(scope.projectId, signal) });
  const manual = repos.error instanceof ApiError && [404, 405, 501].includes(repos.error.status);
  const eligible = (repos.data?.items ?? []).filter(item => connect || item.connected);
  const shown = eligible.filter(item => matchesSearch(search, item.full_name, item.id));
  const chosen = eligible.find(item => item.id === repoId);
  async function submit(form: FormData) {
    const repositoryId = valueOf(form, 'repo-id');
    let id = inputId === repositoryId ? connectedId ?? repositoryId : repositoryId;
    if (connect && inputId !== repositoryId && !chosen?.connected) {
      const connection = await api.connectRepository(scope.projectId, repositoryId);
      id = connection.repository_id;
      setInputId(repositoryId);
      setConnectedId(id);
    }
    if (register) {
      const service = await api.registerService(scope, {
        slug: valueOf(form, 'service-slug'), kind: valueOf(form, 'service-kind') as Service['kind'], repository_id: id,
      });
      refresh();
      go({ page: 'services', serviceId: service.id, serviceSection: 'repository' });
      notify(t('Service registered.'));
    } else {
      notify(t('Repository connected.'));
    }
  }
  return <Dialog title={register ? t('Register service') : t('Connect repository')} confirm={register ? t('Register service') : t('Connect repository')} close={close}
    confirmDisabled={!manual && !chosen} description={t('Choose a repository authorized for this project.')} submit={submit}>
    {manual ? <Field name="repo-id" label={t('GitHub repository ID')}><input id="repo-id" name="repo-id" defaultValue={inputId} required /></Field> :
      <LoadState pending={repos.isPending} error={repos.error} retry={() => void repos.refetch()} empty={!eligible.length ? t('No GitHub repositories are available for this project.') : undefined}>
        <DirectorySearch label={t('Find a repository')} value={search} onChange={setSearch} />
        <Field name="repo-id" label={t('GitHub repository')}><select id="repo-id" name="repo-id" value={repoId} required onChange={event => setRepoId(event.target.value)}>
          <option value="">{t(shown.length ? 'Choose a repository' : 'No matching results.')}</option>
          {chosen && !shown.some(item => item.id === chosen.id) && <option value={chosen.id} hidden>{chosen.full_name}</option>}
          {shown.map(repo => <option key={repo.id} value={repo.id}>{repo.full_name}</option>)}
        </select></Field>
      </LoadState>}
    {register && <>
      <Field name="service-slug" label={t('Service slug')}><input id="service-slug" name="service-slug" required pattern={slugPattern} maxLength={63} /></Field>
      <Field name="service-kind" label={t('Service type')}><select id="service-kind" name="service-kind"><option value="HTTP">{t('HTTP service')}</option><option value="WORKER">{t('Worker')}</option></select></Field>
    </>}
  </Dialog>;
}

function ServiceDetails({ service }: { service: Service }) {
  const { scope, view, can, go, refresh, notify } = useWorkspace();
  const { t } = useLocale();
  const [dialog, setDialog] = useState<'run' | 'detect' | 'application' | 'pipeline' | null>(null);
  const [detectedId, setDetectedId] = useState<string>();
  const health = useQuery({ queryKey: [...scopeKey(scope), 'health', service.id], queryFn: ({ signal }) => api.health(scope, service.id, signal) });
  const config = useQuery({ queryKey: [...scopeKey(scope), 'configuration', service.id], queryFn: ({ signal }) => api.configuration(scope, service.id, signal),
    enabled: can(p.readConfiguration) });
  const detection = useQuery({ queryKey: [...scopeKey(scope), 'detection', service.id, detectedId],
    queryFn: ({ signal }) => api.detection(scope, service.id, detectedId!, signal),
    enabled: !!detectedId, refetchInterval: query => pendingRun(query.state.data?.status) ? 1800 : false });
  const observed = health.data ?? service.health;
  const url = safeUrl(observed?.endpoint_url);
  const section = can(p.readConfiguration) ? view.serviceSection : undefined;
  const sections: { id: ServiceSection | undefined; label: string }[] = [
    { id: undefined, label: t('Overview') }, { id: 'repository', label: t('Repository and build') },
    { id: 'runtime', label: t('Runtime settings') }, { id: 'pipeline', label: t('Pipeline configuration') },
  ];

  return <>
    <Panel title={service.slug} action={<div className="button-row">
      {can(p.readLogs) && <button className="button" onClick={() => go({ page: 'observability', serviceId: service.id })}><Terminal size={15} />{t('Logs')}</button>}
      {can(p.readMetrics) && <button className="button" onClick={() => go({ page: 'observability', serviceId: service.id, metricView: true })}>{t('Metrics')}</button>}
      {can(p.readDeployments) && <button className="button" onClick={() => go({ page: 'deployments', serviceId: service.id, deploymentId: service.active_deployment_id ?? observed?.active_deployment_id ?? undefined })}>{t('Deployments')}</button>}
      {can(p.startRun) && <button className="button primary" onClick={() => setDialog('run')}><Play size={15} />{t('Run pipeline')}</button>}
    </div>}>
      <LoadState error={health.error} retry={() => void health.refetch()}>
        <dl className="service-facts">
          <div><dt>{t('Health')}</dt><dd><Status value={observed?.status} />{observed?.stale && <Status value="STALE" />}</dd></div>
          <div><dt>{t('Rollout')}</dt><dd><Status value={observed?.rollout_status} /></dd></div>
          <div><dt>{t('Healthy / running / desired')}</dt><dd>{observed?.healthy_tasks ?? '—'} / {observed?.running_tasks ?? '—'} / {observed?.desired_tasks ?? '—'}</dd></div>
          <div><dt>{t('Observed')}</dt><dd>{timeLabel(observed?.observed_at)}</dd></div>
          <div><dt>{t('Repository')}</dt><dd><code>{service.repository ?? service.repository_id}</code></dd></div>
          <div><dt>{t('Endpoint')}</dt><dd>{url && !demoMode ? <a href={url} target="_blank" rel="noreferrer" className="out-link">{new URL(url).hostname}<ArrowUpRight size={13} /></a>
            : url ? <code>{new URL(url).hostname}</code> : '—'}</dd></div>
          {observed?.reason_code && <div><dt>{t('Reason')}</dt><dd>{words(observed.reason_code)}</dd></div>}
        </dl>
      </LoadState>
    </Panel>
    {can(p.readConfiguration) && <nav className="access-nav" aria-label={t('Service sections')}>
      {sections.map(item => <button type="button" key={item.label} aria-current={section === item.id ? 'page' : undefined}
        onClick={() => go({ page: 'services', serviceId: service.id, serviceSection: item.id })}>{item.label}</button>)}
    </nav>}
    {section && <LoadState pending={config.isPending} error={config.error} retry={() => void config.refetch()}>
      {config.data && <ServiceConfiguration key={section} service={service} section={section} configuration={config.data} onSave={() => config.refetch()} />}
    </LoadState>}
    {(section === 'repository' || (!section && !can(p.readConfiguration))) && (can(p.detectService) || detectedId) && <Panel title={t('Build detection')} action={can(p.detectService) ? <button className="button" onClick={() => setDialog('detect')}><ScanSearch size={16} />{t('Detect build')}</button> : undefined}>
      {!detectedId ? <p className="panel-text">{t('Detect a build provider and review the evidence for a selected commit.')}</p>
        : <LoadState pending={detection.isPending} error={detection.error} retry={() => void detection.refetch()}>
          {detection.data && <div className="panel-text detection"><Status value={detection.data.status} />
            {detection.data.provider && <strong>{detection.data.provider}</strong>}
            {detection.data.reason && <p>{detection.data.reason}</p>}
            {[...(detection.data.evidence ?? []), ...(detection.data.warnings ?? []), ...(detection.data.fields_to_confirm ?? [])].map((item, index) => <p key={index}>{item}</p>)}
          </div>}
        </LoadState>}
    </Panel>}
    {!section && can(p.readConfiguration) && <LoadState pending={config.isPending} error={config.error} retry={() => void config.refetch()}>
      {config.data && <>
        <details className="access-diagnostics"><summary>{t('Advanced configuration')}</summary>
        <ConfigurationPanel kind="application" config={config.data} edit={can(p.editApplication) ? () => setDialog('application') : undefined} />
        <ConfigurationPanel kind="pipeline" config={config.data} edit={can(p.editPipeline) ? () => setDialog('pipeline') : undefined} />
        </details>
      </>}
    </LoadState>}
    {dialog === 'run' && <RunDialog initialServiceId={service.id} close={() => setDialog(null)} />}
    {dialog === 'detect' && <Dialog title={t('Detect build configuration')} confirm={t('Run detection')} close={() => setDialog(null)}
      submit={async (form, key) => { const result = await api.detect(scope, service.id, valueOf(form, 'detect-sha'), key); setDetectedId(result.detection_id); }}>
      <Field name="detect-sha" label={t('Commit SHA')}><input id="detect-sha" name="detect-sha" pattern="[a-fA-F0-9]{40}" required maxLength={40} /></Field>
    </Dialog>}
    {(dialog === 'application' || dialog === 'pipeline') && config.data && <RevisionDialog kind={dialog} config={config.data}
      close={() => setDialog(null)} reload={() => void config.refetch()}
      save={async (kind, revision, spec) => {
        await api.saveRevision(scope, service.id, kind, revision, spec);
        refresh();
        notify(t('Configuration revision saved.'));
      }} />}
  </>;
}

function ConfigurationPanel({ config, kind, edit }: { config: Configuration; kind: 'application' | 'pipeline'; edit?: () => void }) {
  const { t } = useLocale();
  const application = kind === 'application';
  const spec = application ? config.application_spec : config.pipeline_spec;
  const revision = application ? config.application_revision : config.pipeline_revision;
  return <Panel title={application ? t('Application configuration') : t('Pipeline configuration')}
    action={edit ? <button className="button" onClick={edit}><GitCommitHorizontal size={16} />{t('Edit revision')}</button> : undefined}>
    <div className="record-summary"><span className="chip">{t('Revision {revision}', { revision: revision ?? '—' })}</span></div>
    <pre className="config-preview">{JSON.stringify(spec ?? {}, null, 2)}</pre>
  </Panel>;
}

function RevisionDialog({ kind, config, close, save, reload }: {
  kind: 'application' | 'pipeline'; config: Configuration; close: () => void; reload: () => void;
  save: (kind: 'application' | 'pipeline', revision: number | null, spec: Record<string, unknown>) => Promise<void>;
}) {
  const { t } = useLocale();
  const application = kind === 'application';
  const [initial] = useState(() => ({ revision: application ? config.application_revision : config.pipeline_revision,
    spec: application ? config.application_spec : config.pipeline_spec }));
  return <Dialog title={application ? t('Edit application revision') : t('Edit pipeline revision')} confirm={t('Save revision')} close={close}
    description={t('Use the service configuration contract. Store secret references in the specification.')}
    submit={async form => {
      let spec: unknown;
      try { spec = JSON.parse(valueOf(form, 'revision-json')); }
      catch { throw new Error(t('Enter valid JSON.')); }
      if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error(t('The specification must be a JSON object.'));
      await save(kind, initial.revision, spec as Record<string, unknown>);
    }}>
    <Field name="revision-json" label={t('Specification JSON')}>
      <textarea className="code-input" id="revision-json" name="revision-json" spellCheck={false} rows={13} required defaultValue={JSON.stringify(initial.spec ?? {}, null, 2)} />
    </Field>
    <button type="button" className="button" onClick={() => { reload(); close(); }}>{t('Discard edits and reload revision')}</button>
  </Dialog>;
}

export function SettingsPage({ createEnvironment }: { createEnvironment?: () => void }) {
  const { snapshot, project, can, stage, go, clearDraft, draft } = useWorkspace();
  const { t } = useLocale();
  const [destroy, setDestroy] = useState(false);
  return <>
    <Panel title={t('Environment settings')} action={createEnvironment && <button className="button" onClick={createEnvironment}><Plus size={15} />{t('Create environment')}</button>}>
      <dl className="service-facts">
        <div><dt>{t('Project')}</dt><dd>{project.name}</dd></div><div><dt>{t('Environment')}</dt><dd><code>{snapshot.slug}</code></dd></div>
        <div><dt>{t('Type')}</dt><dd>{t(words(snapshot.kind))}</dd></div><div><dt>{t('Expires')}</dt><dd>{timeLabel(snapshot.expires_at)}</dd></div>
        <div><dt>{t('Environment revision')}</dt><dd>{snapshot.environment_revision}</dd></div>
        <div><dt>{t('Infrastructure revision')}</dt><dd>{snapshot.desired_revision ?? '—'}</dd></div>
      </dl>
    </Panel>
    {can(p.readConfiguration) && snapshot.services.length > 0 && <Panel title={t('Service settings')}>
      <ul className="grant-list">{snapshot.services.map(service => <li className="grant-row" key={service.id}>
        <strong>{service.slug}</strong><div /><div className="button-row">
          <button className="button" onClick={() => go({ page: 'services', serviceId: service.id, serviceSection: 'repository' })}>{t('Repository and build')}</button>
          <button className="button" onClick={() => go({ page: 'services', serviceId: service.id, serviceSection: 'runtime' })}>{t('Runtime settings')}</button>
          <button className="button" onClick={() => go({ page: 'variables', serviceId: service.id })}>{t('Variables')}</button>
        </div>
      </li>)}</ul>
    </Panel>}
    {can(p.destroyEnvironment) && can(p.createPlan) && <Panel title={t('Destroy environment')}
      action={<button className="button destructive" disabled={draft?.changes.some(item => item.type === 'destroy_environment')} onClick={() => setDestroy(true)}><Trash2 size={15} />{t('Stage destroy')}</button>}>
      <p className="panel-text">{t('Review affected resources and data before approving a destroy plan.')}</p>
    </Panel>}
    {destroy && <Dialog title={t('Stage environment destruction')} confirm={t('Stage destroy')} destructive close={() => setDestroy(false)}
      description={draft ? t('This replaces the current draft with a destroy request.') : t('LaunchSpan will prepare a plan for review.')}
      submit={() => { clearDraft(); stage([{ type: 'destroy_environment' }]); go({ page: 'operations' }); }} />}
  </>;
}

export function Members({ organization, notify }: { organization: Organization; notify: (message: string) => void }) {
  const { t } = useLocale();
  const client = useQueryClient();
  const [action, setAction] = useState<{ type: 'add' | 'remove' | 'change'; item?: Member }>();
  const [search, setSearch] = useState('');
  const list = useQuery({ queryKey: ['members', organization.id], enabled: allows(organization.capabilities, p.readMembers),
    queryFn: ({ signal }) => api.members(organization.id, signal) });
  if (!allows(organization.capabilities, p.readMembers)) return <div className="page-body"><LoadState empty={t('Member access is unavailable.')} /></div>;
  const items = list.data?.items ?? [];
  const shown = items.filter(member => matchesSearch(search, member.display_name, member.email, t(words(member.role))));

  return <>
    <DirectoryHeading scope={organization.name} title={t('Members')}
      actions={allows(organization.capabilities, p.addMember) && <AddButton onClick={() => setAction({ type: 'add' })}>{t('Add member')}</AddButton>} />
    <div className="page-body directory-body"><Panel className="member-directory">
      {!!items.length && <div className="directory-toolbar">
        <DirectorySearch label={t('Find a member')} value={search} onChange={setSearch} />
        <span className="directory-count">{t('Members: {count}', { count: shown.length })}</span>
      </div>}
      <LoadState pending={list.isPending} error={list.error} retry={() => void list.refetch()}
        empty={!items.length ? t('No members to display.') : !shown.length ? t('No matching results.') : undefined}>
        <Table headers={[t('Member'), t('Organization role'), '']}>{shown.map(member => {
          const options: MenuAction[] = [];
          if (allows(organization.capabilities, p.changeMemberRole) && member.allowed_role_changes?.length) {
            options.push({ label: t('Change role'), icon: UserRoundCog, select: () => setAction({ type: 'change', item: member }) });
          }
          if (allows(organization.capabilities, p.removeMember) && member.can_remove) {
            options.push({ label: t('Remove member'), icon: UserMinus, destructive: true, select: () => setAction({ type: 'remove', item: member }) });
          }
          return <tr key={member.id}>
            <td><MemberIdentity name={member.display_name} email={member.email} /></td><td><Status value={member.role} neutral /></td>
            <td><ActionMenu label={t('Member actions for {member}', { member: member.display_name })} actions={options} /></td>
          </tr>;
        })}</Table>
      </LoadState>
    </Panel></div>
    {action && <Dialog title={action.type === 'add' ? t('Add member') : action.type === 'remove' ? t('Remove member') : t('Change organization role')}
      description={action.type === 'remove' && action.item ? t('Remove {member} from {organization}.', { member: action.item.display_name, organization: organization.name }) : undefined}
      confirm={action.type === 'remove' ? t('Remove member') : action.type === 'add' ? t('Add member') : t('Save changes')} destructive={action.type === 'remove'} close={() => setAction(undefined)}
      submit={async form => {
        if (action.type === 'add') await api.addMember(organization.id, valueOf(form, 'member-email'));
        if (action.item && action.type === 'remove') await api.removeMember(organization.id, action.item.id);
        if (action.item && action.type === 'change') {
          const desired = action.item.allowed_role_changes?.find(item => item === valueOf(form, 'new-role'));
          if (!desired) throw new Error(t('Choose an available role.'));
          await api.changeMemberRole(organization.id, action.item.id, desired);
        }
        await Promise.all([
          client.invalidateQueries({ queryKey: ['members', organization.id] }),
          client.invalidateQueries({ queryKey: ['groups', organization.id] }),
          client.invalidateQueries({ queryKey: ['grants'] }),
          client.invalidateQueries({ queryKey: ['projects', organization.id] }),
        ]);
        notify(t('Organization membership updated.'));
      }}>
      {action.type === 'add' ? <Field name="member-email" label={t('Existing account email')}><input id="member-email" name="member-email" type="email" required /></Field>
        : action.type === 'change' && action.item ? <Field name="new-role" label={t('Role label')}>
          <select id="new-role" name="new-role" required>{action.item.allowed_role_changes?.map(item => <option value={item} key={item}>{t(words(item))}</option>)}</select>
        </Field> : <p>{t('This also removes their group memberships and project grants in this organization.')}</p>}
    </Dialog>}
  </>;
}

export function ProjectAccess({ organization, project, notify, back, openProject }: {
  organization: Organization; project: Project; notify: (message: string) => void; back: () => void; openProject: () => void;
}) {
  const { t } = useLocale();
  const canReadGroups = allows(project.capabilities, p.readProjectGroupAccess);
  const canReadDirect = allows(project.capabilities, p.readProjectAccess);
  const [source, setSource] = useState<'groups' | 'direct'>('groups');
  const activeSource = canReadGroups && (source === 'groups' || !canReadDirect) ? 'groups' : 'direct';
  return <>
    <DirectoryHeading scope={<><button type="button" className="text-button" onClick={back}><ArrowLeft size={15} />{t('All projects')}</button>
      <ChevronRight size={13} aria-hidden="true" /> <span>{project.name}</span></>}
      title={t('Project access')}
      actions={allows(project.capabilities, p.readEnvironment) && <button type="button" className="button" onClick={openProject}>{t('Open project')}<ArrowUpRight size={15} /></button>} />
    <div className="page-body directory-body project-access">
      <div className="access-baseline"><span className="directory-mark"><ShieldCheck size={20} /></span><div>
        <strong>{t('Viewer is the default for organization members.')}</strong>
        <p>{t('Group and direct grants add permissions on this project.')}</p>
      </div></div>
      {canReadGroups && canReadDirect && <nav className="access-nav" aria-label={t('Access sources')}>
        <button type="button" aria-current={activeSource === 'groups' ? 'page' : undefined} onClick={() => setSource('groups')}><Users size={16} />{t('Groups')}</button>
        <button type="button" aria-current={activeSource === 'direct' ? 'page' : undefined} onClick={() => setSource('direct')}><Link2 size={16} />{t('Direct grants')}</button>
      </nav>}
      {activeSource === 'groups' && canReadGroups && <ProjectGroupGrants project={project} notify={notify} />}
      {activeSource === 'direct' && canReadDirect && <DirectGrants organization={organization} project={project} notify={notify} />}
      {!!project.capabilities?.length && <details className="access-diagnostics">
        <summary>{t('Your effective permissions')}</summary><div className="capability-list">
          {project.capabilities.map(capability => <code key={capability}>{capability}</code>)}
        </div>
      </details>}
    </div>
  </>;
}

function DirectGrants({ organization, project, notify }: { organization: Organization; project: Project; notify: (message: string) => void }) {
  const { t } = useLocale();
  const [action, setAction] = useState<{ kind: 'grant' | 'revoke'; membershipId?: string }>();
  const list = useQuery({ queryKey: ['grants', project.id], queryFn: ({ signal }) => api.grants(project.id, signal) });
  const members = useQuery({ queryKey: ['members', organization.id], enabled: allows(organization.capabilities, p.readMembers),
    queryFn: ({ signal }) => api.members(organization.id, signal) });
  const getMember = (id: string) => members.data?.items.find(item => item.id === id);
  const available = members.data?.items.filter(item => item.can_grant_developer && !list.data?.items.some(grant => grant.membership_id === item.id));
  const target = action?.membershipId ? getMember(action.membershipId)?.display_name ?? action.membershipId : '';
  return <>
    <Panel className="access-panel" title={<><Link2 size={16} />{t('Direct grants')}</>} action={allows(project.capabilities, p.grantProjectAccess) && available?.length !== 0 &&
      <AddButton onClick={() => setAction({ kind: 'grant' })}>{t('Grant Developer')}</AddButton>}>
      <p className="access-panel-description">{t('Give Developer access to an individual organization member.')}</p>
      <LoadState pending={list.isPending} error={list.error} retry={() => void list.refetch()} empty={!list.data?.items.length ? t('No direct grants on this project.') : undefined}>
        <ul className="grant-list">{list.data?.items.map(grant => {
          const member = getMember(grant.membership_id);
          return <li className="grant-row" key={grant.membership_id}>
            <MemberIdentity name={member?.display_name ?? grant.membership_id} email={member?.email} />
            <div><Status value={grant.role} neutral /></div>
            <div className="grant-row-actions">{allows(project.capabilities, p.revokeProjectAccess) &&
              <ActionMenu label={t('Member actions for {member}', { member: member?.display_name ?? grant.membership_id })} actions={[
                { icon: UserMinus, label: t('Revoke direct access'), destructive: true, select: () => setAction({ kind: 'revoke', membershipId: grant.membership_id }) },
              ]} />}</div>
          </li>;
        })}</ul>
      </LoadState>
    </Panel>
    {action && <Dialog title={action.kind === 'grant' ? t('Grant Developer access') : t('Revoke direct access')}
      description={action.kind === 'grant' ? project.name : t('Revoke the direct grant for {member} on {project}.', { member: target, project: project.name })}
      destructive={action.kind === 'revoke'} confirm={action.kind === 'grant' ? t('Grant Developer') : t('Revoke')} close={() => setAction(undefined)}
      submit={async form => {
        if (action.kind === 'grant') await api.grantDeveloper(project.id, valueOf(form, 'membership'));
        if (action.kind === 'revoke' && action.membershipId) await api.revokeDeveloper(project.id, action.membershipId);
        await list.refetch();
        notify(t('Project access updated.'));
      }}>
      {action.kind === 'grant' ? <Field name="membership" label={t('Organization member')}>
        {available?.length ? <select id="membership" name="membership" required defaultValue=""><option value="">{t('Choose a member')}</option>
          {available.map(item => <option value={item.id} key={item.id}>{item.display_name}</option>)}</select>
          : <input id="membership" name="membership" placeholder={t('Membership ID')} required />}
        </Field> : <p>{t('Other group grants and organization access still apply.')}</p>}
    </Dialog>}
  </>;
}
