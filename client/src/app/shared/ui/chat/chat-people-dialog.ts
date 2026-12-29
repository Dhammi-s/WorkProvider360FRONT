/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Chat between agency staff, caregivers and clients (ADR-0014)
   ============================================================================= */

import { Component, DestroyRef, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, Subject, catchError, debounceTime, map, of, startWith, switchMap } from 'rxjs';
import { ChatContact, ChatConversation, chatRoleLabel } from '../../../core/models/chat.model';
import { AuthService } from '../../../core/services/auth.service';
import { ChatService } from '../../../core/services/chat.service';

/** Starts a personal chat, or (office staff) creates / changes a group. */
@Component({
  selector: 'app-chat-people-dialog',
  imports: [FormsModule],
  templateUrl: './chat-people-dialog.html',
})
export class ChatPeopleDialog implements OnInit {
  private readonly chat = inject(ChatService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  /** Office staff may make groups. */
  readonly canGroup = input(false);
  /** The group to change; null starts a new chat. */
  readonly edit = input<ChatConversation | null>(null);

  readonly done = output<ChatConversation>();
  readonly closed = output<void>();

  readonly group = signal(false);
  readonly name = signal('');
  readonly search = signal('');
  readonly people = signal<ChatContact[]>([]);
  readonly loading = signal(true);
  readonly picked = signal<ChatContact[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly roleLabel = chatRoleLabel;

  readonly canSave = computed(() => !this.saving() && this.picked().length > 0 && !!this.name().trim());

  private readonly searches = new Subject<string>();

  ngOnInit(): void {
    const chat = this.edit();
    if (chat) {
      const me = this.auth.user()?.userId;
      this.group.set(true);
      this.name.set(chat.conversationName ?? '');
      this.picked.set(chat.participants.filter((p) => p.userId !== me));
    }
    this.searches
      .pipe(
        debounceTime(250),
        startWith(''),
        switchMap((q) =>
          this.chat.contacts(q).pipe(
            map((people) => ({ people, error: '' })),
            catchError((e: Error) => of({ people: [] as ChatContact[], error: e.message })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((r) => {
        this.people.set(r.people);
        this.error.set(r.error);
        this.loading.set(false);
      });
  }

  onSearch(value: string): void {
    this.search.set(value);
    this.searches.next(value.trim());
  }

  isPicked(p: ChatContact): boolean {
    return this.picked().some((x) => x.userId === p.userId);
  }

  choose(p: ChatContact): void {
    if (this.saving()) return;
    if (this.group()) {
      this.picked.update((list) => (this.isPicked(p) ? list.filter((x) => x.userId !== p.userId) : [...list, p]));
      return;
    }
    this.run(this.chat.openPersonal(p.userId));
  }

  save(): void {
    if (!this.canSave()) return;
    const ids = this.picked().map((p) => p.userId);
    const chat = this.edit();
    this.run(chat ? this.chat.updateGroup(chat.conversationId, this.name().trim(), ids) : this.chat.createGroup(this.name().trim(), ids));
  }

  private run(call: Observable<ChatConversation>): void {
    this.saving.set(true);
    this.error.set('');
    call.subscribe({
      next: (c) => this.done.emit(c),
      error: (e: Error) => {
        this.saving.set(false);
        this.error.set(e.message);
      },
    });
  }
}
