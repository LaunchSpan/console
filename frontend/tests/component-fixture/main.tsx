import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Pencil, Trash2 } from 'lucide-react';
import type { Environment } from '../../src/api/types';
import { DirectorySearch, matchesSearch } from '../../src/components/AccessUI';
import { ActionMenu } from '../../src/components/ActionMenu';
import { ScopeBar } from '../../src/components/ScopeBar';
import { Dialog, Field, valueOf } from '../../src/components/ui';
import { LocaleProvider } from '../../src/i18n';
import '../../src/styles.css';

const organization = { id: 'org', slug: 'platform', name: 'Platform team' };
const project = { id: 'project', organization_id: organization.id, slug: 'portal', name: 'Portal' };
const environments: Environment[] = [
  { id: 'env-dev', slug: 'dev', kind: 'DEV' },
  { id: 'env-preview', slug: 'preview-42', kind: 'PREVIEW' },
];
const people = ['Đỗ Mai', 'Trần An'];

function Fixture() {
  const [inProject, setInProject] = useState(true);
  const [environment, setEnvironment] = useState(environments[0]);
  const [action, setAction] = useState('');
  const [search, setSearch] = useState('');
  const [searchSubmissions, setSearchSubmissions] = useState(0);
  const [dialog, setDialog] = useState<'edit' | 'remove'>();
  const [saved, setSaved] = useState('');

  return <main className="app" data-theme="light">
    <ScopeBar organization={organization} organizations={[organization]} project={project} projects={[project]}
      environment={environment} environments={environments} pending={{ organizations: false, projects: false, environments: false }}
      showProjectScope={inProject} chooseOrganization={() => {}} chooseProject={() => {}}
      chooseEnvironment={id => setEnvironment(environments.find(option => option.id === id)!)} />
    <div className="page-body">
      <label><input type="checkbox" checked={inProject} onChange={event => setInProject(event.target.checked)} />Project scope</label>
      <div className="button-row">
        <ActionMenu label="Example actions" actions={[
          { label: 'Edit example', icon: Pencil, select: () => setAction('Edited') },
          { label: 'Remove example', icon: Trash2, destructive: true, select: () => setAction('Removed') },
        ]} />
        <ActionMenu label="Empty actions" actions={[]} />
        <output aria-label="Selected action">{action}</output>
      </div>
      <form onSubmit={event => { event.preventDefault(); setSearchSubmissions(count => count + 1); }}>
        <DirectorySearch label="Find a person" value={search} onChange={setSearch} />
        <ul>{people.filter(person => matchesSearch(search, person)).map(person => <li key={person}>{person}</li>)}</ul>
        <output aria-label="Search form submissions">{searchSubmissions}</output>
      </form>
      <div className="button-row">
        <button type="button" className="button" onClick={() => setDialog('edit')}>Open editor</button>
        <button type="button" className="button" onClick={() => setDialog('remove')}>Open removal</button>
        <output aria-label="Saved example">{saved}</output>
      </div>
    </div>
    {dialog === 'edit' && <Dialog title="Edit example" confirm="Save example" close={() => setDialog(undefined)} submit={async (form, key) => {
      const name = valueOf(form, 'example-name');
      const response = await fetch('/tests/component-fixture/save', {
        method: 'POST', headers: { 'Idempotency-Key': key }, body: name,
      });
      if (!response.ok) throw new Error('The example could not be saved.');
      setSaved(name);
    }}>
      <Field name="example-name" label="Example name"><input id="example-name" name="example-name" required /></Field>
    </Dialog>}
    {dialog === 'remove' && <Dialog title="Remove example" description="This removes the example." confirm="Remove example" destructive
      close={() => setDialog(undefined)} submit={() => setSaved('Removed')} />}
  </main>;
}

createRoot(document.getElementById('root')!).render(<LocaleProvider><Fixture /></LocaleProvider>);
