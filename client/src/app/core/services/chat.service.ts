/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Chat between agency staff, caregivers and clients (ADR-0014)
   ============================================================================= */

import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { HubConnection, HubConnectionBuilder, HubConnectionState, LogLevel } from '@microsoft/signalr';
import { Observable, Subject, firstValueFrom, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { ChatContact, ChatConversation, ChatEvent, ChatMessage, ChatMessagePage } from '../models/chat.model';
import { AuthService } from './auth.service';
import { queryParams, unwrapData } from './billing-http';
import { TokenStorageService } from './token-storage.service';

/** Longest wait between two attempts to get the live connection back. */
const MAX_RETRY_MS = 30_000;

/**
 * Chat: REST calls plus one live SignalR connection per browser tab (/hubs/chat).
 * The layouts call connect(); it ends by itself on sign-out. Conversations and the
 * unread badge are kept here so the menus and the chat page show the same numbers.
 */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly storage = inject(TokenStorageService);
  private readonly baseUrl = `${environment.apiBaseUrl}/chat`;

  readonly conversations = signal<ChatConversation[]>([]);
  readonly loaded = signal(false);
  readonly unread = signal(0);
  readonly connected = signal(false);
  /** The chat that is open and visible right now: its messages are not counted as unread. */
  readonly openId = signal<string | null>(null);

  private readonly eventsSubject = new Subject<ChatEvent>();
  readonly events = this.eventsSubject.asObservable();

  private hub: HubConnection | null = null;
  private userId: number | null = null;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private retries = 0;

  constructor() {
    // Signed out, or somebody else signed in: drop the connection and everything cached.
    effect(() => {
      const id = this.auth.user()?.userId ?? null;
      untracked(() => {
        if (this.userId !== null && id !== this.userId) this.disconnect();
      });
    });
  }

  // ------------------------------------------------------------------ live connection

  connect(): void {
    const id = this.auth.user()?.userId ?? null;
    if (id === null || (this.hub && this.userId === id)) return;
    this.disconnect();
    this.userId = id;

    const hub = new HubConnectionBuilder()
      .withUrl(`${environment.hubBaseUrl}/hubs/chat`, {
        accessTokenFactory: () => this.freshToken(),
        withCredentials: false,
      })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => Math.min(MAX_RETRY_MS, 1000 * 2 ** c.previousRetryCount) })
      .configureLogging(LogLevel.None)
      .build();
    this.hub = hub;

    hub.on('messageReceived', (m: ChatMessage) => this.onMessage(m));
    hub.on('messageDeleted', (e: { conversationId: string; chatId: string }) => {
      this.refreshConversation(e.conversationId);
      this.refreshUnread();
      this.eventsSubject.next({ type: 'deleted', ...e });
    });
    hub.on('conversationRead', (e: { conversationId: string; userId: number; lastReadMessageNo: number }) => this.onRead(e));
    hub.on('conversationChanged', (e: { conversationId: string }) => this.refreshConversation(e.conversationId));
    hub.on('conversationRemoved', (e: { conversationId: string }) => this.remove(e.conversationId));
    hub.on('userTyping', (e: { conversationId: string; userId: number }) => this.eventsSubject.next({ type: 'typing', ...e }));

    hub.onreconnecting(() => this.connected.set(false));
    hub.onreconnected(() => this.onConnected());
    // Closed by the server: connect again (with a fresh token when the old one has ended).
    hub.onclose(() => {
      this.connected.set(false);
      if (this.hub === hub) this.scheduleStart(hub);
    });
    void this.start(hub);
  }

  private async start(hub: HubConnection): Promise<void> {
    try {
      // Also renews an expired token through the interceptor before the hub needs it.
      this.unread.set(await firstValueFrom(this.unreadCount()));
      if (this.hub !== hub || hub.state !== HubConnectionState.Disconnected) return;
      await hub.start();
      if (this.hub !== hub) {
        void hub.stop();
        return;
      }
      this.onConnected();
    } catch {
      if (this.hub === hub) this.scheduleStart(hub);
    }
  }

  private scheduleStart(hub: HubConnection): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.start(hub), Math.min(MAX_RETRY_MS, 1000 * 2 ** this.retries++));
  }

  /** After every (re)connect: catch up on what was missed while offline. */
  private onConnected(): void {
    this.retries = 0;
    this.connected.set(true);
    this.refreshUnread();
    if (this.loaded()) this.load().subscribe({ error: () => {} });
    this.eventsSubject.next({ type: 'resync' });
  }

  private async freshToken(): Promise<string> {
    if (tokenExpired(this.storage.accessToken)) {
      // Any API call renews the token (error.interceptor); this one is the cheapest.
      await firstValueFrom(this.unreadCount()).catch(() => null);
    }
    return this.storage.accessToken ?? '';
  }

  disconnect(): void {
    const hub = this.hub;
    this.hub = null;
    this.userId = null;
    this.retries = 0;
    clearTimeout(this.retryTimer);
    void hub?.stop();
    this.connected.set(false);
    this.conversations.set([]);
    this.loaded.set(false);
    this.unread.set(0);
    this.openId.set(null);
  }

  typing(conversationId: string): void {
    if (this.hub?.state === HubConnectionState.Connected) this.hub.send('Typing', conversationId).catch(() => {});
  }

  // ------------------------------------------------------------------ live updates of the list

  private onMessage(m: ChatMessage): void {
    const mine = m.sendBy === this.userId;
    const known = this.conversations().find((c) => c.conversationId === m.conversationId);
    const seen = mine || this.openId() === m.conversationId;
    if (!seen) this.unread.update((n) => n + 1);
    if (known && m.messageNo > known.lastMessageNo) {
      this.upsert({
        ...known,
        lastMessage: m.chatMessage,
        lastMessageOn: m.createdOn,
        lastMessageBy: m.sendBy,
        lastMessageNo: m.messageNo,
        lastMessageDeleted: false,
        lastMessageFiles: m.attachments.length,
        unreadCount: seen ? known.unreadCount : known.unreadCount + 1,
      });
    } else if (!known && this.loaded()) {
      this.refreshConversation(m.conversationId);
    }
    this.eventsSubject.next({ type: 'message', message: m });
  }

  private onRead(e: { conversationId: string; userId: number; lastReadMessageNo: number }): void {
    const chat = this.conversations().find((c) => c.conversationId === e.conversationId);
    if (chat) {
      this.upsert({
        ...chat,
        unreadCount: e.userId === this.userId && e.lastReadMessageNo >= chat.lastMessageNo ? 0 : chat.unreadCount,
        participants: chat.participants.map((p) =>
          p.userId === e.userId ? { ...p, lastReadMessageNo: Math.max(p.lastReadMessageNo, e.lastReadMessageNo) } : p,
        ),
      });
    }
    if (e.userId === this.userId) this.refreshUnread(); // read here or in another tab
    this.eventsSubject.next({ type: 'read', ...e });
  }

  private refreshConversation(conversationId: string): void {
    if (!this.loaded()) return;
    this.http.get<ApiResponse<ChatConversation>>(`${this.baseUrl}/conversations/${conversationId}`).pipe(map(unwrapData)).subscribe({
      next: (c) => this.upsert(c),
      error: () => {},
    });
  }

  private refreshUnread(): void {
    this.unreadCount().subscribe({ next: (n) => this.unread.set(n), error: () => {} });
  }

  upsert(chat: ChatConversation): void {
    const time = (c: ChatConversation) => c.lastMessageOn ?? c.createdOn;
    this.conversations.update((list) =>
      [chat, ...list.filter((c) => c.conversationId !== chat.conversationId)].sort((a, b) => time(b).localeCompare(time(a))),
    );
  }

  private remove(conversationId: string): void {
    this.conversations.update((list) => list.filter((c) => c.conversationId !== conversationId));
    this.refreshUnread();
    this.eventsSubject.next({ type: 'removed', conversationId });
  }

  // ------------------------------------------------------------------ REST

  load(): Observable<ChatConversation[]> {
    return this.http.get<ApiResponse<ChatConversation[]>>(`${this.baseUrl}/conversations`).pipe(
      map(unwrapData),
      tap((list) => {
        this.conversations.set(list);
        this.loaded.set(true);
      }),
    );
  }

  private unreadCount(): Observable<number> {
    return this.http.get<ApiResponse<number>>(`${this.baseUrl}/unread-count`).pipe(map((r) => r.data ?? 0));
  }

  contacts(search = ''): Observable<ChatContact[]> {
    return this.http.get<ApiResponse<ChatContact[]>>(`${this.baseUrl}/contacts`, { params: queryParams({ q: search }) }).pipe(map(unwrapData));
  }

  openPersonal(userId: number): Observable<ChatConversation> {
    return this.saved(this.http.post<ApiResponse<ChatConversation>>(`${this.baseUrl}/conversations`, { conversationType: 1, participantIds: [userId] }));
  }

  createGroup(conversationName: string, participantIds: number[]): Observable<ChatConversation> {
    return this.saved(this.http.post<ApiResponse<ChatConversation>>(`${this.baseUrl}/conversations`, { conversationType: 2, conversationName, participantIds }));
  }

  updateGroup(conversationId: string, conversationName: string, participantIds: number[]): Observable<ChatConversation> {
    return this.saved(this.http.put<ApiResponse<ChatConversation>>(`${this.baseUrl}/conversations/${conversationId}`, { conversationName, participantIds }));
  }

  private saved(call: Observable<ApiResponse<ChatConversation>>): Observable<ChatConversation> {
    return call.pipe(map(unwrapData), tap((c) => this.upsert(c)));
  }

  leave(conversationId: string): Observable<void> {
    return this.http
      .post<ApiResponse<unknown>>(`${this.baseUrl}/conversations/${conversationId}/leave`, {})
      .pipe(map(() => this.remove(conversationId)));
  }

  messages(conversationId: string, before?: number): Observable<ChatMessagePage> {
    return this.http
      .get<ApiResponse<ChatMessagePage>>(`${this.baseUrl}/messages/${conversationId}`, { params: queryParams({ before }) })
      .pipe(map(unwrapData));
  }

  /** The same chatId may be sent again after an error: the server keeps one message. */
  send(chatId: string, conversationId: string, text: string | null, files: File[]): Observable<ChatMessage> {
    const form = new FormData();
    form.append('chatId', chatId);
    form.append('conversationId', conversationId);
    if (text) form.append('chatMessage', text);
    for (const f of files) form.append('files', f, f.name);
    return this.http.post<ApiResponse<ChatMessage>>(`${this.baseUrl}/messages`, form).pipe(map(unwrapData));
  }

  markRead(conversationId: string, messageNo: number): Observable<void> {
    return this.http
      .post<ApiResponse<unknown>>(`${this.baseUrl}/conversations/${conversationId}/read`, { messageNo })
      .pipe(map(() => this.onRead({ conversationId, userId: this.userId ?? 0, lastReadMessageNo: messageNo })));
  }

  deleteMessage(chatId: string): Observable<void> {
    return this.http.delete<ApiResponse<unknown>>(`${this.baseUrl}/messages/${chatId}`).pipe(map(() => undefined));
  }

  attachment(id: number): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.baseUrl}/attachments/${id}`, { responseType: 'blob', observe: 'response' });
  }
}

/** True when the JWT is missing or its lifetime is over (unreadable tokens are left to the server). */
export function tokenExpired(token: string | null, now = Date.now()): boolean {
  if (!token) return true;
  try {
    const { exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return typeof exp === 'number' && exp * 1000 <= now + 5000;
  } catch {
    return false;
  }
}
