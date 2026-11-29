"use client";

import type { NotificationItem } from "@firstreach/contracts";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellIcon } from "@/components/ui/icons";
import { fetchNotificationsAction } from "./actions";
import styles from "./NotificationCenter.module.css";

const POLL_MS = 3000;
const TOAST_MS = 7000;
const LABEL: Record<NotificationItem["kind"], string> = {
  incident: "Flood warning", request: "New request", assigned: "Assigned to you", accepted: "Accepted",
  progress: "Update", escalated: "Water rescue", satellite: "Copernicus Sentinel-1",
};

/**
 * Bell with an unread count, plus toasts for anything new since the last look. What counts as new is
 * remembered per user in this browser; on the very first visit everything already there is treated
 * as seen, so only what happens next pops up. A new item also refreshes the page under it.
 */
export const NotificationCenter = ({ userId }: { userId: string }) => {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [read, setRead] = useState<Set<string>>(new Set());
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const key = `fr-notifications:${userId}`;

  const dismiss = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  useEffect(() => {
    let alive = true;
    const stored = (() => { try { return JSON.parse(localStorage.getItem(key) ?? "null") as { known: string[]; read: string[] } | null; } catch { return null; } })();
    if (stored) { known.current = new Set(stored.known); setRead(new Set(stored.read)); }
    const poll = async () => {
      const res = await fetchNotificationsAction().catch(() => null);
      if (!alive || !res?.ok) return;
      const list = res.data.items;
      if (!known.current) { // first visit: what is already there is neither new nor unread
        known.current = new Set(list.map((n) => n.id));
        setRead(new Set(list.map((n) => n.id)));
        localStorage.setItem(key, JSON.stringify({ known: [...known.current], read: [...known.current] }));
      }
      const fresh = list.filter((n) => !known.current!.has(n.id));
      fresh.forEach((n) => known.current!.add(n.id));
      setItems(list);
      if (fresh.length) {
        setToasts((t) => [...fresh.slice(0, 3).reverse(), ...t].slice(0, 3));
        fresh.slice(0, 3).forEach((n) => setTimeout(() => alive && dismiss(n.id), TOAST_MS));
        router.refresh();
      }
      setRead((r) => {
        localStorage.setItem(key, JSON.stringify({ known: [...known.current!], read: [...r] }));
        return r;
      });
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [key, router, dismiss]);

  const unread = items.filter((n) => !read.has(n.id)).length;
  const markAllRead = () => {
    const next = new Set([...read, ...items.map((n) => n.id)]);
    setRead(next);
    localStorage.setItem(key, JSON.stringify({ known: [...(known.current ?? [])], read: [...next] }));
  };
  const go = (n: NotificationItem) => { dismiss(n.id); setOpen(false); markAllRead(); router.push(n.href); };

  return (
    <>
      <button type="button" className={styles.bell} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}
        onClick={() => { setOpen((o) => !o); if (!open) markAllRead(); }}>
        <BellIcon />
        {unread > 0 && <span className={styles.count}>{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className={styles.panel} role="dialog" aria-label="Notifications">
          <div className={styles.panelHead}>Notifications</div>
          {items.length === 0 && <p className={styles.empty}>Nothing yet. Alerts, requests and hand-offs appear here.</p>}
          <ul className={styles.list}>
            {items.map((n) => (
              <li key={n.id}>
                <button type="button" className={styles.item} data-kind={n.kind} onClick={() => go(n)}>
                  <span className={styles.kind}>{LABEL[n.kind]}</span>
                  <span className={styles.title}>{n.title}</span>
                  {n.body && <span className={styles.body}>{n.body}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className={styles.toasts} aria-live="polite">
        {toasts.map((n) => (
          <div key={n.id} className={styles.toast} data-kind={n.kind} role="status">
            <button type="button" className={styles.toastMain} onClick={() => go(n)}>
              <span className={styles.kind}>{LABEL[n.kind]}</span>
              <span className={styles.title}>{n.title}</span>
              {n.body && <span className={styles.body}>{n.body}</span>}
            </button>
            <button type="button" className={styles.close} aria-label="Dismiss" onClick={() => dismiss(n.id)}>×</button>
          </div>
        ))}
      </div>
    </>
  );
};
