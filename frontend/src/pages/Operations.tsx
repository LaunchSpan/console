import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ClipboardList, Eye, GitBranch, RotateCcw, ShieldCheck, Terminal, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { permission as p } from '../api/permissions';
import type { DraftChange, Plan } from '../api/types';
import { Dialog, Field, LoadState, Panel, Status, Table, TextButton, timeLabel, valueOf, words } from '../components/ui';
import { useLocale } from '../i18n';
import { pendingOperation, pendingPlan, scopeKey, useWorkspace } from '../workspace';
import { Steps } from './Delivery';

const changeTarget = (change: DraftChange) => 'name' in change ? change.name : 'resource_name' in change ? change.resource_name
  : 'resource_id' in change ? change.resource_id : 'service_id' in change ? change.service_id : 'binding_id' in change ? change.binding_id : '—';
const renderValue = (value: unknown) => value === undefined ? '—' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);

export function Operations() {
  const { scope, view, snapshot, draft, can, go, notify, refresh, clearDraft } = useWorkspace();
  const { t } = useLocale();
  const [dialog, setDialog] = useState<'prepare' | 'approve' | 'reject' | 'retry' | null>(null);
  const [submittedId, setSubmittedId] = useState(view.planId);
  const read = can(p.readPlans);
  const plans = useInfiniteQuery({
    queryKey: [...scopeKey(scope), 'plans'], enabled: read && !view.planId && !view.operationId,
    queryFn: ({ pageParam, signal }) => api.plans(scope, { cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined, getNextPageParam: last => last.next_cursor ?? undefined,
    refetchInterval: query => query.state.data?.pages.some(page => page.items.some(item => pendingPlan(item.status))) ? 3000 : false,
  });
  const plan = useQuery({
    queryKey: [...scopeKey(scope), 'plan', view.planId], enabled: read && !!view.planId,
    queryFn: ({ signal }) => api.plan(scope, view.planId!, signal),
    refetchInterval: query => pendingPlan(query.state.data?.status) ? 2000 : false,
  });
  const activePlan = plan.data;
  const opId = view.operationId ?? activePlan?.operation_id ?? undefined;
  const operation = useQuery({
    queryKey: [...scopeKey(scope), 'operation', opId], enabled: !!opId && can(p.readOperations),
    queryFn: ({ signal }) => api.operation(scope, opId!, signal),
    refetchInterval: query => pendingOperation(query.state.data?.status) ? 2000 : false,
  });
  const list = plans.data?.pages.flatMap(page => page.items) ?? [];
  const staleDraft = draft && draft.revision !== snapshot.environment_revision;
  const destroy = activePlan?.kind === 'DESTROY';
  const planReady = activePlan?.status === 'PENDING_APPROVAL'
    && (!activePlan.expires_at || new Date(activePlan.expires_at).getTime() > Date.now());
  const canDecideDestroy = !destroy || can(p.destroyEnvironment);
  const canPrepare = can(p.createPlan) && (!draft?.changes.some(change => change.type === 'destroy_environment') || can(p.destroyEnvironment));

  return <>
    {draft && <Panel title={<><GitBranch size={17} />{t('Infrastructure draft')}</>} action={<div className="button-row">
      <button className="button" onClick={clearDraft}><Trash2 size={15} />{t('Discard draft')}</button>
      {canPrepare && <button className="button primary" disabled={!!staleDraft} onClick={() => setDialog('prepare')}><ClipboardList size={15} />{t('Create plan')}</button>}
    </div>}>
      <div className="panel-text">
        {staleDraft ? <div className="notice error" role="alert">{t('The environment revision changed. Discard this draft and stage the changes again.')}</div>
          : <p>{t('Base environment revision {revision}', { revision: draft.revision })}</p>}
      </div>
      <Table headers={[t('Action'), t('Target')]}>{draft.changes.map((change, index) => <tr key={index}>
        <td>{t(words(change.type))}</td><td><code>{changeTarget(change) === '—' ? snapshot.slug : changeTarget(change)}</code></td>
      </tr>)}</Table>
    </Panel>}

    {read && view.planId && <Panel title={t('Plan review')} action={<button className="button" onClick={() => go({ page: 'operations' })}><ArrowLeft size={15} />{t('All plans')}</button>}>
      <LoadState pending={plan.isPending} error={plan.error} retry={() => void plan.refetch()}>
        {activePlan && <>
          <div className="record-summary"><code>{activePlan.id}</code><Status value={activePlan.status} /><span>{t(words(activePlan.kind))}</span>
            <span className="muted">{t('Expires')} {timeLabel(activePlan.expires_at)}</span>
          </div>
          {activePlan.reason && <div className="notice error">{activePlan.reason}</div>}
          <PlanDiff plan={activePlan} />
          {planReady && canDecideDestroy && <div className="panel-footer">
            {can(p.rejectPlan) && <button className="button" onClick={() => setDialog('reject')}>{t('Reject plan')}</button>}
            {can(p.approvePlan) && activePlan.plan_checksum && <button className={`button ${destroy ? 'destructive' : 'primary'}`} onClick={() => setDialog('approve')}>
              <ShieldCheck size={15} />{destroy ? t('Review destroy approval') : t('Approve plan')}
            </button>}
          </div>}
        </>}
      </LoadState>
    </Panel>}

    {can(p.readOperations) && opId && <Panel title={t('Operation')} action={view.operationId ?
      <button className="button" onClick={() => go({ page: 'operations' })}><ArrowLeft size={15} />{t('Operations')}</button> : undefined}>
      <LoadState pending={operation.isPending} error={operation.error} retry={() => void operation.refetch()}>
        {operation.data && <>
          <div className="record-summary"><code>{operation.data.id}</code><Status value={operation.data.status} /></div>
          {operation.data.reason && <div className="notice error">{operation.data.reason}</div>}
          <Steps steps={operation.data.steps} />
          <div className="panel-footer">
            {can(p.readLogs) && <button className="button" onClick={() => go({ page: 'observability', operationId: opId, deploymentId: view.deploymentId })}><Terminal size={15} />{t('Operation logs')}</button>}
            {view.deploymentId && can(p.readDeployments) && <button className="button" onClick={() => go({ page: 'deployments', deploymentId: view.deploymentId })}>{t('View release')}</button>}
            {operation.data.can_retry && <button className="button" onClick={() => setDialog('retry')}><RotateCcw size={15} />{t('Retry operation')}</button>}
          </div>
        </>}
      </LoadState>
    </Panel>}

    {read && !view.planId && !view.operationId && <Panel title={t('Plan history')}>
      <LoadState pending={plans.isPending} error={plans.error} retry={() => void plans.refetch()} empty={!list.length ? t('No plans have been created.') : undefined}>
        <Table headers={[t('Plan'), t('Type'), t('Status'), t('Created'), '']}>{list.map(item => <tr key={item.id}>
          <td><code>{item.id}</code></td><td>{t(words(item.kind))}</td><td><Status value={item.status} /></td><td>{timeLabel(item.created_at)}</td>
          <td><TextButton onClick={() => go({ page: 'operations', planId: item.id })}>{t('Review')}</TextButton></td>
        </tr>)}</Table>
        {plans.hasNextPage && <div className="panel-footer"><button className="button" disabled={plans.isFetchingNextPage}
          onClick={() => void plans.fetchNextPage()}>{t('Load more')}</button></div>}
      </LoadState>
    </Panel>}
    {submittedId && !read && <Panel title={t('Plan queued')}><p className="panel-text"><code>{submittedId}</code></p></Panel>}

    {dialog === 'prepare' && draft && <Dialog title={t('Create infrastructure plan')} confirm={t('Prepare plan')} close={() => setDialog(null)}
      description={t('LaunchSpan calculates the infrastructure diff for review.')}
      submit={async () => {
        const result = await api.createPlan(scope, draft.revision, draft.changes, draft.idempotencyKey);
        clearDraft();
        refresh();
        notify(t('Infrastructure plan queued.'));
        setSubmittedId(result.plan_id);
        if (read) go({ page: 'operations', planId: result.plan_id });
      }}>
      <p>{t('Base environment revision {revision}', { revision: draft.revision })}</p>
    </Dialog>}

    {dialog === 'approve' && activePlan?.plan_checksum && <Dialog title={destroy ? t('Approve environment destruction') : t('Approve infrastructure plan')}
      description={destroy ? t('Confirm the target and data impact before queuing this destructive operation.') : t('Apply the revision and checksum shown in this review.')}
      confirm={destroy ? t('Approve destroy') : t('Approve and apply')} destructive={destroy} close={() => setDialog(null)}
      submit={async (form, key) => {
        const slug = valueOf(form, 'destroy-name');
        if (destroy && (slug !== snapshot.slug || form.get('data-confirmed') !== 'on')) {
          throw new Error(t('Enter the exact environment slug and confirm data impact.'));
        }
        await api.approvePlan(scope, activePlan.id, activePlan.plan_checksum!, destroy ? slug : undefined, key);
        refresh();
        notify(t('Apply queued.'));
      }}>
      <code className="checksum">{activePlan.plan_checksum}</code>
      {destroy && <>
        <Field name="destroy-name" label={t('Type {slug} to confirm', { slug: snapshot.slug })}><input id="destroy-name" name="destroy-name" required autoComplete="off" /></Field>
        <label className="checkbox-field"><input name="data-confirmed" type="checkbox" required />{t('I confirm the data impact in this plan.')}</label>
      </>}
    </Dialog>}

    {dialog === 'reject' && activePlan && <Dialog title={t('Reject plan')} confirm={t('Reject plan')} close={() => setDialog(null)}
      submit={async form => { await api.rejectPlan(scope, activePlan.id, valueOf(form, 'reject-reason')); refresh(); notify(t('Plan rejected.')); }}>
      <Field name="reject-reason" label={t('Reason (optional)')}><textarea id="reject-reason" name="reject-reason" rows={3} maxLength={500} /></Field>
    </Dialog>}

    {dialog === 'retry' && opId && <Dialog title={t('Retry operation')} confirm={t('Retry operation')} close={() => setDialog(null)}
      submit={async (_, key) => { await api.retryOperation(scope, opId, key); refresh(); notify(t('Operation retry queued.')); }} />}
  </>;
}

function PlanDiff({ plan }: { plan: Plan }) {
  const { t } = useLocale();
  return <LoadState empty={!plan.changes?.length ? t('No changes have been reported for this plan.') : undefined}>
    {plan.changes?.map((change, index) => <div className="diff-row" key={index}>
      <div className="diff-heading"><Eye size={15} /><strong>{change.target ?? '—'}</strong><Status value={t(words(change.action))} neutral /></div>
      <div className="diff-values"><div><small>{t('Before')}</small><pre>{renderValue(change.before)}</pre></div>
        <div><small>{t('After')}</small><pre>{renderValue(change.after)}</pre></div></div>
      <dl className="diff-meta">
        {change.permission_effects != null && <><dt>{t('Permissions')}</dt><dd>{renderValue(change.permission_effects)}</dd></>}
        {change.network_effects != null && <><dt>{t('Network')}</dt><dd>{renderValue(change.network_effects)}</dd></>}
        {change.data_impact != null && <><dt>{t('Data impact')}</dt><dd>{renderValue(change.data_impact)}</dd></>}
        {change.rollout_required && <><dt>{t('Rollout')}</dt><dd>{t('Required')}</dd></>}
      </dl>
    </div>)}
  </LoadState>;
}
