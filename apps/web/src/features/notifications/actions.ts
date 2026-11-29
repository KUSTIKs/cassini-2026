"use server";
import { api } from "@/lib/api-client";

/** Polled by the notification center; the API decides what this person may be told about. */
export const fetchNotificationsAction = async () => api.notifications();
