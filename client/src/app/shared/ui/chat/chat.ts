/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Chat between agency staff, caregivers and clients (ADR-0014)
   ============================================================================= */

import { DatePipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, HostListener, afterNextRender, computed, inject, Injector, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  CHAT_FILE_TYPES,
  CHAT_MAX_LENGTH,
  ChatAttachment,
  ChatConversation,
  ChatMessage,
  chatFilesError,
  chatPartner,
  chatRoleLabel,
  chatTitle,
  mergeMessages,
} from '../../../core/models/chat.model';
import { AuthService } from '../../../core/services/auth.service';
import { saveFileResponse } from '../../../core/services/billing-http';
import { ChatService } from '../../../core/services/chat.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmDialog } from '../confirm-dialog/confirm-dialog';
import { ChatPeopleDialog } from './chat-people-dialog';

/** Pictures up to this size are shown in the chat; bigger ones are offered as a file. */
const MAX_PREVIEW_BYTES = 3 * 1024 * 1024;
const TYPING_SHOWN_MS = 4000;
const TYPING_SEND_MS = 2500;

/** The chat page, used by the staff dashboard (/dashboard/chat) and the client portal (/portal/chat). */
@Component({
  selector: 'app-chat',
  imports: [DatePipe, FormsModule, ChatPeopleDialog, ConfirmDialog],
  templateUrl: './chat.html',
})
export class Chat {
  readonly chat = inject(ChatService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  readonly me = this.auth.user()?.userId ?? 0;
  readonly isClient = this.auth.roleName() === 'Client';
  readonly canGroup = ['SuperAdmin', 'Admin', 'Manager'].includes(this.auth.roleName() ?? '');
  readonly maxLength = CHAT_MAX_LENGTH;
  readonly accept = CHAT_FILE_TYPES.map((t) => '.' + t).join(',');
  readonly roleLabel = chatRoleLabel;

  readonly loading = signal(!this.chat.loaded());
  readonly loadError = signal('');
  readonly filter = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly messages = signal<ChatMessage[]>([]);
  readonly hasMore = signal(false);
  readonly loadingMessages = signal(false);
  readonly loadingOlder = signal(false);
  readonly messagesError = signal('');
  readonly text = signal('');
  readonly files = signal<File[]>([]);
  readonly typists = signal<ReadonlyMap<number, ReturnType<typeof setTimeout>>>(new Map());
  readonly dialog = signal<'new' | 'edit' | null>(null);
  readonly confirm = signal<{ kind: 'delete'; message: ChatMessage } | { kind: 'leave' } | null>(null);
  readonly membersOpen = signal(false);
  /** Object URLs of loaded pictures by attachment id. */
  readonly pictures = signal<ReadonlyMap<number, string>>(new Map());
  /** New messages arrived while the user was reading older ones. */
  readonly newBelow = signal(false);

  readonly selected = computed(() => this.chat.conversations().find((c) => c.conversationId === this.selectedId()) ?? null);

  readonly list = computed(() => {
    const q = this.filter().trim().toLowerCase();
    const all = this.chat.conversations();
    return q ? all.filter((c) => this.title(c).toLowerCase().includes(q) || c.participants.some((p) => p.userName.toLowerCase().includes(q))) : all;
  });

  readonly typingText = computed(() => {
    const people = this.selected()?.participants.filter((p) => this.typists().has(p.userId)) ?? [];
    if (!people.length) return '';
    return people.length === 1 ? `${people[0].userName} is typing…` : `${people.length} people are typing…`;
  });

  private readonly drafts = new Map<string, string>();
  private readonly loadingPictures = new Set<number>();
  private lastTypingSent = 0;
  private lastMarked = 0;
  /** The user is at the end of the chat: stay there when pictures load or the phone keyboard opens. */
  private pinned = true;

  constructor() {
    this.chat.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      const open = this.selectedId();
      switch (e.type) {
        case 'message':
          if (e.message.conversationId === open) this.receive(e.message);
          break;
        case 'deleted':
          if (e.conversationId === open) this.markDeleted(e.chatId);
          break;
        case 'typing':
          if (e.conversationId === open && e.userId !== this.me) this.showTyping(e.userId);
          break;
        case 'removed':
          if (e.conversationId === open) {
            this.close();
            this.toast.show('You are no longer in this group.', 'info');
          }
          break;
        case 'resync':
          if (open) this.catchUp(open);
          break;
      }
    });

    this.loadList(this.route.snapshot.queryParamMap.get('c'));

