import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notificationsApi';
import type { AppNotification } from '../types/notification';
import { useT } from '../i18n/LanguageContext';

// How often the unread badge is refreshed while the page is open
const POLL_MS = 60_000;

// The API sends UTC times without a trailing Z
function parseUtc(iso: string): Date {
  return new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
}

function timeAgo(iso: string, t: ReturnType<typeof useT>['t'], locale: string): string {
  const minutes = Math.floor((Date.now() - parseUtc(iso).getTime()) / 60_000);
  if (minutes < 1) return t('notif.justNow');
  if (minutes < 60) return t('notif.minAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('notif.hAgo', { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t(days === 1 ? 'notif.dayAgo.one' : 'notif.dayAgo.other', { count: days });
  return parseUtc(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

interface NotificationBellProps {
  // Size and border of the button, so it matches each workspace's header
  buttonClassName: string;
  iconSize?: number;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ buttonClassName, iconSize = 16 }) => {
  const navigate = useNavigate();
  const { t, locale } = useT();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(async () => {
    try {
      setUnread(await getUnreadNotificationCount());
    } catch {
      // The badge is not essential; try again on the next poll
    }
  }, []);

  useEffect(() => {
    void refreshCount();
    const timer = window.setInterval(() => void refreshCount(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [refreshCount]);

  // Close when clicking outside or pressing Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    setLoading(true);
    setFailed(false);
    try {
      const data = await getNotifications();
      setItems(data.items);
      setUnread(data.unreadCount);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const openItem = async (n: AppNotification) => {
    if (!n.isRead) {
      setItems((prev) => prev.map((i) => (i.id === n.id ? { ...i, isRead: true } : i)));
      setUnread((c) => Math.max(0, c - 1));
      try {
        await markNotificationRead(n.id);
      } catch {
        // Stays unread on the server; it will show again on the next load
      }
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const markAll = async () => {
    setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
    setUnread(0);
    try {
      await markAllNotificationsRead();
    } catch {
      void refreshCount();
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        aria-label={unread > 0 ? t('notif.unread', { count: unread }) : t('notif.title')}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => void toggle()}
        className={buttonClassName}
      >
        <Bell size={iconSize} />
        {unread > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#b3392f] text-white text-[10px] font-semibold leading-[18px] text-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('notif.title')}
          className="absolute right-0 top-full mt-2 w-[22rem] max-w-[calc(100vw-2rem)] rounded-xl border border-[#DDE5DE] bg-white shadow-lg z-50"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#EEF2EE]">
            <span className="text-sm font-semibold text-[#1B2B22]">{t('notif.title')}</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAll()}
                className="text-xs font-medium text-[#1E6B45] hover:underline cursor-pointer"
              >
                {t('notif.markAll')}
              </button>
            )}
          </div>

          <div className="max-h-[26rem] overflow-y-auto">
            {loading && <p className="px-4 py-6 text-sm text-[#637169] text-center">{t('common.loading')}</p>}
            {!loading && failed && (
              <p className="px-4 py-6 text-sm text-[#b3392f] text-center">{t('notif.failed')}</p>
            )}
            {!loading && !failed && items.length === 0 && (
              <p className="px-4 py-6 text-sm text-[#637169] text-center">{t('notif.empty')}</p>
            )}
            {!loading &&
              !failed &&
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void openItem(n)}
                  className={`w-full text-left px-4 py-3 border-b border-[#F1F4F1] last:border-b-0 hover:bg-[#F5F8F5] cursor-pointer flex gap-3 ${
                    n.isRead ? '' : 'bg-[#F3F9F5]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-[#1E6B45]'}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm text-[#1B2B22] ${n.isRead ? '' : 'font-semibold'}`}>{n.title}</span>
                    {n.body && <span className="block text-xs text-[#637169] mt-0.5 line-clamp-2">{n.body}</span>}
                    <span className="block text-[11px] text-[#8A968E] mt-1">{timeAgo(n.createdAt, t, locale)}</span>
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
