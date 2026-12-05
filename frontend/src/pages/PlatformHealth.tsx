import { useQuery } from '@tanstack/react-query';
import { Activity, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { DirectoryHeading } from '../components/AccessUI';
import { LoadState, Panel, Status, Table, timeLabel } from '../components/ui';
import { useLocale } from '../i18n';

export function PlatformHealthPage() {
  const { t } = useLocale();
  const health = useQuery({ queryKey: ['platform-health'], queryFn: ({ signal }) => api.platformHealth(signal), refetchInterval: 15000 });
  const names: Record<string, string> = { api: 'Control plane API', postgresql: 'Platform PostgreSQL', worker: 'Control plane worker' };
  return <>
    <DirectoryHeading scope="LaunchSpan" title={t('Platform health')} actions={<button className="button" disabled={health.isFetching} onClick={() => void health.refetch()}>
      <RefreshCw size={15} />{t('Refresh')}
    </button>} />
    <div className="page-body directory-body"><Panel title={<><Activity size={16} />{t('Control plane status')}</>}>
      <LoadState pending={health.isPending} error={health.error} retry={() => void health.refetch()}>
        {health.data && <>
          <div className="record-summary"><Status value={health.data.status} /><span>{t('Observed')} {timeLabel(health.data.observed_at)}</span></div>
          <LoadState empty={!health.data.components.length ? t('No component status has been reported.') : undefined}>
            <Table headers={[t('Component'), t('Status'), t('Last heartbeat'), t('Reason')]}>{health.data.components.map(component => <tr key={component.id}>
              <td>{t(names[component.id] ?? component.id)}</td><td><Status value={component.status} /></td>
              <td>{timeLabel(component.last_heartbeat_at)}</td><td>{component.reason ?? '—'}</td>
            </tr>)}</Table>
          </LoadState>
        </>}
      </LoadState>
    </Panel></div>
  </>;
}
