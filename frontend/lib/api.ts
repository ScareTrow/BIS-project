import axios from 'axios';

export type ApplicationCategory = 'food' | 'clothing' | 'household' | 'delivery' | 'health';
export type RequestStatus = 'pending' | 'open' | 'completed' | 'rejected' | 'cancelled';
export type ResponseStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'cancelled' | 'completed';
export type Priority = 'normal' | 'high';
export type RequestAction = 'approve' | 'reject' | 'complete' | 'cancel' | 'confirm_sos' | 'set_priority' | 'mark_false' | 'respond';
export type ApplicationRef = string | number;

export interface Person {
  id: number; first_name: string; last_name?: string | null; avatar?: string | null;
  average_rating: number | null; rating_count: number; phone?: string | null;
}

export interface User {
  id: number; email: string; first_name: string; last_name?: string | null;
  phone?: string | null; city?: string | null; avatar?: string | null;
  isAdmin: boolean; is_super_admin?: boolean; is_authenticated?: boolean;
  telegram_linked?: boolean; telegram_username?: string | null; has_location?: boolean;
  average_rating?: number | null; rating_count?: number;
}

export interface ResponseItem {
  id: number; status: ResponseStatus; created_at: string; responder: Person;
  rated: boolean; can_rate: boolean;
}

export interface Application {
  id: number; public_id: string; category: ApplicationCategory; category_name: string;
  description: string; latitude: number; longitude: number; address?: string | null; city?: string | null;
  status: RequestStatus; priority: Priority; is_sos: boolean; sos_reviewed: boolean;
  date: string; photos: string[]; creator: Person; is_own: boolean;
  response_count: number; accepted_count: number;
  // detail only
  created_via?: string; closed_at?: string | null; actions?: RequestAction[];
  my_response?: { id: number; status: ResponseStatus } | null;
  author_contact?: { phone: string | null }; contact_consent?: boolean;
  rejection_reason?: string | null; is_false_call?: boolean; responses?: ResponseItem[];
}

export interface Resource {
  id: number; name: string; category: ApplicationCategory; category_name: string;
  description?: string | null; address?: string | null; city?: string | null;
  latitude: number; longitude: number; status: 'active' | 'removed' | 'taken_down';
  photos: string[]; created_at: string; owner: Person; is_own: boolean;
  owner_contact?: { phone: string | null }; removal_reason?: string | null;
}

export interface Notification {
  id: number; title: string; message: string; notification_type: string;
  is_read: boolean; created_at: string; application_ref?: string | null;
}

export interface PublicProfile extends Person {
  city?: string | null; helped_count: number;
  reviews: { id: number; rating_value: number; comment?: string | null; created_at: string; rater: { id: number; first_name: string } }[];
}

export interface AdminUser extends User {
  is_blocked: boolean; blocked_until?: string | null; blocked_reason?: string | null;
  created_at?: string | null; applications: number; false_calls: number;
}

export interface LocationPoint { address: string; latitude: number; longitude: number }

interface AuthResult { success: boolean; user: User; message?: string }
interface Items<T> { items: T[]; total?: number }
interface Mutation { success: boolean; application: Application }

export const http = axios.create({ baseURL: '/api', withCredentials: true });
http.interceptors.response.use(
  response => response,
  error => {
    const detail = error.response?.data;
    error.message = detail?.error || detail?.message || error.message;
    return Promise.reject(error);
  },
);

const get = <T>(path: string, params?: object, signal?: AbortSignal): Promise<T> =>
  http.get<T>(path, { params, signal }).then(r => r.data);
const post = <T>(path: string, body?: unknown): Promise<T> => http.post<T>(path, body).then(r => r.data);
const act = (path: string, body?: unknown) => post<Mutation>(path, body).then(r => r.application);

export interface ListFilters { city?: string; category?: string; limit?: number; offset?: number }

