import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, Check, GitBranch, Play, RotateCcw, Server, Terminal } from 'lucide-react';
import { api, demoMode } from '../api/client';
import { permission as p } from '../api/permissions';
import type { Deployment, Service, Step } from '../api/types';
import { Dialog, Field, LoadState, Panel, safeUrl, Status, Table, TextButton, timeLabel, valueOf } from '../components/ui';
import { useLocale } from '../i18n';
import { pendingRun, scopeKey, useWorkspace } from '../workspace';

export function Overview() {
  const { snapshot, view, go, can } = useWorkspace();
  const { t } = useLocale();
  const [deploy, setDeploy] = useState(false);
  const services = snapshot.services;
  const healthy = services.filter(item => item.health?.status === 'HEALTHY').length;
  return <>
    <div className="summary-grid">
      <Panel title={t('Services')}><p className="summary-value">{services.length}</p></Panel>
      <Panel title={t('Healthy services')}><p className="summary-value">{healthy}</p></Panel>
      <Panel title={t('Resources')}><p className="summary-value">{snapshot.graph.nodes.filter(node => node.resource_id).length}</p></Panel>
      <Panel title={t('Environment revision')}><p className="summary-value">{snapshot.environment_revision}</p></Panel>
    </div>
    <Panel title={t('Services')} action={can(p.startRun) && services.length > 0 ?
      <button className="button primary" onClick={() => setDeploy(true)}><Play size={15} />{t('Run pipeline')}</button> : undefined}>
      <ServiceSummary services={services} />
    </Panel>
    {deploy && <RunDialog initialServiceId={view.serviceId} close={() => setDeploy(false)} />}
    <Panel title={t('Infrastructure')}><div className="panel-footer overview-links"><TextButton onClick={() => go({ page: 'architecture' })}>{t('Open architecture')}</TextButton>
      <TextButton onClick={() => go({ page: 'resources' })}>{t('Resources')}</TextButton>
      {can(p.readPlans) && <TextButton onClick={() => go({ page: 'operations' })}>{t('Plan history')}</TextButton>}
    </div></Panel>
  </>;
}

export function ServiceSummary({ services }: { services: Service[] }) {
  const { go } = useWorkspace();
  const { t } = useLocale();
  return <LoadState empty={!services.length ? t('No services have been registered.') : undefined}>
    <Table headers={[t('Service'), t('Type'), t('Health'), t('Tasks'), t('Endpoint'), '']}>{services.map(service => {
      const href = safeUrl(service.health?.endpoint_url);
      return <tr key={service.id}>
        <td><div className="table-name"><Server size={17} /><strong>{service.slug}</strong></div></td>
        <td>{service.kind === 'WORKER' ? t('Worker') : t('HTTP service')}</td>
        <td><Status value={service.health?.status} />{service.health?.stale && <span className="muted"> · {t('Stale')}</span>}</td>
        <td>{service.health?.healthy_tasks ?? '—'} / {service.health?.desired_tasks ?? '—'}</td>
        <td>{href && !demoMode ? <a href={href} target="_blank" rel="noreferrer" className="out-link">{new URL(href).hostname}<ArrowUpRight size={13} /></a>
          : href ? <code>{new URL(href).hostname}</code> : '—'}</td>
        <td><TextButton onClick={() => go({ page: 'services', serviceId: service.id })}>{t('Details')}</TextButton></td>
      </tr>;
    })}</Table>
  </LoadState>;
}

