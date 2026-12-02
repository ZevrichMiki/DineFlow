import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { api, setCsrf } from '../services/api';
import type { CartItem, Settings, User } from '../types';
type State = {
  cart: CartItem[];
  setCart: (items: CartItem[]) => void;
  dining: string;
  setDining: (value: string) => void;
  language: string;
  setLanguage: (value: string) => void;
  user: User | null | undefined;
  settings?: Settings;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  toast: (message: string, error?: boolean) => void;
  connected: boolean;
};
const AppContext = createContext<State>(null!);
function stored<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
}
export function AppProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [cart, updateCart] = useState<CartItem[]>(() => stored('df-cart', []));
  const [dining, updateDining] = useState(() => stored('df-dining', ''));
  const [language, updateLanguage] = useState(() => stored('df-language', 'en'));
  const [notice, setNotice] = useState<{ message: string; error: boolean; id: number } | null>(
    null,
  );
  const [connected, setConnected] = useState(false);
  const { data: user, isPending } = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        const me = await api<User>('/auth/me');
        setCsrf(me.csrfToken);
        return me;
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 60000,
  });
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api<Settings>('/settings'),
  });
  useEffect(() => {
    if (settings) document.documentElement.style.setProperty('--primary', settings.primaryColor);
  }, [settings]);
  useEffect(() => {
    const socket = io({ withCredentials: true, reconnection: true, transports: ['websocket'] });
    socket.on('connect', () => {
      setConnected(true);
      void queryClient.invalidateQueries();
    });
    socket.on('disconnect', () => setConnected(false));
    for (const event of [
      'orders:created',
      'orders:updated',
      'payments:confirmed',
      'orders:ready',
      'orders:cancelled',
      'menu:updated',
      'inventory:updated',
      'queue:updated',
    ])
      socket.on(
        event,
        () => void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' }),
      );
    return () => {
      socket.disconnect();
    };
  }, [user?.id, queryClient]);
  const setCart = useCallback((items: CartItem[]) => {
    updateCart(items);
    localStorage.setItem('df-cart', JSON.stringify(items));
    sessionStorage.removeItem('df-attempt');
  }, []);
  const setDining = (value: string) => {
    updateDining(value);
    localStorage.setItem('df-dining', JSON.stringify(value));
  };
  const setLanguage = (value: string) => {
    updateLanguage(value);
    localStorage.setItem('df-language', JSON.stringify(value));
  };
  const toast = useCallback(
    (message: string, error = false) => setNotice({ message, error, id: Date.now() }),
    [],
  );
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  async function login(email: string, password: string) {
    const me = await api<User>('/auth/login', { method: 'POST', body: { email, password } });
    setCsrf(me.csrfToken);
    queryClient.setQueryData(['me'], me);
    return me;
  }
  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    setCsrf('');
    queryClient.setQueryData(['me'], null);
    await queryClient.invalidateQueries();
  }
  return (
    <AppContext.Provider
      value={{
        cart,
        setCart,
        dining,
        setDining,
        language,
        setLanguage,
        user: isPending ? undefined : user,
        settings,
        login,
        logout,
        toast,
        connected,
      }}
    >
      {children}
      {notice && (
        <div
          role={notice.error ? 'alert' : 'status'}
          className={`toast ${notice.error ? 'toast-error' : ''}`}
        >
          <span>{notice.error ? '!' : '✓'}</span>
          {notice.message}
          <button aria-label="Dismiss notification" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
    </AppContext.Provider>
  );
}
export const useApp = () => useContext(AppContext);
export function linePrice(item: CartItem) {
  return (
    item.product.price +
    item.product.modifierGroups
      .flatMap((g) => g.options)
      .filter((o) => item.modifierIds.includes(o.id))
      .reduce((n, o) => n + o.price, 0)
  );
}
export function orderPayload(cart: CartItem[]) {
  return cart.map((i) => ({
    productId: i.product.id,
    quantity: i.quantity,
    modifierIds: i.modifierIds,
    instructions: i.instructions,
  }));
}
export function useLiveQuery<T = any>(key: string, path: string) {
  return useQuery({ queryKey: [key, path], queryFn: () => api<T>(path), refetchInterval: 15000 });
}
