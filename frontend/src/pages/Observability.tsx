import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowUpRight, Terminal } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api/client';
import { permission as p } from '../api/permissions';
import type { MetricPoint } from '../api/types';
import { LoadState, Panel, timeLabel } from '../components/ui';
import { useLocale } from '../i18n';
import { Logs } from './Logs';
import { scopeKey, useWorkspace } from '../workspace';

export function Observability() {
  const { view, can, go } = useWorkspace();
  const { t } = useLocale();
  const tab = (view.metricView && can(p.readMetrics)) || !can(p.readLogs) ? 'metrics' : 'logs';
  return <>
    <div className="segmented text-segmented" aria-label={t('Observability')}>
      {can(p.readLogs) && <button className={tab === 'logs' ? 'selected' : ''} aria-pressed={tab === 'logs'} onClick={() => go({ ...view, metricView: false })}><Terminal size={15} />{t('Logs')}</button>}
      {can(p.readMetrics) && <button className={tab === 'metrics' ? 'selected' : ''} aria-pressed={tab === 'metrics'} onClick={() => go({ page: 'observability', serviceId: view.serviceId, metricView: true })}><Activity size={15} />{t('Metrics')}</button>}
    </div>
    {tab === 'logs' && can(p.readLogs) && <Logs context={view} />}
    {tab === 'metrics' && can(p.readMetrics) && <MetricsPanel />}
  </>;
}

function MetricsPanel() {
  const { view, scope, snapshot, can, go } = useWorkspace();
  const { t } = useLocale();
  const [service, setService] = useState(view.serviceId ?? snapshot.services[0]?.id ?? '');
  const [range, setRange] = useState(60);
  const metrics = useQuery({
    queryKey: [...scopeKey(scope), 'metrics', service, range],
    queryFn: ({ signal }) => {
      const end = Date.now();
      return api.metrics(scope, { service_id: service || undefined, from: new Date(end - range * 60000).toISOString(), to: new Date(end).toISOString() }, signal);
    },
    refetchInterval: 25000,
  });
  const points = metrics.data?.points ?? [];
  return <Panel title={t('Service metrics')} action={can(p.readLogs) && <button className="button" onClick={() => go({
    page: 'observability', serviceId: service || undefined, logLevel: 'ERROR',
  })}>{t('View error logs')}<ArrowUpRight size={15} /></button>}>
    <div className="filters"><label>{t('Service')}<select aria-label={t('Service')} value={service} onChange={e => setService(e.target.value)}><option value="">{t('All services')}</option>
      {snapshot.services.map(item => <option key={item.id} value={item.id}>{item.slug}</option>)}</select></label>
      <label>{t('Time range')}<select aria-label={t('Time range')} value={range} onChange={e => setRange(Number(e.target.value))}><option value={15}>{t('Last 15 minutes')}</option><option value={60}>{t('Last hour')}</option>
        <option value={360}>{t('Last 6 hours')}</option><option value={1440}>{t('Last 24 hours')}</option></select></label></div>
    <LoadState pending={metrics.isPending} error={metrics.error} retry={() => void metrics.refetch()}
      empty={metrics.data?.status?.toLowerCase() === 'unavailable' || !points.length ? t('Metrics are unavailable for this time range.') : undefined}>
      <div className="metric-grid">
        <MetricChart title={t('CPU utilization')} data={points} field="cpu_percent" />
        <MetricChart title={t('Memory utilization')} data={points} field="memory_percent" />
        <MetricChart title={t('Running tasks')} data={points} field="running_tasks" />
        {points.some(point => point.request_latency_ms != null) && <MetricChart title={t('Request latency')} data={points} field="request_latency_ms" unit="ms" />}
        {points.some(point => point.network_egress_kib_per_second != null) && <MetricChart title={t('Network egress')} data={points} field="network_egress_kib_per_second" unit="KiB/s" />}
      </div>
    </LoadState>
  </Panel>;
}

function MetricChart({ title, data, field, unit }: { title: string; data: MetricPoint[]; field: Exclude<keyof MetricPoint, 'timestamp'>; unit?: string }) {
  const { t } = useLocale();
  const hasData = data.some(point => point[field] != null);
  const percent = field === 'cpu_percent' || field === 'memory_percent';
  const suffix = unit ?? (percent ? '%' : '');
  const current = data.filter(point => point[field] != null).at(-1)?.[field];
  return <section className="metric-card"><div className="metric-heading"><h3>{title}</h3>
    {current != null && <strong>{current}{suffix && <> <small>{suffix}</small></>}</strong>}</div>{hasData ? <div className="chart">
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: -10 }}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="timestamp" tickFormatter={value => timeLabel(value).split(', ').at(-1) ?? ''} minTickGap={30} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
        <YAxis domain={percent ? [0, 100] : [0, 'auto']} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
        <Tooltip labelFormatter={value => timeLabel(String(value))} />
        <Area dataKey={field} name={title} type="monotone" stroke="var(--accent)" fill="var(--accent-soft)" strokeWidth={2} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  </div> : <LoadState empty={t('No data available.')} />}</section>;
}