    inject(DestroyRef).onDestroy(() => {
      this.chat.openId.set(null);
      this.typists().forEach((t) => clearTimeout(t));
      this.pictures().forEach((url) => URL.revokeObjectURL(url));
    });
  }

  loadList(openId: string | null = null): void {
    this.loadError.set('');
    this.chat.load().subscribe({
      next: (all) => {
        this.loading.set(false);
        if (openId && all.some((c) => c.conversationId === openId)) this.open(openId);
      },
      error: (e: Error) => {
        this.loading.set(false);
        this.loadError.set(e.message);
      },
    });
  }

  // ------------------------------------------------------------------ list helpers

  title(c: ChatConversation): string {
    return chatTitle(c, this.me);
  }

  picture(c: ChatConversation): string | null {
    return chatPartner(c, this.me)?.profileImage ?? null;
  }

  subtitle(c: ChatConversation): string {
    return c.conversationType === 2 ? `${c.participants.length} members` : chatRoleLabel(chatPartner(c, this.me)?.roleId);
  }

  preview(c: ChatConversation): string {
    if (!c.lastMessageOn) return 'No messages yet';
    if (c.lastMessageDeleted) return 'Message deleted';
    const who = c.lastMessageBy === this.me ? 'You: ' : c.conversationType === 2 ? `${c.participants.find((p) => p.userId === c.lastMessageBy)?.userName ?? 'Former member'}: ` : '';
    return who + (c.lastMessage ?? (c.lastMessageFiles === 1 ? '📎 1 file' : `📎 ${c.lastMessageFiles} files`));
  }

  isToday(value: string): boolean {
    return new Date(value).toDateString() === new Date().toDateString();
  }

  // ------------------------------------------------------------------ open chat

  open(conversationId: string): void {
    if (this.selectedId() === conversationId) return;
    this.keepDraft();
    this.selectedId.set(conversationId);
    this.messages.set([]);
    this.hasMore.set(false);
    this.messagesError.set('');
    this.files.set([]);
    this.text.set(this.drafts.get(conversationId) ?? '');
    this.newBelow.set(false);
    this.membersOpen.set(false);
    this.lastMarked = 0;
    this.typists().forEach((t) => clearTimeout(t));
    this.typists.set(new Map());
    this.syncOpen();
    void this.router.navigate([], { relativeTo: this.route, queryParams: { c: conversationId }, replaceUrl: true });
    this.loadMessages(conversationId);
  }

  loadMessages(conversationId: string): void {
    this.loadingMessages.set(true);
    this.messagesError.set('');
    this.chat.messages(conversationId).subscribe({
      next: (page) => {
        if (this.selectedId() !== conversationId) return;
        this.loadingMessages.set(false);
        this.hasMore.set(page.hasMore);
        this.setMessages(mergeMessages(this.messages(), page.messages));
        this.scrollToEnd();
        this.box()?.nativeElement.focus({ preventScroll: true });
        this.markRead();
      },
      error: (e: Error) => {
        if (this.selectedId() !== conversationId) return;
        this.loadingMessages.set(false);
        this.messagesError.set(e.message);
      },
    });
  }

  close(): void {
    this.keepDraft();
    this.selectedId.set(null);
    this.syncOpen();
    this.messages.set([]);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  private keepDraft(): void {
    const id = this.selectedId();
    if (id) this.drafts.set(id, this.text());
  }

  /** After a reconnect: load what was missed; a gap bigger than one page starts the list again. */
  private catchUp(conversationId: string): void {
    this.chat.messages(conversationId).subscribe({
      next: (page) => {
        if (this.selectedId() !== conversationId) return;
        const saved = this.messages().filter((m) => m.messageNo > 0);
        const last = saved.at(-1)?.messageNo ?? 0;
        const gap = page.hasMore && last > 0 && page.messages[0].messageNo > last;
        const stick = this.pinned;
        if (gap || !saved.length) this.hasMore.set(page.hasMore);
        this.setMessages(mergeMessages(gap ? this.messages().filter((m) => !m.messageNo) : this.messages(), page.messages));
        if (stick) this.scrollToEnd();
        this.markRead();
      },
      error: () => {},
    });
  }

  loadOlder(): void {
    const id = this.selectedId();
    const first = this.messages().find((m) => m.messageNo > 0);
    if (!id || !first || !this.hasMore() || this.loadingOlder()) return;
    this.loadingOlder.set(true);
    this.chat.messages(id, first.messageNo).subscribe({
      next: (page) => {
        this.loadingOlder.set(false);
        if (this.selectedId() !== id) return;
        const el = this.scroller()?.nativeElement;
        const fromEnd = el ? el.scrollHeight - el.scrollTop : 0;
        this.hasMore.set(page.hasMore);
        this.setMessages(mergeMessages(this.messages(), page.messages));
        // Keep the message the user was looking at in place.
        this.afterRender(() => el && (el.scrollTop = el.scrollHeight - fromEnd));
      },
      error: (e: Error) => {
        this.loadingOlder.set(false);
        this.toast.error(e.message);
      },
    });
  }

  onScroll(): void {
    const el = this.scroller()?.nativeElement;
    if (!el) return;
    this.pinned = this.atEnd();
    if (el.scrollTop < 60) this.loadOlder();
    if (this.newBelow() && this.pinned) {
      this.newBelow.set(false);
      this.markRead();
    }
  }

  private receive(m: ChatMessage): void {
    const stick = m.sendBy === this.me || this.pinned;
    this.stopTyping(m.sendBy);
    this.setMessages(mergeMessages(this.messages(), [m]));
    if (stick) {
      this.scrollToEnd();
      this.markRead();
    } else this.newBelow.set(true);
  }

  private setMessages(list: ChatMessage[]): void {
    this.messages.set(list);
    for (const m of list) for (const a of m.attachments) if (this.isPicture(a)) this.loadPicture(a);
  }

  private markDeleted(chatId: string): void {
    this.messages.update((list) => list.map((m) => (m.chatId === chatId ? { ...m, isDeleted: true, chatMessage: null, attachments: [] } : m)));
  }

  showDay(i: number): boolean {
    const list = this.messages();
    return i === 0 || new Date(list[i].createdOn).toDateString() !== new Date(list[i - 1].createdOn).toDateString();
  }

  showSender(i: number): boolean {
    const list = this.messages();
    return this.selected()?.conversationType === 2 && list[i].sendBy !== this.me && (this.showDay(i) || list[i - 1].sendBy !== list[i].sendBy);
  }

  /** "Sent", "Seen" or "Seen by 2 of 4" under an own message. */
  receipt(m: ChatMessage): string {
    const others = this.selected()?.participants.filter((p) => p.userId !== this.me) ?? [];
    const seen = others.filter((p) => p.lastReadMessageNo >= m.messageNo).length;
    if (!seen) return 'Sent';
    return others.length === 1 || seen === others.length ? 'Seen' : `Seen by ${seen} of ${others.length}`;
  }

  // ------------------------------------------------------------------ read position

  @HostListener('document:visibilitychange')
  onVisibility(): void {
    this.syncOpen();
    if (this.pinned) this.markRead();
  }

  /** A chat in a hidden browser tab does not count as read. */
  private syncOpen(): void {
    this.chat.openId.set(document.visibilityState === 'visible' ? this.selectedId() : null);
  }

  private markRead(): void {
    const c = this.selected();
    const last = this.messages().filter((m) => m.messageNo > 0).at(-1);
    if (!c || !last || document.visibilityState !== 'visible' || last.messageNo <= this.lastMarked) return;
    const mine = c.participants.find((p) => p.userId === this.me)?.lastReadMessageNo ?? 0;
    if (last.messageNo <= mine && c.unreadCount === 0) return;
    this.lastMarked = last.messageNo;
    this.chat.markRead(c.conversationId, last.messageNo).subscribe({ error: () => (this.lastMarked = 0) });
  }

  // ------------------------------------------------------------------ writing

  onInput(value: string): void {
    this.text.set(value);
    const id = this.selectedId();
    if (id && value.trim() && Date.now() - this.lastTypingSent > TYPING_SEND_MS) {
      this.lastTypingSent = Date.now();
      this.chat.typing(id);
    }
  }

  onEnter(event: Event): void {
    const e = event as KeyboardEvent;
    if (e.shiftKey || e.isComposing) return;
    e.preventDefault();
    this.send();
  }

  addFiles(event: Event): void {
    const el = event.target as HTMLInputElement;
    const next = [...this.files(), ...Array.from(el.files ?? [])];
    el.value = '';
    const error = chatFilesError(next);
    if (error) this.toast.error(error);
    else this.files.set(next);
  }

  removeFile(file: File): void {
    this.files.update((list) => list.filter((f) => f !== file));
  }

  send(): void {
    const c = this.selected();
    const text = this.text().trim();
    const files = this.files();
    if (!c?.canSend || (!text && !files.length)) return;
    const message: ChatMessage = {
      chatId: newId(),
      conversationId: c.conversationId,
      messageNo: 0,
      sendBy: this.me,
      senderName: this.auth.user()?.fullName ?? null,
      senderRoleId: this.auth.user()?.roleId ?? null,
      senderProfileImage: null,
      chatMessage: text || null,
      createdOn: new Date().toISOString(),
      isDeleted: false,
      attachments: [],
      state: 'sending',
      files,
    };
    this.text.set('');
    this.files.set([]);
    this.drafts.delete(c.conversationId);
    this.lastTypingSent = 0;
    this.setMessages(mergeMessages(this.messages(), [message]));
    this.scrollToEnd();
    this.deliver(message);
  }

  retry(m: ChatMessage): void {
    const again: ChatMessage = { ...m, state: 'sending' };
    this.setMessages(mergeMessages(this.messages(), [again]));
    this.deliver(again);
  }

  discard(m: ChatMessage): void {
    this.messages.update((list) => list.filter((x) => x.chatId !== m.chatId));
  }

  private deliver(m: ChatMessage): void {
    this.chat.send(m.chatId, m.conversationId, m.chatMessage, m.files ?? []).subscribe({
      next: (saved) => {
        if (this.selectedId() === m.conversationId) this.setMessages(mergeMessages(this.messages(), [saved]));
      },
      error: (e: Error & { status?: number }) => {
        this.toast.error(!e.status || e.status >= 500 ? 'The message was not sent. Check your connection and try again.' : e.message);
        if (this.selectedId() !== m.conversationId) return;
        // The live copy may have arrived although the answer was lost.
        this.messages.update((list) => list.map((x) => (x.chatId === m.chatId && !x.messageNo ? { ...x, state: 'failed' as const } : x)));
      },
    });
  }

  // ------------------------------------------------------------------ groups, deleting

  opened(c: ChatConversation): void {
    this.dialog.set(null);
    this.filter.set('');
    this.open(c.conversationId);
  }

  confirmed(): void {
    const c = this.confirm();
    const id = this.selectedId();
    this.confirm.set(null);
    if (!c || !id) return;
    if (c.kind === 'leave') {
      this.chat.leave(id).subscribe({ error: (e: Error) => this.toast.error(e.message) });
      return;
    }
    this.chat.deleteMessage(c.message.chatId).subscribe({
      next: () => this.markDeleted(c.message.chatId),
      error: (e: Error) => this.toast.error(e.message),
    });
  }

  // ------------------------------------------------------------------ files

  isPicture(a: ChatAttachment): boolean {
    return a.attachmentType.startsWith('image/') && a.fileSize <= MAX_PREVIEW_BYTES;
  }

  private loadPicture(a: ChatAttachment): void {
    if (this.pictures().has(a.id) || this.loadingPictures.has(a.id)) return;
    this.loadingPictures.add(a.id);
    this.chat.attachment(a.id).subscribe({
      next: (res) => {
        this.pictures.update((m) => new Map(m).set(a.id, URL.createObjectURL(res.body as Blob)));
      },
      error: () => this.loadingPictures.delete(a.id),
    });
  }

  download(a: ChatAttachment): void {
    this.chat.attachment(a.id).subscribe({
      next: (res) => saveFileResponse(res, a.fileName),
      error: () => this.toast.error('The file could not be downloaded.'),
    });
  }

  size(bytes: number): string {
    return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  // ------------------------------------------------------------------ typing, scrolling

  private showTyping(userId: number): void {
    clearTimeout(this.typists().get(userId));
    const timer = setTimeout(() => this.stopTyping(userId), TYPING_SHOWN_MS);
    this.typists.update((m) => new Map(m).set(userId, timer));
  }

  private stopTyping(userId: number): void {
    if (!this.typists().has(userId)) return;
    clearTimeout(this.typists().get(userId));
    this.typists.update((m) => {
      const next = new Map(m);
      next.delete(userId);
      return next;
    });
  }

  private atEnd(): boolean {
    const el = this.scroller()?.nativeElement;
    return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  /** A picture got its real height, or the window changed. */
  @HostListener('window:resize')
  keepEnd(): void {
    if (this.pinned) this.scrollToEnd();
  }

  scrollToEnd(): void {
    this.pinned = true;
    this.newBelow.set(false);
    this.afterRender(() => {
      const el = this.scroller()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }

  private afterRender(work: () => void): void {
    afterNextRender(work, { injector: this.injector });
  }
}

/** Random message id; crypto.randomUUID needs https, so plain http (local tests) gets a fallback. */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
