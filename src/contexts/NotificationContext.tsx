import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  fetchUnreadNotificationCount,
  subscribeNotificationStream,
} from '../lib/notificationApi';
import type { NotificationRecord } from '../lib/notificationTypes';
import { useAuth } from './AuthContext';

type NotificationContextValue = {
  unreadCount: number;
  setUnreadCount: (count: number) => void;
  refreshUnreadCount: () => Promise<void>;
  latestNotification: NotificationRecord | null;
  lastEventSeq: number;
};

const NotificationContext = createContext<NotificationContextValue>({
  unreadCount: 0,
  setUnreadCount: () => undefined,
  refreshUnreadCount: async () => undefined,
  latestNotification: null,
  lastEventSeq: 0,
});

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, emailVerified } = useAuth();
  const [unreadCount, setUnreadCountState] = useState(0);
  const [latestNotification, setLatestNotification] = useState<NotificationRecord | null>(null);
  const [lastEventSeq, setLastEventSeq] = useState(0);

  const isEligible = Boolean(user?.uid && emailVerified);

  const setUnreadCount = useCallback((count: number) => {
    setUnreadCountState(Math.max(0, Math.floor(count)));
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    if (!isEligible) {
      setUnreadCountState(0);
      return;
    }
    try {
      const count = await fetchUnreadNotificationCount();
      setUnreadCountState(Math.max(0, count));
    } catch {
      // Ignore transient network errors
    }
  }, [isEligible]);

  useEffect(() => {
    if (!isEligible) {
      setUnreadCountState(0);
      setLatestNotification(null);
      return;
    }

    void refreshUnreadCount();

    const unsubscribe = subscribeNotificationStream({
      onUnreadCount: (count) => {
        setUnreadCountState(Math.max(0, count));
      },
      onNotification: (notification, nextUnread) => {
        setUnreadCountState(Math.max(0, nextUnread));
        setLatestNotification(notification);
        setLastEventSeq((seq) => seq + 1);
      },
    });

    return () => {
      unsubscribe();
    };
  }, [isEligible, user?.uid, refreshUnreadCount]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      unreadCount,
      setUnreadCount,
      refreshUnreadCount,
      latestNotification,
      lastEventSeq,
    }),
    [unreadCount, setUnreadCount, refreshUnreadCount, latestNotification, lastEventSeq],
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  return useContext(NotificationContext);
}
