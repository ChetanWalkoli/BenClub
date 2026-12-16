import { useEffect } from 'react';
import { useAuthStore } from '../stores/auth.store';
import { AppRouter } from './router';

export function App() {
  const initialize = useAuthStore((s) => s.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return <AppRouter />;
}
