import axios from 'axios';

export type ApplicationCategory = 'food' | 'clothing' | 'household' | 'delivery' | 'health' | 'other';
export type AdKind = 'need' | 'offer';
export type RequestStatus = 'pending' | 'open' | 'in_progress' | 'completed' | 'rejected' | 'cancelled';
export type ResponseStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'cancelled' | 'completed' | 'excluded';
export type Priority = 'normal' | 'high';
export type RequestAction = 'approve' | 'reject' | 'complete' | 'cancel' | 'close_recruitment' | 'reopen' | 'set_helpers'
  | 'confirm' | 'extend' | 'restore' | 'mark_false' | 'respond' | 'reserve' | 'report';
export type AuthorAction = 'complete' | 'cancel' | 'close-recruitment' | 'reopen' | 'confirm' | 'extend' | 'restore';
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
  blocked?: { until: string | null; reason: string | null } | null;
}

export interface ResponseItem {
  id: number; status: ResponseStatus; created_at: string; responder: Person;
  rated: boolean; can_rate: boolean;
}

/** One ad: «Нужна помощь» (kind need) or «Предлагаю помощь» (kind offer). */
export interface Application {
  id: number; public_id: string; kind: AdKind; category: ApplicationCategory; category_name: string;
  description: string;
  /** null for guests on delivery ads: the place is shown after login. */
  latitude: number; longitude: number; address?: string | null; city?: string | null;
  /** Delivery only: where to deliver (B); latitude/longitude above are where from (A). */
  destination?: { latitude: number; longitude: number; address?: string | null } | null;
  status: RequestStatus; priority: Priority; urgent: boolean; is_sos?: boolean; hidden: boolean;
  helpers_needed: number; accepted_count: number;
  date: string; photos: string[]; creator: Person; is_own: boolean;
  // author and moderators only
  response_count?: number; new_responses?: number; created_at?: string;
  /** Open and published: when it leaves the feed unless extended. */
  expires_at?: string | null;
  /** Open (passed moderation, or urgent), so the author may extend or activate it again. */
  renewable?: boolean;
  // detail only
  closed_at?: string | null; actions?: RequestAction[];
  my_response?: { id: number; status: ResponseStatus; can_rate?: boolean } | null;
  author_contact?: { phone: string | null };
  rejection_reason?: string | null; is_false_call?: boolean; responses?: ResponseItem[];
  /** The viewer already complained about this ad. */
  reported?: boolean;
  /** Moderators only: complaints, one per reporter, newest first. */
  reports?: Complaint[];
}

export interface Complaint { reporter: Person | null; reason: string; created_at: string }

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
    const tooLarge = error.response?.status === 413 ? 'Фото слишком большие. Уменьшите их или приложите меньше фото.' : '';
    const status = error.response?.status;
    const fallback = status ? `Ошибка сервера (${status}). Попробуйте ещё раз.`
      : error.code === 'ERR_CANCELED' ? error.message : 'Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз.';
    error.message = (typeof detail === 'object' && (detail?.error || detail?.message)) || tooLarge || fallback;
    return Promise.reject(error);
  },
);

const get = <T>(path: string, params?: object, signal?: AbortSignal): Promise<T> =>
  http.get<T>(path, { params, signal }).then(r => r.data);
const post = <T>(path: string, body?: unknown): Promise<T> => http.post<T>(path, body).then(r => r.data);
const act = (path: string, body?: unknown) => post<Mutation>(path, body).then(r => r.application);

export interface ListFilters { city?: string; category?: string; kind?: string; urgent?: boolean; limit?: number; offset?: number }
export interface CreatedAd { id: number; public_id: string; status: RequestStatus; kind: AdKind; repeated?: boolean }

export const apiClient = {
  // session
  login: (email: string, password: string) => post<AuthResult>('/auth/login', { email, password }),
  signup: (data: { firstName: string; email: string; password1: string; password2: string }) => post<AuthResult>('/auth/signup', data),
  logout: () => post('/auth/logout'),
  getSession: () => get<{ user: User }>('/auth/session'),
  getMeta: () => get<{ categories: { code: ApplicationCategory; name: string }[]; cities: string[] }>('/meta'),

  // ads
  getApplications: (filters: ListFilters, signal?: AbortSignal) =>
    get<Items<Application>>('/applications', { ...filters, urgent: filters.urgent ? 1 : undefined }, signal),
  getApplication: (ref: ApplicationRef) => get<Application>('/applications/' + ref),
  createApplication: (data: FormData) => post<CreatedAd>('/applications', data),
  respond: (ref: ApplicationRef) => act(`/applications/${ref}/respond`),
  reserve: (ref: ApplicationRef) => act(`/applications/${ref}/reserve`),
  authorAction: (ref: ApplicationRef, action: AuthorAction) => act(`/applications/${ref}/${action}`),
  complete: (ref: ApplicationRef) => act(`/applications/${ref}/complete`),
  cancel: (ref: ApplicationRef) => act(`/applications/${ref}/cancel`),
  setHelpers: (ref: ApplicationRef, helpers_needed: number) => act(`/applications/${ref}/helpers`, { helpers_needed }),
  report: (ref: ApplicationRef, reason: string) => act(`/applications/${ref}/report`, { reason }),
  decide: (ref: ApplicationRef, responseId: number, action: 'accept' | 'decline' | 'withdraw' | 'exclude') =>
    act(`/applications/${ref}/responses/${responseId}/${action}`),
  rate: (ref: ApplicationRef, responseId: number, score: number, comment?: string) =>
    act(`/applications/${ref}/responses/${responseId}/rate`, { score, comment }),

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
  adminCounts: () => get<{ pending: number; reported: number }>('/admin/counts'),
  adminApplications: (status: string, q = '', kind = '') => get<Items<Application>>('/admin/applications', { status, q, kind, limit: 200 }),
  moderate: (ref: ApplicationRef, action: 'approve' | 'reject' | 'mark-false', body?: object) =>
    act(`/admin/applications/${ref}/${action}`, body),
  adminUsers: (q = '') => get<Items<AdminUser>>('/admin/users', { q }),
  blockUser: (id: number, reason: string, days: number) => post<AdminUser>(`/admin/users/${id}/block`, { reason, days }),
  unblockUser: (id: number) => post<AdminUser>(`/admin/users/${id}/unblock`),
  setModerator: (id: number, enabled: boolean) => post<AdminUser>(`/admin/users/${id}/moderator`, { enabled }),
  deleteUser: (id: number, confirm: string) => post<{ success: boolean; id: number; removed: Record<string, number> }>(`/admin/users/${id}/delete`, { confirm }),
};

export function errorText(error: unknown, fallback = 'Не удалось выполнить действие. Попробуйте ещё раз.') {
  return error instanceof Error && error.message && !/^Request failed|^Network Error/.test(error.message) ? error.message : fallback;
}
