"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const notificationsService = {
  async list(query?: { isRead?: boolean; type?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items: Array<Record<string, unknown>>;
      unreadCount: number;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(API_ENDPOINTS.NOTIFICATIONS.BASE, { query: query as Record<string, unknown> });
    return res.data;
  },

  async getUnreadCount() {
    const res = await apiClient.get<{ unreadCount: number }>(API_ENDPOINTS.NOTIFICATIONS.UNREAD_COUNT);
    return res.data.unreadCount;
  },

  async markRead(id: string) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.NOTIFICATIONS.MARK_READ(id), {});
    return res.data;
  },

  async markAllRead() {
    const res = await apiClient.post<{ updatedCount: number }>(API_ENDPOINTS.NOTIFICATIONS.READ_ALL, {});
    return res.data;
  },
};
