import '@xyflow/react/dist/style.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Background, BackgroundVariant, Controls, Handle, Position as HandlePosition, ReactFlow, useNodesState,
  type Connection, type Edge, type Node, type NodeProps,
} from '@xyflow/react';
import {
  Activity, ArrowRight, Box, Cable, Cloud, Database, Globe, Layers3, List,
  Maximize2, Network, Package, Server, Unplug, X, Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { permission as p } from '../api/permissions';
import type { CanvasLayout, DraftChange, GraphNode, ResourceKind } from '../api/types';
import { AddButton, Dialog, ErrorNote, Field, LoadState, Panel, slugPattern, Status, Table, timeLabel, valueOf, words } from '../components/ui';
import { useLocale } from '../i18n';
import { scopeKey, useWorkspace } from '../workspace';

const resourceLabels: Record<ResourceKind, string> = {
  postgres: 'PostgreSQL', redis: 'Redis', s3: 'Object storage', sqs: 'Message queue',
};

function resourceVisual(kind: string) {
  switch (kind.toLowerCase()) {
    case 'http': case 'worker': case 'service': return { icon: Server, tone: 'violet', label: 'Service' };
    case 'gateway': case 'alb': return { icon: Globe, tone: 'blue', label: 'Ingress' };
    case 'postgres': case 'postgresql': return { icon: Database, tone: 'blue', label: 'PostgreSQL' };
    case 'redis': return { icon: Zap, tone: 'orange', label: 'Redis' };
    case 's3': case 's3-bucket': return { icon: Package, tone: 'teal', label: 'Amazon S3' };
    case 'sqs': return { icon: Layers3, tone: 'amber', label: 'Amazon SQS' };
    default: return { icon: Box, tone: 'gray', label: words(kind) };
  }
}

export function ResourceIcon({ kind, size = 18 }: { kind: string; size?: number }) {
  const { icon: Icon, tone } = resourceVisual(kind);
  return <span className={`resource-icon ${tone}`}><Icon size={size} /></span>;
}

type FlowNode = Node<{ resource: GraphNode }, 'resource'>;

function ResourceNode({ data, selected }: NodeProps<FlowNode>) {
  const { t } = useLocale();
  const { resource } = data;
  return <div className={`graph-card ${selected ? 'graph-card-selected' : ''}`}>
    <Handle type="target" position={HandlePosition.Left} isConnectableStart={false} />
    <div className="graph-node-main">
      <ResourceIcon kind={resource.kind} />
      <div><strong>{resource.name}</strong><small>{resource.detail ?? t(resourceVisual(resource.kind).label)}</small></div>
    </div>
    <div className="graph-node-foot"><Status value={resource.status} /><span>{t(resource.kind === 'gateway' ? 'Edge' : resource.service_id ? 'Compute' : 'Resource')}</span></div>
    <Handle type="source" position={HandlePosition.Right} isConnectableEnd={false} />
  </div>;
}

const nodeTypes = { resource: ResourceNode };
const defaultEdgeOptions = { type: 'smoothstep', style: { strokeWidth: 1.6 }, labelBgPadding: [6, 4] as [number, number], labelBgBorderRadius: 4 };

export function Architecture() {
  const { t } = useLocale();
  const { snapshot, view, can, draft, go, scope, notify, stage } = useWorkspace();
  const [selectedId, setSelectedId] = useState(view.nodeId ?? snapshot.graph.nodes.find(node => node.service_id)?.id ?? snapshot.graph.nodes[0]?.id);
  const [mode, setMode] = useState<'canvas' | 'list'>('canvas');
  const [modal, setModal] = useState<'resource' | null>(null);
  const [connectionError, setConnectionError] = useState('');
  const graph = snapshot.graph;
  const canEdit = can(p.editCanvas);
  const canPlan = can(p.createPlan);
  const graphIds = useMemo(() => new Set(graph.nodes.map(node => node.id)), [graph.nodes]);
  const draftChanges = draft?.changes ?? [];
  const nodes = useMemo(() => {
    const current: FlowNode[] = graph.nodes.map((item, index) => ({
      id: item.id, type: 'resource',
      position: snapshot.canvas_layout?.nodes[item.id] ?? { x: (index % 3) * 244, y: Math.floor(index / 3) * 139 },
      data: { resource: item },
    }));
    const pending = draft?.changes.filter(change => change.type === 'create_resource') ?? [];
    return current.concat(pending.map((change, index) => ({
      id: 'draft-' + change.name, type: 'resource' as const, draggable: false,
      position: { x: 550, y: 435 + 140 * index },
      data: { resource: { id: 'draft-' + change.name, kind: change.kind, name: change.name, status: 'DRAFT' } },
    })));
  }, [graph.nodes, snapshot.canvas_layout?.nodes, draft]);
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<FlowNode>(nodes);
  const positions = useRef<CanvasLayout['nodes'] | null>(null);
  const pendingSave = useRef(false);
  const client = useQueryClient();
  const saveLayout = useMutation({
    mutationFn: (layout: CanvasLayout['nodes']) => api.saveLayout(scope, layout),
    onSuccess: layout => {
      client.setQueryData<typeof snapshot>([...scopeKey(scope), 'snapshot'], old => old ? { ...old, canvas_layout: layout } : old);
      notify(t("Canvas layout saved."));
    },
  });
  useEffect(() => {
    if (!pendingSave.current) setFlowNodes(nodes);
  }, [nodes, setFlowNodes]);

  const edges: Edge[] = graph.edges.map(edge => ({
    id: edge.id, source: edge.source, target: edge.target, label: edge.label ?? (edge.kind === 'binding' ? t('Binding') : undefined),
    className: edge.status === 'FAILED' ? 'failed-edge' : '',
  }));
  for (const change of draftChanges) {
    if (change.type === 'bind_resource') {
      const source = graph.nodes.find(node => node.service_id === change.service_id)?.id;
      const target = 'resource_name' in change ? 'draft-' + change.resource_name : graph.nodes.find(node => node.resource_id === change.resource_id)?.id;
      if (source && target && nodes.some(node => node.id === target)) edges.push({
        id: 'draft-' + source + '-' + target, source, target, label: t('Draft'), style: { strokeDasharray: '4,4' },
      });
    }
  }

  const selected = nodes.find(node => node.id === selectedId)?.data.resource;
  const shownNodes = flowNodes.map(node => ({ ...node, selected: node.id === selectedId, connectable: canPlan }));

  const bind = useCallback((connection: Connection) => {
    const source = graph.nodes.find(node => node.id === connection.source);
    const target = nodes.find(node => node.id === connection.target)?.data.resource;
    if (!source?.service_id || !target || (!target.resource_id && target.status !== 'DRAFT')) {
      setConnectionError(t("Connect an application service to a database, cache, bucket, or queue."));
      return;
    }
    if (edges.some(edge => edge.source === source.id && edge.target === target.id)) {
      setConnectionError(t("These nodes already have a binding or a draft binding."));
      return;
    }
    setConnectionError('');
    stage([target.resource_id
      ? { type: 'bind_resource', service_id: source.service_id, resource_id: target.resource_id }
      : { type: 'bind_resource', service_id: source.service_id, resource_name: target.name }]);
  }, [edges, graph.nodes, nodes, stage, t]);

  async function persistPositions(nextNodes: FlowNode[]) {
    positions.current = Object.fromEntries(nextNodes.filter(node => graphIds.has(node.id)).map(node => [node.id, node.position]));
    if (pendingSave.current) return;
    pendingSave.current = true;
    try {
      while (positions.current) {
        const layout = positions.current;
        positions.current = null;
        await saveLayout.mutateAsync(layout);
      }
    } catch {
      positions.current = null;
      setFlowNodes(nodes);
    } finally {
      pendingSave.current = false;
    }
  }

  return <>
    <div className="architecture-grid">
      <section className="panel canvas-panel">
        <div className="canvas-toolbar">
          <div className="canvas-title"><Network size={17} /><h2>{t("Resource graph")}</h2><span>{t('{count} nodes', { count: graph.nodes.length })}</span></div>
          <div className="button-row">
            <div className="segmented" aria-label={t("Resource view")}>
              <button type="button" className={mode === 'canvas' ? 'selected' : ''} aria-label={t("Canvas view")} aria-pressed={mode === 'canvas'} onClick={() => setMode('canvas')}><Maximize2 size={14} /></button>
              <button type="button" className={mode === 'list' ? 'selected' : ''} aria-label={t("List view")} aria-pressed={mode === 'list'} onClick={() => setMode('list')}><List size={16} /></button>
            </div>
            {draft && <button className="button" onClick={() => go({ page: 'operations' })}>
              {t('Review draft')} <span className="chip accent" aria-hidden="true">{draft.changes.length}</span>
            </button>}
            {canPlan && <AddButton onClick={() => setModal('resource')}>{t("Add resource")}</AddButton>}
          </div>
        </div>
        <ErrorNote error={saveLayout.error} />
        {connectionError && <div className="notice error" role="alert">{connectionError}<button className="icon-button" aria-label={t("Dismiss binding error")} onClick={() => setConnectionError('')}><X size={14} /></button></div>}
        {mode === 'canvas' ? <div className="canvas">
          {shownNodes.length > 0 ? <ReactFlow nodes={shownNodes} edges={edges} nodeTypes={nodeTypes} defaultEdgeOptions={defaultEdgeOptions}
            onNodesChange={onNodesChange} onNodeClick={(_, node) => setSelectedId(node.id)}
            onNodeDragStop={(_, node) => { if (canEdit) void persistPositions(shownNodes.map(item => item.id === node.id ? node : item)); }}
            onConnect={canPlan ? bind : undefined} nodesDraggable={canEdit} nodesConnectable={canPlan}
            elementsSelectable deleteKeyCode={null} fitView fitViewOptions={{ padding: 0.16, maxZoom: 1.05 }} minZoom={0.2} maxZoom={1.6}
            proOptions={{ hideAttribution: true }} aria-label={t("Infrastructure architecture canvas")}>
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.25} />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow> : <div className="empty-state">
            <Network size={21} /><p>{t('Register a service or add a resource to start this architecture.')}</p>
            {can(p.createService) && <button className="button" onClick={() => go({ page: 'services' })}>{t('Go to services')}<ArrowRight size={14} /></button>}
          </div>}
        </div> : <div className="canvas-list">
          <ResourceTable nodes={nodes.map(node => node.data.resource)} select={setSelectedId} />
        </div>}
        <div className="canvas-footer"><span><span className="canvas-key live-key" /> {t("Observed state")}</span><span><span className="canvas-key dashed-key" /> {t("Draft change")}</span>
          <span className="observation-time">{t("Observed")} {timeLabel(snapshot.observed_at)}</span></div>
      </section>
      <Inspector node={selected} />
    </div>
    {modal && <ResourceDialog close={() => setModal(null)} />}
  </>;
}

