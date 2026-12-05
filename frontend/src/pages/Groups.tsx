import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, KeyRound, Pencil, Plus, Shield, Trash2, Users } from 'lucide-react';
import { api } from '../api/client';
import { allows, permission as p } from '../api/permissions';
import type { Group, Organization, PermissionOption, Project, ProjectGroup } from '../api/types';
import { ActionMenu, type MenuAction } from '../components/ActionMenu';
import { DirectoryHeading, DirectorySearch, matchesSearch, MemberIdentity } from '../components/AccessUI';
import { AddButton, Dialog, Field, LoadState, Panel, valueOf } from '../components/ui';
import { useLocale } from '../i18n';

type GroupAction = 'create' | 'edit' | 'members' | 'permissions' | 'delete';

export function OrganizationGroups({ organization, notify }: { organization: Organization; notify: (message: string) => void }) {
  const { t } = useLocale();
  const client = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>();
  const [search, setSearch] = useState('');
  const [action, setAction] = useState<GroupAction>();
  const [memberToRemove, setMemberToRemove] = useState<{ group: Group; id: string }>();
  const can = (capability: Parameters<typeof allows>[1]) => allows(organization.capabilities, capability);
  const groups = useQuery({
    queryKey: ['groups', organization.id], queryFn: ({ signal }) => api.groups(organization.id, signal),
  });
  const members = useQuery({
    queryKey: ['members', organization.id], queryFn: ({ signal }) => api.members(organization.id, signal),
    enabled: can(p.readMembers),
  });
  const items = groups.data?.items ?? [];
  const selected = items.find(group => group.id === selectedId) ?? items[0];
  const visible = items.filter(group => matchesSearch(search, group.name, group.description));
  const options = groups.data?.grantable_capabilities ?? [];
  const membersById = new Map((members.data?.items ?? []).map(member => [member.id, member]));
  const groupActions: MenuAction[] = [];
  if (can(p.editGroup)) groupActions.push({ label: t('Edit group'), icon: Pencil, select: () => setAction('edit') });
  if (can(p.deleteGroup)) groupActions.push({ label: t('Delete group'), icon: Trash2, destructive: true, select: () => setAction('delete') });

  async function refreshAccess() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['groups', organization.id] }),
      client.invalidateQueries({ queryKey: ['project-group-access'] }),
      client.invalidateQueries({ queryKey: ['organizations'] }),
      client.invalidateQueries({ queryKey: ['projects', organization.id] }),
    ]);
  }

  return <>
    <DirectoryHeading scope={organization.name} title={t('Groups')}
      actions={can(p.createGroup) && <AddButton onClick={() => setAction('create')}>{t('Create group')}</AddButton>} />
    <div className="page-body directory-body">
      <div className="group-browser">
      <Panel className="group-directory">
        {!!items.length && <div className="directory-toolbar"><DirectorySearch label={t('Find a group')} value={search} onChange={setSearch} /></div>}
        <LoadState pending={groups.isPending} error={groups.error} retry={() => void groups.refetch()}
          empty={!items.length ? t('No groups in this organization.') : !visible.length ? t('No matching results.') : undefined}>
          <ul className="group-directory-list">{visible.map(group => <li key={group.id}>
            <button type="button" className="group-directory-item" aria-pressed={group.id === selected?.id} onClick={() => setSelectedId(group.id)}>
              <span className="directory-mark"><Users size={17} /></span>
              <span><strong>{group.name}</strong><small>{t('Members: {count}', { count: group.membership_ids.length })}</small></span>
              <ChevronRight size={15} className="group-directory-arrow" />
            </button>
          </li>)}</ul>
        </LoadState>
      </Panel>
      {selected && <Panel className="group-profile">
        <div className="group-profile-heading">
          <div className="directory-identity"><span className="directory-mark"><Users size={21} /></span>
            <div><h2>{selected.name}</h2>{selected.description && <p>{selected.description}</p>}</div>
          </div>
          <ActionMenu label={t('Group actions for {group}', { group: selected.name })} actions={groupActions} />
        </div>
        <div className="group-profile-sections">
          <section>
            <div className="group-heading"><h3>{t('Group members')}</h3>
              {can(p.manageGroupMembers) && <button className="button small" onClick={() => setAction('members')}><Plus size={14} />{t('Add group member')}</button>}
            </div>
            <ul className="group-members">
              {!selected.membership_ids.length && <li className="muted">{t('No members in this group.')}</li>}
              {selected.membership_ids.map(id => {
                const member = membersById.get(id);
                return <li key={id}><MemberIdentity name={member?.display_name ?? id} email={member?.email} />
                  {can(p.manageGroupMembers) && <button className="button small" onClick={() => setMemberToRemove({ group: selected, id })}>{t('Remove')}</button>}
                </li>;
              })}
            </ul>
          </section>
          <section>
            <div className="group-heading"><h3>{t('Organization permissions')}</h3>
              {can(p.manageOrgGroupAccess) && options.length > 0 && <button className="button small" onClick={() => setAction('permissions')}><KeyRound size={14} />{t('Edit organization permissions')}</button>}
            </div>
            <PermissionList values={selected.capabilities} options={options} />
          </section>
        </div>
      </Panel>}
      </div>
    </div>
    {(action === 'create' || (action === 'edit' && selected)) && <Dialog title={t(action === 'create' ? 'Create group' : 'Edit group')}
      confirm={t(action === 'create' ? 'Create group' : 'Save group')} close={() => setAction(undefined)} submit={async form => {
        const body = { name: valueOf(form, 'group-name'), description: valueOf(form, 'group-description') };
        if (!body.name) throw new Error(t('Enter a group name.'));
        const result = action === 'edit' && selected ? await api.updateGroup(organization.id, selected.id, body) : await api.createGroup(organization.id, body);
        setSearch('');
        setSelectedId(result.id);
        await refreshAccess();
        notify(t('Group saved.'));
      }}>
      <Field name="group-name" label={t('Group name')}><input id="group-name" name="group-name" maxLength={80} required defaultValue={action === 'edit' ? selected?.name : undefined} /></Field>
      <Field name="group-description" label={t('Description')}><textarea id="group-description" name="group-description" rows={3} maxLength={300} defaultValue={action === 'edit' ? selected?.description : undefined} /></Field>
    </Dialog>}
    {action === 'members' && selected && <Dialog title={t('Add group member')} confirm={t('Add group member')} close={() => setAction(undefined)}
      submit={async form => {
        await api.addGroupMember(organization.id, selected.id, valueOf(form, 'group-member'));
        await refreshAccess();
        notify(t('Group membership updated.'));
      }}>
      <Field name="group-member" label={t('Organization member')}>
        {members.data ? <select id="group-member" name="group-member" required defaultValue=""><option value="">{t('Choose a member')}</option>
          {members.data.items.filter(member => !selected.membership_ids.includes(member.id)).map(member =>
            <option key={member.id} value={member.id}>{member.display_name} · {member.email}</option>)}</select>
          : <input id="group-member" name="group-member" required placeholder={t('Membership ID')} />}
      </Field>
    </Dialog>}
    {action === 'permissions' && selected && <PermissionDialog name={selected.name} scope={organization.name} options={options} initial={selected.capabilities}
      title={t('Edit organization permissions')} close={() => setAction(undefined)} save={async capabilities => {
        await api.setOrganizationGroupAccess(organization.id, selected.id, capabilities);
        await refreshAccess();
        notify(t('Organization permissions saved.'));
      }} />}
    {action === 'delete' && selected && <Dialog title={t('Delete group')} confirm={t('Delete group')} destructive close={() => setAction(undefined)}
      description={t('This removes the group and its permission grants from the organization and its projects.')}
      submit={async () => {
        await api.deleteGroup(organization.id, selected.id);
        setSelectedId(undefined);
        await refreshAccess();
        notify(t('Group deleted.'));
      }}><strong>{selected.name}</strong></Dialog>}
    {memberToRemove && <Dialog title={t('Remove group member')} confirm={t('Remove group member')} destructive
      description={t('The user remains a member of the organization.')} close={() => setMemberToRemove(undefined)} submit={async () => {
        await api.removeGroupMember(organization.id, memberToRemove.group.id, memberToRemove.id);
        await refreshAccess();
        notify(t('Group membership updated.'));
      }}><strong>{membersById.get(memberToRemove.id)?.display_name ?? memberToRemove.id}</strong></Dialog>}
  </>;
}

