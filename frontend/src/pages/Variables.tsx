import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, KeyRound, LockKeyhole, Pencil, Play, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { permission as p } from '../api/permissions';
import type { Configuration, Service } from '../api/types';
import { ActionMenu } from '../components/ActionMenu';
import { AddButton, Dialog, Field, LoadState, Panel, Table, valueOf } from '../components/ui';
import { useLocale } from '../i18n';
import { fieldText, specSection } from '../serviceConfiguration';
import { scopeKey, useWorkspace } from '../workspace';
import { RunDialog } from './Delivery';

type Variable = { name: string; value: string; kind: 'plain' | 'secret' };

export function Variables() {
  const { snapshot, view, go, can } = useWorkspace();
  const { t } = useLocale();
  const selected = view.serviceId ? snapshot.services.find(item => item.id === view.serviceId) : snapshot.services[0];
  return <Panel title={<><KeyRound size={17} />{t('Service variables')}</>} action={selected && <button className="button" onClick={() => go({ page: 'services', serviceId: selected.id, serviceSection: 'runtime' })}>
    {t('Runtime settings')}<ArrowUpRight size={15} />
  </button>}>
    {snapshot.services.length ? <div className="filters"><label>{t('Service')}<select value={selected?.id ?? ''} onChange={event => go({ page: 'variables', serviceId: event.target.value })}>
      {!selected && <option value="" disabled>{t('Choose a service')}</option>}
      {snapshot.services.map(item => <option key={item.id} value={item.id}>{item.slug}</option>)}
    </select></label></div> : <div className="panel-text"><p>{t('Register a service before adding variables.')}</p>
      {can(p.createService) && <button className="button" onClick={() => go({ page: 'services' })}>{t('Go to services')}</button>}
    </div>}
    {selected && <ServiceVariables key={selected.id} service={selected} />}
  </Panel>;
}

function ServiceVariables({ service }: { service: Service }) {
  const { scope, can, refresh, notify } = useWorkspace();
  const { t } = useLocale();
  const [edit, setEdit] = useState<{ item?: Variable; original: Configuration; remove?: boolean }>();
  const [run, setRun] = useState(false);
  const query = useQuery({ queryKey: [...scopeKey(scope), 'configuration', service.id], queryFn: ({ signal }) => api.configuration(scope, service.id, signal) });
  const config = query.data;
  const runtime = specSection(config?.application_spec.runtime);
  const entries: Variable[] = [
    ...Object.entries(specSection(runtime.variables)).map(([name, value]): Variable => ({ name, value: fieldText(value), kind: 'plain' })),
    ...Object.entries(specSection(runtime.secret_references)).map(([name, value]): Variable => ({ name, value: fieldText(value), kind: 'secret' })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const writable = can(p.editApplication);

  async function saveVariable(original: Configuration, previous?: Variable, next?: Variable) {
    const current = specSection(original.application_spec.runtime);
    let plain = { ...specSection(current.variables) };
    let secret = { ...specSection(current.secret_references) };
    if (previous) delete (previous.kind === 'secret' ? secret : plain)[previous.name];
    if (next) {
      if (Object.hasOwn(plain, next.name) || Object.hasOwn(secret, next.name)) throw new Error(t('A variable already uses this name.'));
      if (next.kind === 'secret') secret = { ...secret, [next.name]: next.value };
      else plain = { ...plain, [next.name]: next.value };
    }
    await api.saveRevision(scope, service.id, 'application', original.application_revision, {
      ...original.application_spec, runtime: { ...current, variables: plain, secret_references: secret },
    });
    await query.refetch();
    refresh();
    notify(t('Variables saved. Run a pipeline to deploy the new configuration.'));
  }

  return <LoadState pending={query.isPending} error={query.error} retry={() => void query.refetch()}>
    {config && <>
      <div className="panel-footer variable-toolbar">
        <div><strong>{service.slug}</strong><p className="muted">{t('Changes are deployed on the next successful rollout.')}</p></div>
        <div className="button-row">
          {writable && <AddButton onClick={() => setEdit({ original: config })}>{t('Add variable')}</AddButton>}
          {can(p.startRun) && <button className="button" onClick={() => setRun(true)}><Play size={15} />{t('Run pipeline')}</button>}
        </div>
      </div>
      <LoadState empty={!entries.length ? t('No variables have been configured.') : undefined}>
        <Table headers={[t('Variable'), t('Type'), t('Value'), '']}>{entries.map(item => <tr key={`${item.kind}:${item.name}`}>
          <td><code>{item.name}</code></td><td><span className="chip">{item.kind === 'secret' ? t('Secret reference') : t('Plain text')}</span></td>
          <td>{item.kind === 'secret' ? <span className="variable-secret"><LockKeyhole size={14} />{t('Stored in secret provider')}</span> : <code>{item.value}</code>}</td>
          <td>{writable && <ActionMenu label={t('Actions for {name}', { name: item.name })} actions={[
            { icon: Pencil, label: t('Edit variable'), select: () => setEdit({ item, original: config }) },
            { icon: Trash2, label: t('Remove variable'), destructive: true, select: () => setEdit({ item, original: config, remove: true }) },
          ]} />}</td>
        </tr>)}</Table>
      </LoadState>
    </>}
    {run && <RunDialog initialServiceId={service.id} close={() => setRun(false)} />}
    {edit?.remove && <Dialog title={t('Remove variable')} description={service.slug} confirm={t('Remove variable')} destructive close={() => setEdit(undefined)}
      submit={() => saveVariable(edit.original, edit.item)}><p><code>{edit.item?.name}</code></p></Dialog>}
    {edit && !edit.remove && <VariableEditor item={edit.item} service={service.slug} close={() => setEdit(undefined)}
      save={next => saveVariable(edit.original, edit.item, next)} />}
  </LoadState>;
}

function VariableEditor({ item, service, close, save }: { item?: Variable; service: string; close: () => void; save: (variable: Variable) => Promise<void> }) {
  const { t } = useLocale();
  const [kind, setKind] = useState(item?.kind ?? 'plain');
  const [openingKind] = useState(kind);
  return <Dialog title={t(item ? 'Edit variable' : 'Add variable')} description={service} confirm={t('Save variable')} close={close} submit={form => {
    const name = valueOf(form, 'variable-name');
    const value = kind === 'secret' ? valueOf(form, 'variable-value') : String(form.get('variable-value') ?? '');
    if (kind === 'secret' && !value) throw new Error(t('Enter a secret reference ID.'));
    return save({ name, value, kind });
  }}>
    <Field name="variable-name" label={t('Variable name')}><input id="variable-name" name="variable-name" defaultValue={item?.name} required pattern="[A-Za-z_][A-Za-z0-9_]*" /></Field>
    <Field name="variable-kind" label={t('Type')}><select id="variable-kind" value={kind} onChange={event => setKind(event.target.value === 'secret' ? 'secret' : 'plain')}>
      <option value="plain">{t('Plain text')}</option><option value="secret">{t('Secret reference')}</option>
    </select></Field>
    <Field name="variable-value" label={t(kind === 'secret' ? 'Secret reference ID' : 'Value')}
      hint={kind === 'secret' ? t('Enter the existing reference ID from the secret provider configuration.') : undefined}>
      <input key={kind} id="variable-value" name="variable-value" required={kind === 'secret'} autoComplete="off" defaultValue={openingKind === kind ? item?.value : ''} />
    </Field>
  </Dialog>;
}