export const apiClient = {
  // session
  login: (email: string, password: string) => post<AuthResult>('/auth/login', { email, password }),
  signup: (data: { firstName: string; email: string; password1: string; password2: string }) => post<AuthResult>('/auth/signup', data),
  logout: () => post('/auth/logout'),
  getSession: () => get<{ user: User }>('/auth/session'),
  getMeta: () => get<{ categories: { code: ApplicationCategory; name: string }[]; cities: string[] }>('/meta'),

  // requests
  getApplications: (filters: ListFilters, signal?: AbortSignal) =>
    get<Items<Application>>('/applications', filters, signal),
  getApplication: (ref: ApplicationRef) => get<Application>('/applications/' + ref),
  createApplication: (data: FormData) => post<{ id: number; public_id: string; status: RequestStatus }>('/applications', data),
  createSOS: (data: FormData) => post<{ id: number; public_id: string; status: RequestStatus }>('/sos', data),
  respond: (ref: ApplicationRef) => act(`/applications/${ref}/respond`),
  complete: (ref: ApplicationRef) => act(`/applications/${ref}/complete`),
  cancel: (ref: ApplicationRef) => act(`/applications/${ref}/cancel`),
  decide: (ref: ApplicationRef, responseId: number, action: 'accept' | 'decline' | 'withdraw') =>
    act(`/applications/${ref}/responses/${responseId}/${action}`),
  rate: (ref: ApplicationRef, responseId: number, score: number, comment?: string) =>
    act(`/applications/${ref}/responses/${responseId}/rate`, { score, comment }),

  // resources
  getResources: (filters: ListFilters, signal?: AbortSignal) => get<Items<Resource>>('/resources', filters, signal),
  getResource: (id: number) => get<Resource>('/resources/' + id),
  createResource: (data: FormData) => post<Resource>('/resources', data),
  removeResource: (id: number) => post<Resource>(`/resources/${id}/remove`),
  myResources: () => get<Items<Resource>>('/resources/mine'),

  // profile
  getProfile: () => get<{ user: User }>('/profile'),
  updateProfile: (data: FormData) => post<{ user: User }>('/profile', data),
  saveLocation: (latitude: number, longitude: number) =>
    http.put<{ user: User }>('/profile/location', { latitude, longitude }).then(r => r.data),
  clearLocation: () => http.delete<{ user: User }>('/profile/location').then(r => r.data),
  myApplications: () => get<Items<Application>>('/profile/applications'),
  myResponses: () => get<Items<{ response: { id: number; status: ResponseStatus; created_at: string }; application: Application }>>('/profile/responses'),
  getUser: (id: number) => get<PublicProfile>('/users/' + id),

  // notifications
  getNotifications: () => get<{ notifications: Notification[]; unread_count: number }>('/notifications'),
  markNotificationRead: (id: number) => post('/notifications/' + id + '/read'),
  markAllNotificationsRead: () => post('/notifications/read-all'),

  // locations / telegram
  searchLocations: (query: string, city = '') => post<LocationPoint[]>('/locations/search', { query, city }),
  reverseLocation: (latitude: number, longitude: number) => post<LocationPoint>('/locations/reverse', { latitude, longitude }),
  getTelegramBotInfo: () => get<{ bot_url?: string; username?: string }>('/telegram-bot-info'),
  createTelegramLink: () => post<{ bot_url: string; expires_in: number }>('/telegram/link'),
  unlinkTelegram: () => http.delete<{ user: User }>('/telegram/link').then(r => r.data),

  // moderation
  adminCounts: () => get<{ pending: number; unreviewed_sos: number }>('/admin/counts'),
  adminApplications: (status: string, q = '') => get<Items<Application>>('/admin/applications', { status, q, limit: 200 }),
  moderate: (ref: ApplicationRef, action: 'approve' | 'reject' | 'mark-false' | 'confirm-sos' | 'priority', body?: object) =>
    act(`/admin/applications/${ref}/${action}`, body),
  adminResources: (status = 'active') => get<Items<Resource>>('/admin/resources', { status }),
  takeDownResource: (id: number, reason: string) => post<Resource>(`/admin/resources/${id}/take-down`, { reason }),
  adminUsers: (q = '') => get<Items<AdminUser>>('/admin/users', { q }),
  blockUser: (id: number, reason: string, days: number) => post<AdminUser>(`/admin/users/${id}/block`, { reason, days }),
  unblockUser: (id: number) => post<AdminUser>(`/admin/users/${id}/unblock`),
  setModerator: (id: number, enabled: boolean) => post<AdminUser>(`/admin/users/${id}/moderator`, { enabled }),
};

export function errorText(error: unknown, fallback = 'Не удалось выполнить действие. Попробуйте ещё раз.') {
  return error instanceof Error && error.message && !/^Request failed|^Network Error/.test(error.message) ? error.message : fallback;
}
