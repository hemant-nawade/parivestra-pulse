import { LIVE, supabase } from "../../lib/supabase";

import { useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader, Card, Button } from "../../layouts/ui";
import { notifications as initialNotifications } from "../../data/dummy";

export default function Notifications() {
  const [items, setItems] = useState(initialNotifications);

  const unreadCount = items.filter((item) => !item.read).length;

  const saveRead = (ids: string[]) => {
    if (!LIVE || !ids.length) return;
    supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids.map(Number)).then(() => {
      ids.forEach((id) => { const n = initialNotifications.find((x) => x.id === id); if (n) (n as { read: boolean }).read = true; });
    });
  };
  const markAsRead = (id: string) => {
    saveRead([id]);
    setItems((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, read: true } : item
      )
    );
  };

  const markAllAsRead = () => {
    saveRead(items.filter((i) => !i.read).map((i) => i.id));
    setItems((previous) =>
      previous.map((item) => ({ ...item, read: true }))
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        subtitle={`${unreadCount} unread notifications`}
        owner="Member 6"
        action={
          <Button
            variant="ghost"
            onClick={markAllAsRead}
          >
            Mark all as read
          </Button>
        }
      />

      <div className="space-y-3">
        {items.map((notification) => (
          <Card
            key={notification.id}
            className={
              notification.read
                ? "bg-white border-slate-200"
                : "bg-indigo-50/60 border-indigo-200"
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-1 h-2.5 w-2.5 rounded-full ${
                    notification.read
                      ? "bg-slate-300"
                      : "bg-indigo-600"
                  }`}
                />

                <div>
                  <Link
                    to={notification.link}
                    className="text-sm font-medium text-slate-800 hover:text-indigo-600"
                    onClick={() => markAsRead(notification.id)}
                  >
                    {notification.text}
                  </Link>

                  <p className="text-xs text-slate-500 mt-1">
                    {notification.read ? "Read" : "Unread"}
                  </p>
                </div>
              </div>

              {!notification.read && (
                <button
                  onClick={() => markAsRead(notification.id)}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
                >
                  Mark as read
                </button>
              )}
            </div>
          </Card>
        ))}
      </div>

      {items.length === 0 && (
        <Card>
          <p className="text-sm text-slate-500 text-center">
            No notifications available.
          </p>
        </Card>
      )}
    </div>
  );
}