export function ProjectGroupGrants({ project, notify }: { project: Project; notify: (message: string) => void }) {
  const { t } = useLocale();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['project-group-access', project.id], queryFn: ({ signal }) => api.projectGroupAccess(project.id, signal),
  });
  const [action, setAction] = useState<{ kind: 'edit' | 'revoke'; group: ProjectGroup }>();
  const [granting, setGranting] = useState(false);
  const [search, setSearch] = useState('');
  const canManage = allows(project.capabilities, p.manageProjectGroupAccess);
  const options = query.data?.grantable_capabilities ?? [];
  const groups = query.data?.items ?? [];
  const assigned = groups.filter(group => group.capabilities.length > 0);
  const available = groups.filter(group => group.capabilities.length === 0);
  const shown = assigned.filter(group => matchesSearch(search, group.name, group.description));
  const canGrant = canManage && options.length > 0 && available.length > 0;

  async function refreshAccess() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['project-group-access', project.id] }),
      client.invalidateQueries({ queryKey: ['projects', project.organization_id] }),
    ]);
    notify(t('Project group permissions updated.'));
  }

  return <Panel className="access-panel" title={<><Shield size={16} />{t('Group permissions')}</>}
    action={canGrant && <AddButton onClick={() => setGranting(true)}>{t('Grant group access')}</AddButton>}>
    {assigned.length > 0 && <div className="directory-toolbar"><DirectorySearch label={t('Find a group')} value={search} onChange={setSearch} /></div>}
    <LoadState pending={query.isPending} error={query.error} retry={() => void query.refetch()}
      empty={!groups.length ? t('No organization groups available.') : !assigned.length ? t('No group grants on this project.') : !shown.length ? t('No matching results.') : undefined}>
      <ul className="grant-list">{shown.map(group => <li className="grant-row" key={group.id}>
        <div className="directory-identity"><span className="directory-mark"><Users size={17} /></span>
          <div><strong>{group.name}</strong>{group.description && <small>{group.description}</small>}</div>
        </div>
        <PermissionList values={group.capabilities} options={options} limit={3} />
        <div className="grant-row-actions">
          {canManage && options.length > 0 && <button className="button" onClick={() => setAction({ kind: 'edit', group })}>{t('Edit permissions')}</button>}
          {canManage && group.capabilities.every(cap => options.some(option => option.id === cap)) &&
            <ActionMenu label={t('Group actions for {group}', { group: group.name })} actions={[
              { icon: Trash2, label: t('Revoke group permissions'), destructive: true, select: () => setAction({ kind: 'revoke', group }) },
            ]} />}
        </div>
      </li>)}</ul>
    </LoadState>
    {granting && <PermissionDialog title={t('Grant group access')} scope={project.name} targets={available} options={options}
      initial={[]} close={() => setGranting(false)} save={async (capabilities, groupId) => {
        await api.setProjectGroupAccess(project.id, groupId, capabilities);
        await refreshAccess();
      }} />}
    {action?.kind === 'edit' && <PermissionDialog title={t('Edit project permissions')} scope={project.name} name={action.group.name} options={options}
      initial={action.group.capabilities} close={() => setAction(undefined)} save={async capabilities => {
        await api.setProjectGroupAccess(project.id, action.group.id, capabilities);
        await refreshAccess();
      }} />}
    {action?.kind === 'revoke' && <Dialog title={t('Revoke group permissions')} confirm={t('Revoke')} destructive
      description={t('Revoke the permissions granted to {group} on {project}.', { group: action.group.name, project: project.name })} close={() => setAction(undefined)} submit={async () => {
        await api.revokeProjectGroupAccess(project.id, action.group.id);
        await refreshAccess();
      }}><p>{t('Members can retain access through other groups or direct grants.')}</p></Dialog>}
  </Panel>;
}

