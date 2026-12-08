import axiosClient from './axiosClient';
import type { NotificationListResponse } from '../types/notification';

export async function getNotifications(take = 20): Promise<NotificationListResponse> {
  const { data } = await axiosClient.get<NotificationListResponse>('/notifications', { params: { take } });
  return data;
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { data } = await axiosClient.get<{ unreadCount: number }>('/notifications/unread-count');
  return data.unreadCount;
}

export async function markNotificationRead(id: number): Promise<void> {
  await axiosClient.post(`/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await axiosClient.post('/notifications/read-all');
}
