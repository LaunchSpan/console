import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from './api/client';

type LiveStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface Options<T> {
  path?: string;
  cursor?: string | null;
  onMessage: (message: T) => void;
  onExpired?: () => Promise<string | null | undefined>;
  onDenied?: (error: ApiError) => void;
}

export function useLive<T>(options: Options<T>) {
  const handlers = useRef(options);
  handlers.current = options;
  const [status, setStatus] = useState<LiveStatus>('offline');

  useEffect(() => {
    const basePath = options.path;
    const path = basePath?.split('?')[0];
    if (!path) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let cursor = handlers.current.cursor ?? undefined;
    let attempts = 0;
    let resetCursor = false;
    let reconnectPath: string | undefined;
    function clearQueryCursor() {
      const url = new URL(basePath!, location.origin);
      url.searchParams.delete('cursor');
      reconnectPath = url.pathname + url.search;
    }
    async function connect() {
      try {
        if (resetCursor) {
          cursor = (await handlers.current.onExpired?.()) ?? undefined;
          resetCursor = false;
          clearQueryCursor();
        }
        if (controller.signal.aborted) return;
        await api.stream(reconnectPath ?? basePath!, controller.signal, cursor, (data, event, id) => {
          if (event === 'access_revoked') throw new ApiError(403, 'FORBIDDEN', 'Access to this stream was revoked.');
          if (event === 'cursor_expired') throw new ApiError(410, 'CURSOR_EXPIRED', 'The stream cursor expired.');
          if (id !== undefined) cursor = id || undefined;
          attempts = 0;
          setStatus('live');
          try { handlers.current.onMessage(JSON.parse(data) as T); }
          catch (error) { if (!(error instanceof SyntaxError)) throw error; }
        }, () => { clearQueryCursor(); setStatus('live'); });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          setStatus('offline');
          handlers.current.onDenied?.(error);
          return;
        }
        if (error instanceof ApiError && (error.status === 410 || error.code === 'CURSOR_EXPIRED')) resetCursor = true;
      }
      if (!controller.signal.aborted) {
        setStatus('reconnecting');
        timer = window.setTimeout(connect, Math.min(1000 * 2 ** attempts++, 15000));
      }
    }
    setStatus('connecting');
    void connect();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [options.path]);

  return options.path ? status : 'offline';
}
