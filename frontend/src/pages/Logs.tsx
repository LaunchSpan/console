import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronDown, ChevronUp, Pause, Play, Terminal } from 'lucide-react';
import { api, environmentPath, withQuery } from '../api/client';
import { permission as p } from '../api/permissions';
import type { Filters, LogEntry } from '../api/types';
import { ErrorNote, LoadState, Panel } from '../components/ui';
import { useLocale } from '../i18n';
import { useLive } from '../useLive';
import { scopeKey, useWorkspace, type LogContext, type View } from '../workspace';

export function Logs({ context }: { context: LogContext }) {
  const { t } = useLocale();
  return <Panel title={t('Environment logs')}><LogViewer context={context} /></Panel>;
}

export function LogDock({ open, context, toggle }: { open: boolean; context: LogContext; toggle: () => void }) {
  const { go, snapshot } = useWorkspace();
  const { t } = useLocale();
  return <section className={`log-dock ${open ? 'log-dock-open' : ''}`} aria-label={t('Environment log drawer')}>
    <div className="log-dock-bar">
      <button type="button" className="log-dock-trigger" aria-expanded={open} aria-controls={open ? 'log-dock-content' : undefined} onClick={toggle}>
        <Terminal size={16} /><strong>{t('Logs')}</strong><span className="log-dock-scope">{snapshot.slug}</span>
        {open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
      </button>
      <button type="button" className="text-button" onClick={() => go({ page: 'observability', ...context })}>
        {t('Open full logs')}<ArrowUpRight size={14} />
      </button>
    </div>
    {open && <div id="log-dock-content" className="log-dock-content"><LogViewer compact context={context} /></div>}
  </section>;
}

function LogViewer({ context, compact = false }: { context: LogContext; compact?: boolean }) {
  const { snapshot, go, can } = useWorkspace();
  const { t } = useLocale();
  const [serviceId, setServiceId] = useState(context.serviceId ?? '');
  const [source, setSource] = useState('');
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState(context.logLevel ?? '');
  const [range, setRange] = useState({ minutes: 0, from: undefined as string | undefined });
  const [correlation, setCorrelation] = useState({ run_id: context.runId, deployment_id: context.deploymentId, operation_id: context.operationId });
  const filters: Filters = { service_id: serviceId || undefined, source: source || undefined, from: range.from, ...correlation };
  const filterKey = JSON.stringify(filters);
  const correlationLabels: { name: string; value?: string; link?: View }[] = [
    { name: t('Run'), value: correlation.run_id, link: can(p.readRuns) ? { page: 'pipelines', runId: correlation.run_id } : undefined },
    { name: t('Release'), value: correlation.deployment_id, link: can(p.readDeployments) ? { page: 'deployments', deploymentId: correlation.deployment_id } : undefined },
    { name: t('Operation'), value: correlation.operation_id, link: can(p.readOperations) ? {
      page: 'operations', operationId: correlation.operation_id, deploymentId: correlation.deployment_id,
    } : undefined },
  ];
  const relevantCorrelations = correlationLabels.filter(item => item.value);

  return <div className={`log-viewer ${compact ? 'log-viewer-compact' : ''}`}>
    <div className="filters log-filters">
      <label>{t('Service')}<select aria-label={t('Service')} value={serviceId} onChange={event => setServiceId(event.target.value)}>
        <option value="">{t('All services')}</option>{snapshot.services.map(service => <option key={service.id} value={service.id}>{service.slug}</option>)}
      </select></label>
      <label>{t('Source')}<select aria-label={t('Source')} value={source} onChange={event => setSource(event.target.value)}>
        <option value="">{t('All sources')}</option><option value="build">{t('Build')}</option>
        <option value="runtime">{t('Runtime')}</option><option value="operation">{t('Operations')}</option>
      </select></label>
      <label>{t('Log level')}<select aria-label={t('Log level')} value={level} onChange={event => setLevel(event.target.value)}>
        <option value="">{t('All levels')}</option><option value="ERROR">{t('Error')}</option>
        <option value="WARN">{t('Warning')}</option><option value="INFO">{t('Info')}</option><option value="DEBUG">{t('Debug')}</option>
      </select></label>
      {!compact && <label>{t('Time range')}<select aria-label={t('Time range')} value={range.minutes} onChange={event => {
        const minutes = Number(event.target.value);
        setRange({ minutes, from: minutes ? new Date(Date.now() - minutes * 60000).toISOString() : undefined });
      }}>
        <option value={0}>{t('All time')}</option><option value={15}>{t('Last 15 minutes')}</option><option value={60}>{t('Last hour')}</option>
        <option value={360}>{t('Last 6 hours')}</option><option value={1440}>{t('Last 24 hours')}</option>
      </select></label>}
      <label className="search-filter">{t('Search messages')}<input type="search" aria-label={t('Search messages')} value={search} onChange={event => setSearch(event.target.value)} /></label>
    </div>
    {relevantCorrelations.length > 0 && <div className="log-context">
      {relevantCorrelations.map(item => item.link && !compact ? <button key={item.name} className="button small" onClick={() => go(item.link!)}>
        {item.name} <code>{item.value}</code><ArrowUpRight size={13} />
      </button> : <span key={item.name} className="chip">{item.name} <code>{item.value}</code></span>)}
      <button className="text-button" onClick={() => setCorrelation({ run_id: undefined, deployment_id: undefined, operation_id: undefined })}>{t('Clear context filter')}</button>
    </div>}
    <LogResults key={filterKey} filters={filters} search={search} level={level} compact={compact} />
  </div>;
}

const logId = (entry: LogEntry) => entry.id ?? [entry.timestamp, entry.source, entry.message, entry.run_id, entry.operation_id].join('|');
const normalizeLevel = (level?: string) => level?.toUpperCase() === 'WARNING' ? 'WARN' : level?.toUpperCase();

function LogResults({ filters, search, level, compact }: { filters: Filters; search: string; level: string; compact: boolean }) {
  const { scope } = useWorkspace();
  const { t, locale } = useLocale();
  const [paused, setPaused] = useState<LogEntry[] | null>(null);
  const [streamed, setStreamed] = useState<LogEntry[]>([]);
  const [accessError, setAccessError] = useState<unknown>();
  const logHistory = useInfiniteQuery({
    queryKey: [...scopeKey(scope), 'logs', filters],
    queryFn: ({ pageParam, signal }) => api.logs(scope, { ...filters, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: last => last.next_cursor ?? undefined,
  });
  const status = useLive<LogEntry>({
    path: paused ? undefined : withQuery(environmentPath(scope) + '/logs/stream', filters),
    onMessage: entry => { if (typeof entry.message === 'string') setStreamed(items => [...items.slice(-999), entry]); },
    onExpired: async () => { setStreamed([]); await logHistory.refetch(); return undefined; },
    onDenied: error => { setStreamed([]); setPaused(null); setAccessError(error); void logHistory.refetch(); },
  });

  const current = new Map<string, LogEntry>();
  for (const line of [...(logHistory.data?.pages.flatMap(item => item.items) ?? []), ...streamed]) current.set(logId(line), line);
  const filterText = search.trim().toLocaleLowerCase(locale);
  const rows = accessError ? [] : (paused ?? [...current.values()])
    .filter(item => (!level || normalizeLevel(item.level) === level)
      && (!filterText || item.message.toLocaleLowerCase(locale).includes(filterText)))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  function toggleLive() {
    if (paused) {
      setPaused(null);
      void logHistory.refetch();
    } else {
      setPaused([...current.values()]);
    }
  }

  return <>
    <div className="log-toolbar">
      <div className="button-row"><span className="stream-status"><span className={status === 'live' && !paused ? 'online' : ''} />
        {t(accessError ? 'Stream unavailable' : paused ? 'Paused' : status === 'live' ? 'Live' : status === 'reconnecting' ? 'Reconnecting' : 'Connecting')}
      </span>{!accessError && <span className="chip">{t('{count} entries', { count: rows.length })}</span>}</div>
      <button className="button small" onClick={toggleLive} disabled={!!accessError}>
        {paused ? <Play size={14} /> : <Pause size={14} />}{t(paused ? 'Resume live logs' : 'Pause live logs')}
      </button>
    </div>
    <ErrorNote error={accessError} />
    <div className="terminal" aria-label={t('Log output')} tabIndex={0}>
      {!accessError && <LoadState pending={logHistory.isPending && !rows.length} error={logHistory.error}
        retry={() => void logHistory.refetch()} empty={!rows.length ? t('No logs match this view.') : undefined}>
        {rows.slice(0, compact ? 24 : undefined).map(line => <div className="terminal-line" key={logId(line)}>
          <time dateTime={line.timestamp} title={line.timestamp}>{new Date(line.timestamp).toLocaleTimeString(locale, { timeZone: 'UTC', hourCycle: 'h23' })}</time>
          <span className={normalizeLevel(line.level) === 'ERROR' ? 'log-error' : normalizeLevel(line.level) === 'WARN' ? 'log-warning' : 'log-level'}>{line.level ?? '·'}</span>
          <span className="log-source">{line.source}</span><span>{line.message}</span>
        </div>)}
      </LoadState>}
    </div>
    {!compact && !accessError && logHistory.hasNextPage && <div className="panel-footer">
      <button className="button" disabled={!!paused || logHistory.isFetchingNextPage} onClick={() => void logHistory.fetchNextPage()}>{t('Load older logs')}</button>
    </div>}
  </>;
}
