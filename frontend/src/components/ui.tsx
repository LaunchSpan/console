import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Circle, LoaderCircle, Plus, RefreshCw, X } from 'lucide-react';
import { useLocale } from '../i18n';
import { ApiError } from '../api/client';

export const words = (value?: string | null) => value ? value.toLowerCase().replace(/[_-]/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Unknown';

export function timeLabel(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(document.documentElement.lang || undefined, {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC', hourCycle: 'h23',
  }).format(date);
}

export function safeUrl(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:') return url.href;
  } catch {
    return undefined;
  }
}

export function Status({ value, neutral = false }: { value?: string | null; neutral?: boolean }) {
  const { t } = useLocale();
  const key = value?.toUpperCase() ?? 'UNKNOWN';
  const tone = neutral ? 'neutral'
    : ['HEALTHY', 'READY', 'SUCCEEDED', 'APPROVED', 'LIVE', 'AVAILABLE'].includes(key) ? 'success'
    : ['FAILED', 'UNHEALTHY', 'REJECTED', 'ROLLBACK_FAILED'].includes(key) ? 'danger'
    : ['DEGRADED', 'STALE', 'EXPIRED', 'PENDING_APPROVAL', 'WAITING_FOR_APPROVAL', 'RECOVERING'].includes(key) ? 'warning'
    : ['PROVISIONING', 'CONFIGURING', 'VERIFYING', 'QUEUED', 'STARTING', 'ROLLING_OUT', 'RUNNING', 'PREPARING', 'DRAFT'].includes(key) ? 'accent'
    : 'neutral';
  return <span className={`status ${tone}`}><span className="status-dot" />{t(words(value))}</span>;
}

export function ErrorNote({ error }: { error: unknown }) {
  const { t } = useLocale();
  if (!error) return null;
  const message = t(error instanceof Error ? error.message : 'Something went wrong.');
  const hint = error instanceof ApiError ? (
    error.status === 401 ? 'Sign in with your organization account.'
      : error.status === 403 ? 'Your current access does not allow this action.'
      : ['PLAN_STALE', 'PLAN_EXPIRED', 'REVISION_CONFLICT'].includes(error.code) ? 'Reload the latest revision before submitting again.'
      : undefined
  ) : undefined;
  return <div className="notice error" role="alert">
    <AlertCircle size={17} /><div><strong>{message}</strong>{hint && <div>{t(hint)}</div>}
      {error instanceof ApiError && error.requestId && <code>{error.requestId}</code>}
    </div>
  </div>;
}

export function LoadState({ pending, error, retry, empty, children }: {
  pending?: boolean; error?: unknown; retry?: () => void; empty?: string; children?: ReactNode;
}) {
  const { t } = useLocale();
  if (pending) return <div className="empty-state" aria-live="polite"><LoaderCircle className="spin" size={20} /> {t("Loading…")}</div>;
  if (error) return <div className="state-error"><ErrorNote error={error} />
    {retry && <button type="button" className="button" onClick={retry}><RefreshCw size={14} />{t("Try again")}</button>}</div>;
  if (empty) return <div className="empty-state"><Circle size={19} /><p>{empty}</p></div>;
  return <>{children}</>;
}

export function Panel({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>
    {(title || action) && <div className="panel-heading"><h2>{title}</h2>{action}</div>}
    {children}
  </section>;
}

export function Field({ name, label, hint, children }: { name: string; label: string; hint?: string; children: ReactNode }) {
  return <div className="field"><label htmlFor={name}>{label}</label>{children}{hint && <small>{hint}</small>}</div>;
}

export const valueOf = (form: FormData, field: string) => String(form.get(field) ?? '').trim();
export const slugPattern = '[a-z0-9]+(-[a-z0-9]+)*';

export function Dialog({ title, description, confirm, destructive, presentation, confirmDisabled, summary, close, submit, children }: {
  title: string; description?: string; confirm: string; destructive?: boolean;
  presentation?: 'side'; confirmDisabled?: boolean; summary?: ReactNode;
  close: () => void; submit: (form: FormData, idempotencyKey: string) => Promise<void> | void; children?: ReactNode;
}) {
  const { t } = useLocale();
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const lastAttempt = useRef<{ input: string; key: string }>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    if (destructive) cancel.current?.focus();
    return () => dialog?.close();
  }, [destructive]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || confirmDisabled) return;
    busy.current = true;
    setPending(true);
    setError(undefined);
    try {
      const form = new FormData(event.currentTarget);
      const input = JSON.stringify([...form.entries()]);
      if (lastAttempt.current?.input !== input) lastAttempt.current = { input, key: crypto.randomUUID() };
      await submit(form, lastAttempt.current.key);
      close();
    } catch (cause) {
      setError(cause);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <dialog ref={ref} className={`dialog${presentation === 'side' ? ' dialog-side' : ''}`} aria-labelledby={titleId} aria-describedby={description ? `${titleId}-description` : undefined}
    onCancel={event => { event.preventDefault(); if (!busy.current) close(); }}>
    <form onSubmit={handleSubmit}>
      <div className="dialog-heading"><div><h2 id={titleId}>{title}</h2>{description && <p id={`${titleId}-description`}>{description}</p>}</div>
        <button type="button" className="icon-button" aria-label={t("Close dialog")} onClick={close} disabled={pending}><X size={18} /></button>
      </div>
      <div className="dialog-body">{children}<ErrorNote error={error} /></div>
      <div className="dialog-end">{summary}<div className="dialog-footer">
        <button type="button" className="button" ref={cancel} onClick={close} disabled={pending}>{t("Cancel")}</button>
        <button type="submit" className={`button ${destructive ? 'destructive' : 'primary'}`} disabled={pending || confirmDisabled}>
          {pending && <LoaderCircle size={15} className="spin" />}{confirm}
        </button>
      </div></div>
    </form>
  </dialog>;
}

export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return <div className="table-wrap"><table><thead><tr>{headers.map((name, index) => <th scope="col" key={index}>{name}</th>)}</tr></thead>
    <tbody>{children}</tbody></table></div>;
}

export function TextButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="text-button" onClick={onClick}>{children}<ArrowRight size={14} /></button>;
}

export function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="button primary" onClick={onClick}><Plus size={16} />{children}</button>;
}