function ResourceTable({ nodes, select }: { nodes: GraphNode[]; select: (id: string) => void }) {
  const { t } = useLocale();
  if (!nodes.length) return <LoadState empty={t("No resources in this environment.")} />;
  return <Table headers={['Name', 'Type', 'Status', '']}>{nodes.map(node => <tr key={node.id}>
    <td><div className="table-name"><ResourceIcon kind={node.kind} size={15} /><strong>{node.name}</strong></div></td>
    <td>{t(resourceVisual(node.kind).label)}</td><td><Status value={node.status} /></td>
    <td><button className="button small" onClick={() => select(node.id)}>{t("Inspect")}</button></td>
  </tr>)}</Table>;
}

export function Resources() {
  const { t } = useLocale();
  const workspace = useWorkspace();
  const [adding, setAdding] = useState(false);
  const resources = workspace.snapshot.graph.nodes.filter(node => node.resource_id);
  return <>
    <Panel title={t("Resources")} action={workspace.can(p.createPlan) ? <AddButton onClick={() => setAdding(true)}>{t("Add resource")}</AddButton> : undefined}>
      <ResourceTable nodes={resources} select={nodeId => workspace.go({ page: 'resources', nodeId })} />
    </Panel>
    {workspace.view.nodeId && <Inspector node={resources.find(node => node.id === workspace.view.nodeId)} />}
    {adding && <ResourceDialog close={() => setAdding(false)} />}
  </>;
}

