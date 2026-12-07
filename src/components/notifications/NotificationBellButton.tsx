import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useNotifications } from '../../contexts/NotificationContext';

type NotificationBellButtonProps = {
  className?: string;
};

export function NotificationBellButton({ className = '' }: NotificationBellButtonProps) {
  const { unreadCount } = useNotifications();
  const displayCount = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <Link
      to="/notifications"
      aria-label={
        unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
      }
      title={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
      className={`relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200/90 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white ${className}`}
    >
      <Bell className="h-4 w-4" />
      {unreadCount > 0 && (
        <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-cobalt-600 px-1 py-0.5 font-mono text-[10px] leading-none font-bold text-white tabular-nums ring-2 ring-white dark:bg-cobalt-500 dark:ring-[#0D1321]">
          {displayCount}
        </span>
      )}
    </Link>
  );
}
