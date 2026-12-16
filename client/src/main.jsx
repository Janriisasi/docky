import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import App from './App';
import { AuthProvider } from './hooks/useAuth';
import { configError } from './lib/supabase';
import './pwa/install'; // listens for the browser's install prompt from the very start
import { initPwa } from './pwa/register';
import './index.css';
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } },
});
function ConfigProblem({ message }) {
  return (
    <div className="mx-auto mt-24 max-w-lg card-edge border-t-[3px] border-t-margin p-6">
      <h1 className="text-xl font-extrabold">DocKy isn't configured yet</h1>
      <p className="mt-2 text-steel">{message}</p>
    </div>
  );
}
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {configError ? (
      <ConfigProblem message={configError} />
    ) : (
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <App />
            <Toaster
              position="top-center"
              toastOptions={{
                classNames: { toast: '!font-sans !rounded-[3px] !border !border-rule !bg-card !text-ink' },
              }}
            />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    )}
  </React.StrictMode>,
);

// Service worker, update prompt and offline notice. After the first render so <Toaster /> exists.
if (!configError) initPwa();