export function RunDialog({ close, initialServiceId }: { close: () => void; initialServiceId?: string }) {
  const { snapshot, scope, go, refresh, notify, can } = useWorkspace();
  const { t } = useLocale();
  const [serviceId, setServiceId] = useState(initialServiceId ?? snapshot.services[0]?.id ?? '');
  const [refInput, setRefInput] = useState<string>();
  const service = snapshot.services.find(item => item.id === serviceId);
  const config = useQuery({ queryKey: [...scopeKey(scope), 'configuration', serviceId],
    queryFn: ({ signal }) => api.configuration(scope, serviceId, signal), enabled: !!serviceId && can(p.readConfiguration) });
  const configuredBranch = (config.data?.application_spec.source as { branch?: unknown } | undefined)?.branch;
  return <Dialog title={t('Run pipeline')} confirm={t('Start run')} close={close} submit={async (form, key) => {
    const ref = valueOf(form, 'run-ref');
    const body = /^[a-f0-9]{40}$/i.test(ref) ? { commit_sha: ref } : { ref };
    const run = await api.startRun(scope, { service_id: serviceId, ...body }, key);
    refresh();
    notify(t('Pipeline run queued.'));
    go({ page: 'pipelines', runId: run.run_id });
  }}>
    <Field name="run-service" label={t('Service')}><select id="run-service" value={serviceId} required onChange={event => {
      setServiceId(event.target.value);
      setRefInput(undefined);
    }}>
      {snapshot.services.map(item => <option key={item.id} value={item.id}>{item.slug}</option>)}
    </select></Field>
    <Field name="run-ref" label={t('Branch, tag or commit SHA')}><input id="run-ref" name="run-ref" required
      value={refInput ?? (typeof configuredBranch === 'string' ? configuredBranch : service?.default_branch ?? '')}
      onChange={event => setRefInput(event.target.value)} /></Field>
  </Dialog>;
}

export function Steps({ steps }: { steps?: Step[] }) {
  const { t } = useLocale();
  if (!steps?.length) return <LoadState empty={t('No steps have been reported.')} />;
  return <ol className="steps">{steps.map((item, index) => <li key={item.id ?? index}>
    <span className="step-marker">{item.status === 'SUCCEEDED' ? <Check size={13} /> : index + 1}</span>
    <div><strong>{item.name}</strong>{item.reason && <p>{item.reason}</p>}</div><Status value={item.status} />
  </li>)}</ol>;
}

