"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

export const classesService = {
  async list(query?: { branchId?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.CLASSES.BASE, {
      query: query as Record<string, unknown>,
    });
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async create(payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(API_ENDPOINTS.CLASSES.BASE, payload);
    return res.data;
  },

  async scheduleSession(classId: string, payload: Record<string, unknown>) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.CLASSES.SESSIONS(classId),
      payload
    );
    return res.data;
  },

  async getCalendar(query?: { branchId?: string; trainerId?: string; dateFrom?: string; dateTo?: string }) {
    const res = await apiClient.get<Array<Record<string, unknown>>>(API_ENDPOINTS.CLASSES.CALENDAR, {
      query: query as Record<string, unknown>,
    });
    return res.data;
  },

  async bookSession(sessionId: string, memberId: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.CLASSES.SESSION_BOOK(sessionId),
      { memberId }
    );
    return res.data;
  },

  async listBookings(query?: { branchId?: string; status?: string; page?: number; limit?: number }) {
    const res = await apiClient.get<{
      items?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>>(API_ENDPOINTS.CLASSES.BOOKINGS, {
      query: query as Record<string, unknown>,
    });
    return Array.isArray(res.data) ? res.data : res.data.items ?? [];
  },

  async cancelBooking(bookingId: string, reason?: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.CLASSES.BOOKING_CANCEL(bookingId),
      { reason }
    );
    return res.data;
  },

  async checkInBooking(bookingId: string, notes?: string) {
    const res = await apiClient.post<Record<string, unknown>>(
      API_ENDPOINTS.CLASSES.BOOKING_CHECK_IN(bookingId),
      { notes }
    );
    return res.data;
  },
};