function PermissionList({ values, options, limit }: { values: string[]; options: PermissionOption[]; limit?: number }) {
  const { t } = useLocale();
  const label = (id: string) => t(options.find(option => option.id === id)?.label ?? id);
  const visible = values.slice(0, limit ?? values.length);
  const rest = values.slice(visible.length);
  return values.length ? <div className="group-permissions">
    {visible.map(id => <span key={id} className="chip permission-chip">{label(id)}</span>)}
    {!!rest.length && <details className="permission-overflow"><summary className="chip">{t('+{count} more', { count: rest.length })}</summary>
      <ul>{rest.map(id => <li key={id}>{label(id)}</li>)}</ul></details>}
  </div> : <span className="muted">{t('No permissions assigned.')}</span>;
}

function PermissionDialog({ title, scope, name, targets, options, initial, close, save }: {
  title: string; scope: string; name?: string; targets?: ProjectGroup[]; options: PermissionOption[]; initial: string[]; close: () => void;
  save: (capabilities: string[], groupId: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const [selected, setSelected] = useState(() => new Set(initial));
  const [target, setTarget] = useState('');
  const [search, setSearch] = useState('');
  const editable = new Set(options.map(option => option.id));
  const locked = initial.filter(id => !editable.has(id));
  const before = new Set(initial);
  const added = options.filter(option => selected.has(option.id) && !before.has(option.id)).map(option => option.id);
  const removed = options.filter(option => before.has(option.id) && !selected.has(option.id)).map(option => option.id);
  const changed = added.length + removed.length > 0;
  const shown = options.filter(option => matchesSearch(search, t(option.label), option.id));
  const preview = <section className="permission-preview" aria-label={t('Changes to save')}>
    <h3>{t('Changes to save')}</h3>
    {!changed && <p className="muted">{t('No changes yet.')}</p>}
    {!!added.length && <div><strong className="permission-added">{t('To add: {count}', { count: added.length })}</strong><PermissionList values={added} options={options} limit={4} /></div>}
    {!!removed.length && <div><strong className="permission-removed">{t('To remove: {count}', { count: removed.length })}</strong><PermissionList values={removed} options={options} limit={4} /></div>}
  </section>;

  return <Dialog title={title} description={name ? `${scope} / ${name}` : scope} confirm={t('Save permissions')} presentation="side"
    confirmDisabled={!changed || (!!targets && !target)} summary={preview} close={close} submit={() => save([...selected].sort(), target)}>
    {targets && <Field name="grant-group" label={t('Organization group')}>
      <select id="grant-group" value={target} onChange={event => setTarget(event.target.value)} required>
        <option value="">{t('Choose a group')}</option>
        {targets.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
      </select>
    </Field>}
    <div className="permission-editor-toolbar"><DirectorySearch label={t('Find a permission')} value={search} onChange={setSearch} />
      <span className="permission-selected" role="status">{t('Selected: {count}', { count: selected.size })}</span>
    </div>
    <fieldset className="permission-checklist">
      <legend className="sr-only">{t('Grantable permissions')}</legend>
      {!shown.length && <p className="permission-no-results">{t('No matching results.')}</p>}
      {shown.map(option => <label key={option.id} className="checkbox-field" data-checked={selected.has(option.id)}>
        <input type="checkbox" checked={selected.has(option.id)} onChange={event => {
          const checked = event.target.checked;
          setSelected(current => {
            const next = new Set(current);
            if (checked) next.add(option.id);
            else next.delete(option.id);
            return next;
          });
        }} /><span>{t(option.label)}</span>
      </label>)}
    </fieldset>
    {locked.length > 0 && <details className="access-diagnostics"><summary>{t('Permissions outside your delegation scope')}</summary>
      <PermissionList values={locked} options={options} /></details>}
  </Dialog>;
}
