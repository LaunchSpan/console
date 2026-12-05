import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, ChevronsUpDown, Folder, Layers, Plus, Search } from 'lucide-react';
import type { Environment, Organization, Project } from '../api/types';
import { useLocale } from '../i18n';
import { timeLabel } from './ui';

type ScopeKind = 'organization' | 'project' | 'environment';

interface Choice {
  id: string;
  label: string;
  detail?: string;
  tag?: string;
  kind?: Environment['kind'];
}

interface PickerConfig {
  kind: ScopeKind;
  label: string;
  searchLabel: string;
  emptyLabel: string;
  loading?: boolean;
  activeId?: string;
  choices: Choice[];
  onSelect: (id: string) => void;
  createLabel?: string;
  onCreate?: () => void;
}

const icons = { organization: Building2, project: Folder, environment: Layers };

export function ScopeBar({ organization, organizations, project, projects, environment, environments, pending,
  chooseOrganization, chooseProject, chooseEnvironment, showProjectScope, createEnvironment, children }: {
  organization?: Organization; organizations: Organization[];
  project?: Project; projects: Project[];
  environment?: Environment; environments: Environment[];
  pending: { organizations: boolean; projects: boolean; environments: boolean };
  chooseOrganization: (id: string) => void; chooseProject: (id: string) => void; chooseEnvironment: (id: string) => void;
  showProjectScope: boolean; createEnvironment?: () => void; children?: ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState<ScopeKind | null>(null);

  const pickers: PickerConfig[] = [
    { kind: 'organization', label: t('Organization'), searchLabel: t('Find an organization'), emptyLabel: t('No organizations'),
      activeId: organization?.id, choices: organizations.map(item => ({ id: item.id, label: item.name, detail: item.slug })),
      loading: pending.organizations, onSelect: chooseOrganization },
    { kind: 'project', label: t('Project'), searchLabel: t('Find a project'), emptyLabel: t('Choose a project'),
      activeId: project?.id, choices: projects.map(item => ({ id: item.id, label: item.name, detail: item.slug })),
      loading: pending.projects, onSelect: chooseProject },
    { kind: 'environment', label: t('Environment'), searchLabel: t('Find an environment'), emptyLabel: t('Choose an environment'),
      activeId: environment?.id, choices: environments.map(item => ({
        id: item.id, label: item.slug, kind: item.kind, tag: t(item.kind === 'DEV' ? 'Development' : 'Preview'),
        detail: item.expires_at ? t('Expires {time}', { time: timeLabel(item.expires_at) }) : undefined,
      })), loading: pending.environments, onSelect: chooseEnvironment,
      createLabel: t('Create environment'), onCreate: createEnvironment },
  ];

  return <div className={showProjectScope ? 'scope-bar' : 'scope-bar scope-bar-organization'}>
    <nav className="scope-pickers" aria-label={t('Workspace scope')}>
      {pickers.filter(picker => showProjectScope || picker.kind === 'organization').map(picker => <ScopePicker key={picker.kind} {...picker} open={open === picker.kind}
        toggle={() => setOpen(current => current === picker.kind ? null : picker.kind)}
        close={() => setOpen(current => current === picker.kind ? null : current)} />)}
    </nav>
    {children && <div className="scope-actions">{children}</div>}
  </div>;
}

function ScopePicker({ kind, label, searchLabel, emptyLabel, activeId, choices, loading, onSelect, createLabel, onCreate,
  open, toggle, close }: PickerConfig & { open: boolean; toggle: () => void; close: () => void }) {
  const { t, locale } = useLocale();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const choicesList = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  const [query, setQuery] = useState('');
  const active = choices.find(item => item.id === activeId);
  const Icon = icons[kind];
  const normalize = (text: string) => text.toLocaleLowerCase(locale).normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const needle = normalize(query.trim());
  const visible = choices.filter(item => normalize([item.label, item.detail, item.tag].filter(Boolean).join(' ')).includes(needle));

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    function onOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) closeRef.current();
    }
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [open]);

  function closeFromKeyboard() {
    close();
    trigger.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      closeFromKeyboard();
      return;
    }

    if (event.key === 'Enter' && event.target === search.current && visible.length === 1) {
      event.preventDefault();
      onSelect(visible[0].id);
      closeFromKeyboard();
      return;
    }

    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const options = [...(choicesList.current?.querySelectorAll<HTMLButtonElement>('[data-scope-option]') ?? [])];
    if (!options.length) return;
    event.preventDefault();
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? options[index + 1] ?? options[0] : options[index - 1] ?? options.at(-1);
    next?.focus();
  }

  return <div className={`scope-picker scope-picker-${kind}`} ref={root}>
    <button type="button" ref={trigger} className={`scope-trigger ${open ? 'scope-trigger-on' : ''}`}
      aria-label={label} aria-expanded={open} aria-controls={open ? panelId : undefined}
      title={active?.label} disabled={loading || (!choices.length && !onCreate)}
      onClick={() => { if (!open) setQuery(''); toggle(); }}>
      <span className={`scope-icon ${active?.kind === 'PREVIEW' ? 'scope-preview' : ''}`}><Icon size={16} /></span>
      <span className="scope-trigger-text"><span>{label}</span><strong>{loading ? t('Loading…') : active?.label ?? emptyLabel}</strong></span>
      {choices.length > 1 ? <ChevronsUpDown className="scope-chevron" size={13} /> : <ChevronDown className="scope-chevron" size={13} />}
    </button>
    {open && <div id={panelId} className="scope-popover" onKeyDown={onKeyDown} onBlur={event => {
      if (event.relatedTarget instanceof Node && !root.current?.contains(event.relatedTarget)) close();
    }}>
      <div className="scope-search"><Search size={16} /><input ref={search} value={query} onChange={event => setQuery(event.target.value)}
        type="search" aria-label={searchLabel} placeholder={searchLabel} /></div>
      <div className="scope-options" ref={choicesList}>
        {visible.length === 0 && <p className="scope-empty">{needle ? t('No matching results.') : emptyLabel}</p>}
        {visible.map(item => <button type="button" key={item.id} data-scope-option="" className="scope-option"
          aria-current={item.id === activeId ? 'true' : undefined}
          onClick={() => { onSelect(item.id); closeFromKeyboard(); }}>
          <span className={`scope-option-icon ${item.kind === 'PREVIEW' ? 'scope-preview' : ''}`}><Icon size={15} /></span>
          <span className="scope-option-name"><strong>{item.label}</strong>{item.detail && item.detail !== item.label && <small>{item.detail}</small>}</span>
          {item.tag && <span className={`scope-option-tag ${item.kind === 'PREVIEW' ? 'scope-preview' : ''}`}>{item.tag}</span>}
          {item.id === activeId && <Check size={15} className="scope-check" aria-hidden />}
        </button>)}
      </div>
      {onCreate && <button type="button" className="scope-create" onClick={() => { closeFromKeyboard(); onCreate(); }}><Plus size={16} />{createLabel}</button>}
    </div>}
  </div>;
}
