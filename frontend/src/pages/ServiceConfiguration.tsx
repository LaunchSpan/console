import { useState } from 'react';
import { ArrowUpRight, Pencil } from 'lucide-react';
import { api } from '../api/client';
import { permission as p } from '../api/permissions';
import type { Configuration, Service } from '../api/types';
import { Dialog, Field, Panel, Table, valueOf } from '../components/ui';
import { useLocale } from '../i18n';
import { fieldText, specSection } from '../serviceConfiguration';
import { type ServiceSection, useWorkspace } from '../workspace';

const templateStages = ['checkout', 'container_build', 'registry_push', 'infrastructure_validation', 'ecs_deployment', 'healthcheck']
  .map(type => ({ id: type, type }));

export function ServiceConfiguration({ service, section, configuration, onSave }: {
  service: Service; section: ServiceSection; configuration: Configuration; onSave: () => Promise<unknown>;
}) {
  const { can, go, scope, notify, refresh } = useWorkspace();
  const { t } = useLocale();
  const [edit, setEdit] = useState<Configuration>();
  const isPipeline = section === 'pipeline';
  const revision = isPipeline ? configuration.pipeline_revision : configuration.application_revision;
  const spec = isPipeline ? configuration.pipeline_spec : configuration.application_spec;
  const source = specSection(spec.source);
  const build = specSection(spec.build);
  const runtime = specSection(spec.runtime);
  const trigger = specSection(spec.trigger);
  const stages = Array.isArray(spec.stages) ? spec.stages.map(specSection) : [];
  const title = section === 'repository' ? t('Repository and build') : section === 'runtime' ? t('Runtime settings') : t('Pipeline configuration');
  const values = section === 'repository' ? [
    [t('Repository'), service.repository ?? service.repository_id],
    [t('Default branch'), fieldText(source.branch) || service.default_branch],
    [t('Build context'), fieldText(build.root_directory)],
    [t('Build provider'), fieldText(build.provider)],
  ] : section === 'runtime' ? [
    [t('Container port'), fieldText(runtime.port)], [t('Health check path'), fieldText(runtime.healthcheck)],
    [t('CPU units'), fieldText(runtime.cpu)], [t('Memory (MiB)'), fieldText(runtime.memory_mib)],
  ] : [
    [t('Name'), fieldText(spec.name)], [t('Trigger'), fieldText(trigger.event)],
    [t('Branches'), Array.isArray(trigger.branches) ? trigger.branches.join(', ') : ''],
    [t('Application revision'), fieldText(spec.application_spec_revision)],
  ];
  return <>
    <Panel title={title} action={<div className="button-row">
      {section === 'runtime' && <button className="button" onClick={() => go({ page: 'variables', serviceId: service.id })}>{t('Variables')}<ArrowUpRight size={15} /></button>}
      {isPipeline && can(p.readRuns) && <button className="button" onClick={() => go({ page: 'pipelines', serviceId: service.id })}>{t('Pipeline runs')}<ArrowUpRight size={15} /></button>}
      {can(isPipeline ? p.editPipeline : p.editApplication) && <button className="button primary" disabled={isPipeline && configuration.application_revision == null}
        onClick={() => setEdit(configuration)}><Pencil size={15} />{t('Edit configuration')}</button>}
    </div>}>
      <div className="record-summary"><span className="chip">{t('Revision {revision}', { revision: revision ?? '—' })}</span></div>
      {isPipeline && configuration.application_revision == null && <p className="panel-text">{t('Save the repository or runtime configuration before setting up a pipeline.')}</p>}
      <dl className="service-facts">{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
      {isPipeline && stages.length > 0 && <Table headers={[t('Stage'), t('Type'), t('Command')]}>{stages.map((stage, index) => <tr key={fieldText(stage.id) || index}>
        <td>{fieldText(stage.id) || index + 1}</td><td>{fieldText(stage.type)}</td><td><code>{fieldText(stage.command) || '—'}</code></td>
      </tr>)}</Table>}
    </Panel>
    {edit && <ConfigurationForm section={section} service={service} configuration={edit} title={title} close={() => setEdit(undefined)}
      save={async next => {
        await api.saveRevision(scope, service.id, isPipeline ? 'pipeline' : 'application',
          isPipeline ? edit.pipeline_revision : edit.application_revision, next);
        await onSave();
        refresh();
        notify(t('Configuration revision saved.'));
      }} />}
  </>;
}

function ConfigurationForm({ section, service, configuration, title, close, save }: {
  section: ServiceSection; service: Service; configuration: Configuration; title: string; close: () => void;
  save: (spec: Record<string, unknown>) => Promise<void>;
}) {
  const { t } = useLocale();
  const isPipeline = section === 'pipeline';
  const spec = isPipeline ? configuration.pipeline_spec : configuration.application_spec;
  const source = specSection(spec.source);
  const build = specSection(spec.build);
  const runtime = specSection(spec.runtime);
  const trigger = specSection(spec.trigger);
  const [provider, setProvider] = useState(fieldText(build.provider) || 'dockerfile');
  const [push, setPush] = useState(trigger.event === 'push');
  const existingStages: unknown[] = Array.isArray(spec.stages) && spec.stages.length ? spec.stages : templateStages;
  const testStage = existingStages.find(stage => {
    const entry = specSection(stage);
    return entry.id === 'test' && entry.type === 'command';
  });
  async function submit(form: FormData) {
    if (isPipeline) {
      const branches = valueOf(form, 'pipeline-branches').split(',').map(branch => branch.trim()).filter(Boolean);
      if (push && !branches.length) throw new Error(t('Enter at least one branch for automatic runs.'));
      const command = valueOf(form, 'pipeline-test');
      const stages = [...existingStages];
      if (testStage) {
        const index = stages.indexOf(testStage);
        if (command) stages[index] = { ...specSection(testStage), command };
        else stages.splice(index, 1);
      } else if (command) {
        const buildIndex = stages.findIndex(stage => specSection(stage).type === 'container_build');
        stages.splice(buildIndex >= 0 ? buildIndex : stages.length, 0, { id: 'test', type: 'command', command, timeout_seconds: 300 });
      }
      return save({ ...spec, name: valueOf(form, 'pipeline-name'), application_spec_revision: configuration.application_revision,
        trigger: { ...trigger, event: push ? 'push' : 'manual', branches: push ? branches : [] }, stages });
    }

    const next = {
      ...spec,
      source: { branch: service.default_branch || 'main', ...source, repository_id: service.repository_id },
      build: { provider: 'dockerfile', root_directory: '.', ...build },
      runtime: { cpu: 256, memory_mib: 512, ...(service.kind === 'HTTP' ? { port: 3000, healthcheck: '/health' } : {}), ...runtime },
    };
    if (section === 'repository') {
      next.source.branch = valueOf(form, 'source-branch');
      next.build.provider = provider;
      next.build.root_directory = valueOf(form, 'source-root');
    } else {
      next.runtime.cpu = Number(valueOf(form, 'runtime-cpu'));
      next.runtime.memory_mib = Number(valueOf(form, 'runtime-memory'));
      if (service.kind === 'HTTP') {
        next.runtime.port = Number(valueOf(form, 'runtime-port'));
        const path = valueOf(form, 'runtime-health');
        if (!path.startsWith('/') || path.startsWith('//')) throw new Error(t('Enter a health check path beginning with /.'));
        next.runtime.healthcheck = path;
      }
    }
    return save(next);
  }
  return <Dialog title={title} description={service.slug} confirm={t('Save revision')} close={close} submit={submit}>
    {section === 'repository' && <>
      <Field name="source-branch" label={t('Default branch')}><input id="source-branch" name="source-branch" required defaultValue={fieldText(source.branch) || service.default_branch || 'main'} /></Field>
      <Field name="source-root" label={t('Build context')}><input id="source-root" name="source-root" required defaultValue={fieldText(build.root_directory) || '.'} /></Field>
      <Field name="build-provider" label={t('Build provider')}><select id="build-provider" value={provider} onChange={event => setProvider(event.target.value)}>
        {provider !== 'dockerfile' && provider !== 'railpack' && <option value={provider}>{provider}</option>}
        <option value="dockerfile">Dockerfile</option><option value="railpack">Railpack</option>
      </select></Field>
    </>}
    {section === 'runtime' && <>
      {service.kind === 'HTTP' && <>
        <Field name="runtime-port" label={t('Container port')}><input id="runtime-port" name="runtime-port" type="number" min={1} max={65535} required defaultValue={fieldText(runtime.port) || '3000'} /></Field>
        <Field name="runtime-health" label={t('Health check path')}><input id="runtime-health" name="runtime-health" required defaultValue={fieldText(runtime.healthcheck) || '/health'} /></Field>
      </>}
      <Field name="runtime-cpu" label={t('CPU units')}><input id="runtime-cpu" name="runtime-cpu" type="number" min={1} required defaultValue={fieldText(runtime.cpu) || '256'} /></Field>
      <Field name="runtime-memory" label={t('Memory (MiB)')}><input id="runtime-memory" name="runtime-memory" type="number" min={1} required defaultValue={fieldText(runtime.memory_mib) || '512'} /></Field>
    </>}
    {isPipeline && <>
      <Field name="pipeline-name" label={t('Pipeline name')}><input id="pipeline-name" name="pipeline-name" required defaultValue={fieldText(spec.name) || service.slug} /></Field>
      <Field name="pipeline-test" label={t('Test command')} hint={t('Runs before building the container image.')}>
        <input id="pipeline-test" name="pipeline-test" defaultValue={fieldText(specSection(testStage).command)} />
      </Field>
      <label className="checkbox-field"><input type="checkbox" checked={push} onChange={event => setPush(event.target.checked)} />{t('Run automatically on push')}</label>
      {push && <Field name="pipeline-branches" label={t('Branches')} hint={t('Separate branch names with commas.')}>
        <input id="pipeline-branches" name="pipeline-branches" required defaultValue={Array.isArray(trigger.branches) ? trigger.branches.join(', ') : service.default_branch} />
      </Field>}
    </>}
  </Dialog>;
}