function ResourceDialog({ close }: { close: () => void }) {
  const { t } = useLocale();
  const { snapshot, stage, draft } = useWorkspace();
  return <Dialog title={t("Add resource")} description={t("Stage a resource for review in an infrastructure plan.")} confirm={t("Add to draft")} close={close}
    submit={form => {
      const name = valueOf(form, 'resource-name');
      if (snapshot.graph.nodes.some(node => node.name === name) || draft?.changes.some(item => item.type === 'create_resource' && item.name === name)) {
        throw new Error(t("Choose a unique resource name in this environment."));
      }
      const kind = valueOf(form, 'resource-kind') as ResourceKind;
      const service = valueOf(form, 'bind-service');
      const changes: DraftChange[] = [{ type: 'create_resource', kind, name }];
      if (service) changes.push({ type: 'bind_resource', service_id: service, resource_name: name });
      stage(changes);
    }}>
    <Field name="resource-kind" label={t("Resource type")}><select id="resource-kind" name="resource-kind">
      {Object.entries(resourceLabels).map(([kind, label]) => <option key={kind} value={kind}>{t(label)}</option>)}
    </select></Field>
    <Field name="resource-name" label={t("Resource name")}><input id="resource-name" name="resource-name" placeholder="app-cache" required pattern={slugPattern} maxLength={63} /></Field>
    <Field name="bind-service" label={t("Bind to service")}><select id="bind-service" name="bind-service"><option value="">{t("No binding")}</option>
      {snapshot.services.map(service => <option key={service.id} value={service.id}>{service.slug}</option>)}
    </select></Field>
  </Dialog>;
}