export function Pipelines() {
  const { view, go, scope, snapshot, can, refresh, notify, openLogs } = useWorkspace();
  const { t } = useLocale();
  const [start, setStart] = useState(false);
  const [retry, setRetry] = useState(false);
  const read = can(p.readRuns);
  const runs = useInfiniteQuery({
    queryKey: [...scopeKey(scope), 'runs', view.serviceId], enabled: read && !view.runId,
    queryFn: ({ pageParam, signal }) => api.runs(scope, { cursor: pageParam, service_id: view.serviceId }, signal),
    initialPageParam: undefined as string | undefined, getNextPageParam: last => last.next_cursor ?? undefined,
    refetchInterval: query => query.state.data?.pages.some(page => page.items.some(run => pendingRun(run.status))) ? 3500 : false,
  });
  const currentRun = useQuery({
    queryKey: [...scopeKey(scope), 'run', view.runId], enabled: !!view.runId && read,
    queryFn: ({ signal }) => api.run(scope, view.runId!, signal),
    refetchInterval: query => pendingRun(query.state.data?.status) ? 2200 : false,
  });
  const list = runs.data?.pages.flatMap(page => page.items) ?? [];
  const active = currentRun.data;
  const showLogs = can(p.readLogs);
  return <>
    <Panel title={t('Pipeline runs')} action={<div className="button-row">
      {(view.runId || view.serviceId) && <button className="button" onClick={() => go({ page: 'pipelines' })}><ArrowLeft size={15} />{t('All runs')}</button>}
      {can(p.startRun) && snapshot.services.length > 0 && <button className="button primary" onClick={() => setStart(true)}><Play size={15} />{t('Run pipeline')}</button>}
    </div>}>
      {read ? view.runId ? <LoadState pending={currentRun.isPending} error={currentRun.error} retry={() => void currentRun.refetch()}>
        {active && <>
          <div className="record-summary"><div><span className="eyebrow">{t('Run')}</span><code>{active.id}</code></div><Status value={active.status} />
            <div><span className="eyebrow">{t('Commit')}</span><code>{active.commit_sha?.slice(0, 9) ?? active.ref ?? '—'}</code></div>
            <span className="muted">{timeLabel(active.created_at)}</span></div>
          {active.reason && <div className="notice error">{active.reason}</div>}
          <dl className="service-facts">
            <div><dt>{t('Trigger')}</dt><dd>{active.trigger ?? '—'}</dd></div>
            <div><dt>{t('Application revision')}</dt><dd>{active.application_revision ?? '—'}</dd></div>
            <div><dt>{t('Pipeline revision')}</dt><dd>{active.pipeline_revision ?? '—'}</dd></div>
          </dl>
          <Steps steps={active.stages} />
          <div className="panel-footer">
            {showLogs && <button className="button" onClick={() => openLogs({ runId: active.id })}><Terminal size={15} />{t('Run logs')}</button>}
            <button className="button" onClick={() => go({ page: 'services', serviceId: active.service_id })}>{t('Service details')}</button>
            {active.deployment_id && can(p.readDeployments) && <button className="button" onClick={() => go({ page: 'deployments', serviceId: active.service_id, deploymentId: active.deployment_id! })}>{t('View release')}</button>}
            {active.plan_id && can(p.readPlans) && <button className="button" onClick={() => go({ page: 'operations', planId: active.plan_id! })}><GitBranch size={15} />{t('View plan')}</button>}
            {active.status === 'FAILED' && can(p.retryRun) && <button className="button" onClick={() => setRetry(true)}><RotateCcw size={15} />{t('Retry run')}</button>}
          </div>
        </>}
      </LoadState> : <LoadState pending={runs.isPending} error={runs.error} retry={() => void runs.refetch()} empty={!list.length ? t('No pipeline runs yet.') : undefined}>
        <Table headers={[t('Run'), t('Service'), t('Commit'), t('Status'), t('Created'), '']}>{list.map(run => <tr key={run.id}>
          <td><button className="table-link" onClick={() => go({ page: 'pipelines', runId: run.id })}>{run.id}</button></td>
          <td>{snapshot.services.find(service => service.id === run.service_id)?.slug ?? run.service_id}</td>
          <td><code>{run.commit_sha?.slice(0, 9) ?? run.ref ?? '—'}</code></td><td><Status value={run.status} /></td><td>{timeLabel(run.created_at)}</td>
          <td>{showLogs && <TextButton onClick={() => go({ page: 'observability', runId: run.id })}>{t('Logs')}</TextButton>}</td>
        </tr>)}</Table>
        {runs.hasNextPage && <div className="panel-footer"><button className="button" disabled={runs.isFetchingNextPage} onClick={() => void runs.fetchNextPage()}>{t('Load more')}</button></div>}
      </LoadState> : <LoadState empty={t('Pipeline history is unavailable with your current access.')} />}
    </Panel>
    {start && <RunDialog initialServiceId={active?.service_id ?? view.serviceId} close={() => setStart(false)} />}
    {retry && active && <Dialog title={t('Retry pipeline run')} description={t('A new attempt uses the original commit and configuration revisions.')}
      confirm={t('Retry run')} close={() => setRetry(false)} submit={async (_, key) => {
        const result = await api.retryRun(scope, active.id, key);
        refresh();
        notify(t('Pipeline retry queued.'));
        go({ page: 'pipelines', runId: result.run_id });
      }} />}
  </>;
}

