import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter';
import { ApiError } from './api/client';
import { LocaleProvider } from './i18n';
import App from './App';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10000, retry: (count, error) => count < 1 && !(error instanceof ApiError && error.status < 500) },
    mutations: { retry: false },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LocaleProvider>
      <QueryClientProvider client={queryClient}><App /></QueryClientProvider>
    </LocaleProvider>
  </StrictMode>,
);