function Inspector({ node }: { node?: GraphNode }) {
  const { t } = useLocale();
  const { snapshot, scope, view, can, go, stage, openLogs } = useWorkspace();
  const [dialog, setDialog] = useState<'scale' | 'bind' | 'delete' | null>(null);
  const service = snapshot.services.find(item => item.id === node?.service_id);
  const result = useQuery({ queryKey: [...scopeKey(scope), 'health', service?.id], enabled: !!service,
    queryFn: ({ signal }) => api.health(scope, service!.id, signal) });
  const health = result.data ?? service?.health;
  const bindings = snapshot.graph.edges.filter(edge => edge.binding_id && (edge.source === node?.id || edge.target === node?.id));
  const canPlan = can(p.createPlan);
  return <Panel className="inspector" title={<><Activity size={16} /> {t("Inspector")}</>}>
    {!node ? <LoadState empty={t("Select a resource to inspect it.")} /> : <>
      <div className="inspector-identity"><ResourceIcon kind={node.kind} size={22} /><div><h3>{node.name}</h3><p>{node.detail ?? t(resourceVisual(node.kind).label)}</p></div></div>
      <div className="inspector-block">
        <div className="detail-line"><span>{t("Status")}</span><Status value={health?.status ?? node.status} /></div>
        {service && <div className="detail-line"><span>{t("Healthy tasks")}</span><strong>{health?.healthy_tasks ?? '—'} / {health?.desired_tasks ?? '—'}</strong></div>}
        {service && <div className="detail-line"><span>{t("Running tasks")}</span><strong>{health?.running_tasks ?? '—'}</strong></div>}
        <div className="detail-line"><span>{t("Observed")}</span><span>{timeLabel(health?.observed_at ?? node.observed_at ?? snapshot.observed_at)}</span></div>
        {(health?.stale || node.stale) && <Status value="STALE" />}
        {(health?.reason_code || node.reason_code) && <p className="muted">{words(health?.reason_code ?? node.reason_code)}</p>}
        <ErrorNote error={result.error} />
      </div>
      {bindings.length > 0 && <div className="inspector-block"><h4>{t("Bindings")}</h4>
        {bindings.map(edge => {
          const other = snapshot.graph.nodes.find(item => item.id === (node.id === edge.source ? edge.target : edge.source));
          return <div className="binding-row" key={edge.id}><Cable size={14} /><span>{other?.name ?? edge.label ?? t('Binding')}</span>
            {canPlan && <button className="icon-button icon-small" aria-label={t('Stage unbind {name}', { name: other?.name ?? '' })} onClick={() => stage([{ type: 'unbind_resource', binding_id: edge.binding_id! }])}><Unplug size={15} /></button>}
          </div>;
        })}</div>}
      {(service || node.resource_id) && <div className="inspector-block inspector-actions">
        {node.resource_id && <button className="button" onClick={() => go({ page: view.page === 'resources' ? 'architecture' : 'resources', nodeId: node.id })}>
          {t(view.page === 'resources' ? 'Open architecture' : 'Resources')}<ArrowRight size={14} />
        </button>}
        {service && <button className="button" onClick={() => go({ page: 'services', serviceId: service.id })}><Server size={15} /> {t("Service details")} <ArrowRight size={14} /></button>}
        {service && can(p.readConfiguration) && <button className="button" onClick={() => go({ page: 'variables', serviceId: service.id })}>{t('Variables')}</button>}
        {service && can(p.readLogs) && <button className="button" onClick={() => openLogs({ serviceId: service.id })}><Activity size={15} /> {t("View logs")}</button>}
        {service && canPlan && <button className="button" onClick={() => setDialog('scale')}><Cloud size={15} /> {t("Stage scale")}</button>}
        {node.resource_id && canPlan && snapshot.services.length > 0 && <button className="button" onClick={() => setDialog('bind')}><Cable size={15} /> {t("Stage binding")}</button>}
        {node.resource_id && canPlan && <button className="button danger-text" onClick={() => setDialog('delete')}>{t("Stage resource deletion")}</button>}
      </div>}
      {dialog === 'scale' && service && <Dialog title={t('Scale {name}', { name: service.slug })} confirm={t("Add to draft")} close={() => setDialog(null)}
        submit={form => stage([{ type: 'set_replicas', service_id: service.id, replicas: Number(valueOf(form, 'replicas')) }])}>
        <Field name="replicas" label={t("Desired replicas")}><input type="number" id="replicas" name="replicas" min={0} required defaultValue={health?.desired_tasks ?? 1} /></Field>
      </Dialog>}
      {dialog === 'bind' && node.resource_id && <Dialog title={t('Bind {name}', { name: node.name })} confirm={t("Add to draft")} close={() => setDialog(null)}
        submit={form => {
          const serviceId = valueOf(form, 'bind-to');
          if (bindings.some(edge => snapshot.graph.nodes.find(item => item.id === edge.source)?.service_id === serviceId)) {
            throw new Error(t("This service already has a binding to the resource."));
          }
          stage([{ type: 'bind_resource', service_id: serviceId, resource_id: node.resource_id! }]);
        }}>
        <Field name="bind-to" label={t("Service")}><select id="bind-to" name="bind-to" required>{snapshot.services.map(item => <option value={item.id} key={item.id}>{item.slug}</option>)}</select></Field>
      </Dialog>}
      {dialog === 'delete' && node.resource_id && <Dialog title={t('Delete {name}', { name: node.name })} description={t("Add this deletion to a draft for plan review.")} confirm={t("Stage deletion")} destructive
        close={() => setDialog(null)} submit={() => stage([{ type: 'delete_resource', resource_id: node.resource_id! }])} />}
    </>}
  </Panel>;
}
