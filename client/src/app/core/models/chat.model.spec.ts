/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Chat between agency staff, caregivers and clients (ADR-0014)
   ============================================================================= */

import { ChatConversation, ChatMessage, chatFilesError, chatPartner, chatRoleLabel, chatTitle, mergeMessages } from './chat.model';

const msg = (chatId: string, messageNo: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  chatId, messageNo, conversationId: 'c', sendBy: 1, senderName: 'A', senderRoleId: 4, senderProfileImage: null,
  chatMessage: chatId, createdOn: '2026-12-29T09:00:00Z', isDeleted: false, attachments: [], ...extra,
});
const person = (userId: number, userName: string) => ({ userId, userName, roleId: 4, profileImage: null, lastReadMessageNo: 0 });

describe('chat model', () => {
  it('merges live, loaded and unsent messages without duplicates, in order', () => {
    const sending = msg('x', 0, { state: 'sending' });
    let list = mergeMessages([msg('b', 2), sending], [msg('a', 1), msg('c', 3)]);
    expect(list.map((m) => m.chatId)).toEqual(['a', 'b', 'c', 'x']);
    // The saved copy (from the answer and from the hub) replaces the unsent one.
    list = mergeMessages(mergeMessages(list, [msg('x', 4)]), [msg('x', 4)]);
    expect(list.map((m) => m.chatId)).toEqual(['a', 'b', 'c', 'x']);
    expect(list[3].state).toBeUndefined();
  });

  it('keeps unsent messages in the order they were written', () => {
    const list = mergeMessages([], [msg('one', 0), msg('two', 0)]);
    expect(list.map((m) => m.chatId)).toEqual(['one', 'two']);
  });

  it('names a personal chat after the other person and a group after its name', () => {
    const chat = { conversationType: 1, conversationName: null, participants: [person(1, 'Me'), person(2, 'Mary')] } as unknown as ChatConversation;
    expect(chatTitle(chat, 1)).toBe('Mary');
    expect(chatTitle(chat, 2)).toBe('Me');
    const group = { ...chat, conversationType: 2 as const, conversationName: 'Team' };
    expect(chatTitle(group, 1)).toBe('Team');
    expect(chatPartner(group, 1)).toBeUndefined();
  });

  it('checks files like the server', () => {
    expect(chatFilesError([{ name: 'a.PNG', size: 5 }])).toBeNull();
    expect(chatFilesError([{ name: 'a.exe', size: 5 }])).toContain('not an allowed');
    expect(chatFilesError([{ name: 'pdf', size: 5 }])).toContain('not an allowed');
    expect(chatFilesError([{ name: 'a.pdf', size: 0 }])).toContain('empty');
    expect(chatFilesError([{ name: 'a.pdf', size: 11 * 1024 * 1024 }])).toContain('10 MB');
    expect(chatFilesError(Array(3).fill({ name: 'a.pdf', size: 8 * 1024 * 1024 }))).toContain('20 MB');
    expect(chatFilesError(Array(6).fill({ name: 'a.pdf', size: 1 }))).toContain('at most 5');
  });

  it('calls the User role a caregiver', () => expect(chatRoleLabel(4)).toBe('Caregiver'));
});
