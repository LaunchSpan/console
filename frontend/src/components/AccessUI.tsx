import { useRef, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { useLocale } from '../i18n';

export function DirectoryHeading({ scope, title, actions }: { scope: ReactNode; title: string; actions?: ReactNode }) {
  return <div className="page-heading directory-heading">
    <div><div className="directory-scope">{scope}</div><h1>{title}</h1></div>
    {actions && <div className="directory-actions">{actions}</div>}
  </div>;
}

export function DirectorySearch({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const { t } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  return <div className="directory-search">
    <Search size={16} aria-hidden="true" />
    <input ref={input} type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
    {value && <button className="icon-button" type="button" aria-label={t('Clear search')} onClick={() => {
      onChange('');
      input.current?.focus();
    }}><X size={14} /></button>}
  </div>;
}

export function matchesSearch(query: string, ...values: (string | undefined)[]) {
  const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd');
  const haystack = normalize(values.join(' '));
  return normalize(query.trim()).split(/\s+/).every(term => haystack.includes(term));
}

export function MemberIdentity({ name, email }: { name: string; email?: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase();
  return <div className="directory-identity"><span className="directory-avatar" aria-hidden="true">{initials}</span>
    <div><strong>{name}</strong>{email && <small>{email}</small>}</div>
  </div>;
}