export function Deployments() {
  const { scope, snapshot, view, can, go, refresh, notify } = useWorkspace();
  const { t } = useLocale();
  const [rollback, setRollback] = useState<string>();
  const deployments = useInfiniteQuery({
    queryKey: [...scopeKey(scope), 'deployments', view.serviceId], enabled: !view.deploymentId,
    queryFn: ({ pageParam, signal }) => api.deployments(scope, { cursor: pageParam, service_id: view.serviceId }, signal),
    initialPageParam: undefined as string | undefined, getNextPageParam: last => last.next_cursor ?? undefined,
  });
  const list = deployments.data?.pages.flatMap(page => page.items) ?? [];
  const detail = useQuery({ queryKey: [...scopeKey(scope), 'deployment', view.deploymentId, view.serviceId], enabled: !!view.deploymentId,
    queryFn: ({ signal }) => api.deployment(scope, view.deploymentId!, view.serviceId, signal) });
  const serviceFor = (release: Deployment) => snapshot.services.find(item => item.id === release.service_id);
  const isActive = (release: Deployment) => {
    const service = serviceFor(release);
    return release.id === (service?.active_deployment_id ?? service?.health?.active_deployment_id);
  };
  const canRollback = (release: Deployment) => !isActive(release) && can(p.rollback) && release.can_rollback !== false
    && ['HEALTHY', 'ROLLED_BACK'].includes(release.status);
  const release = detail.data;
  return <>
    {view.deploymentId ? <Panel title={t('Release details')} action={<button className="button" onClick={() => go({ page: 'deployments', serviceId: view.serviceId })}>
      <ArrowLeft size={15} />{t('Release history')}</button>}>
      <LoadState pending={detail.isPending} error={detail.error} retry={() => void detail.refetch()}>
        {release && <>
          <div className="record-summary"><code>{release.id}</code><Status value={release.status} />{isActive(release) && <span className="chip accent">{t('Active')}</span>}</div>
          <dl className="service-facts">
            <div><dt>{t('Service')}</dt><dd>{serviceFor(release)?.slug ?? release.service_id}</dd></div>
            <div><dt>{t('Commit')}</dt><dd><code>{release.commit_sha ?? '—'}</code></dd></div>
            <div><dt>{t('Created')}</dt><dd>{timeLabel(release.created_at)}</dd></div>
            <div><dt>{t('Image digest')}</dt><dd><code>{release.image_digest ?? '—'}</code></dd></div>
          </dl>
          {release.reason && <p className="panel-text">{release.reason}</p>}
          <div className="panel-footer">
            {serviceFor(release) && <button className="button" onClick={() => go({ page: 'services', serviceId: release.service_id })}>{t('Service details')}</button>}
            {release.run_id && can(p.readRuns) && <button className="button" onClick={() => go({ page: 'pipelines', serviceId: release.service_id, runId: release.run_id })}>{t('View run')}</button>}
            {can(p.readLogs) && <button className="button" onClick={() => go({ page: 'observability', serviceId: release.service_id, deploymentId: release.id })}>{t('Logs')}</button>}
            {canRollback(release) && <button className="button" onClick={() => setRollback(release.id)}>{t('Rollback')}</button>}
          </div>
        </>}
      </LoadState>
    </Panel> : <Panel title={t('Release history')} action={view.serviceId && <button className="button" onClick={() => go({ page: 'deployments' })}>{t('All releases')}</button>}>
      <LoadState pending={deployments.isPending} error={deployments.error} retry={() => void deployments.refetch()} empty={!list.length ? t('No deployments yet.') : undefined}>
        <Table headers={[t('Release'), t('Service'), t('Commit'), t('Status'), t('Created'), '']}>{list.map(release => {
          const service = serviceFor(release);
          const active = isActive(release);
          return <tr key={release.id}>
            <td><div className="button-row"><button className="table-link" onClick={() => go({ page: 'deployments', serviceId: release.service_id, deploymentId: release.id })}>{release.id}</button>{active && <span className="chip accent">{t('Active')}</span>}</div></td>
            <td>{service?.slug ?? release.service_id}</td><td><code title={release.image_digest}>{release.commit_sha?.slice(0, 9) ?? '—'}</code></td>
            <td><Status value={release.status} /></td><td>{timeLabel(release.created_at)}</td>
            <td><div className="button-row">
              {can(p.readLogs) && <button className="button small" onClick={() => go({ page: 'observability', deploymentId: release.id })}>{t('Logs')}</button>}
              {canRollback(release) &&
                <button className="button small" onClick={() => setRollback(release.id)}>{t('Rollback')}</button>}
            </div></td>
          </tr>;
        })}</Table>
        {deployments.hasNextPage && <div className="panel-footer"><button className="button" disabled={deployments.isFetchingNextPage}
          onClick={() => void deployments.fetchNextPage()}>{t('Load more')}</button></div>}
      </LoadState>
    </Panel>}
    {rollback && <Dialog title={t('Restore release')} description={t('LaunchSpan checks compatibility before starting the rollback.')}
      confirm={t('Request rollback')} close={() => setRollback(undefined)} submit={async (_, key) => {
        const operation = await api.rollback(scope, rollback, key);
        refresh();
        notify(t('Rollback queued.'));
        if (can(p.readOperations)) go({ page: 'operations', operationId: operation.operation_id, deploymentId: rollback });
      }} />}
  </>;
}
