import type { User } from "../../../domain/access.js";

export type NotificationKind = "incident" | "request" | "assigned" | "accepted" | "progress" | "escalated" | "satellite";
export type Notification = {
  /** Stable: the same event always has the same id, so clients can tell what is new. */
  id: string;
  kind: NotificationKind;
  at: Date;
  title: string;
  body: string;
  /** Where acting on it happens, in the web app. */
  href: string;
};
export interface ListNotifications {
  execute(actor: User): Promise<Notification[]>;
}
