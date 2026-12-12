import { randomUUID } from './crypto.ts';
import type { ChatMessage } from '../src/shared/types.ts';

const MAX_CHAT_HISTORY = 100;
const MAX_MESSAGE_LENGTH = 300;
const RATE_WINDOW_MS = 6000;
const RATE_MAX_MESSAGES = 5;

const PROFANITY_LIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'slut',
  'whore',
  'faggot',
  'nigger',
  'retard',
];

const PROFANITY_REGEX = new RegExp(`\\b(${PROFANITY_LIST.join('|')})\\b`, 'gi');

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function filterProfanity(text: string): string {
  return text.replace(PROFANITY_REGEX, (match) => '*'.repeat(match.length));
}

export class RoomChatManager {
  private messages: ChatMessage[] = [];
  private rateMap = new Map<string, number[]>();

  getHistory(): ChatMessage[] {
    return this.messages;
  }

  addSystemMessage(text: string): ChatMessage {
    const msg: ChatMessage = {
      id: randomUUID(),
      playerId: null,
      senderName: 'System',
      senderColor: '#94A3B8',
      text: text.slice(0, MAX_MESSAGE_LENGTH),
      timestamp: Date.now(),
      type: 'system',
    };
    this.push(msg);
    return msg;
  }

  addPlayerMessage(
    playerId: string,
    senderName: string,
    senderColor: string,
    rawText: string
  ): { ok: true; message: ChatMessage } | { ok: false; error: string } {
    const trimmed = String(rawText ?? '').trim();
    if (!trimmed) {
      return { ok: false, error: 'Message cannot be empty.' };
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      return { ok: false, error: `Message exceeds ${MAX_MESSAGE_LENGTH} characters.` };
    }

    // Rate limiting check
    const now = Date.now();
    const recent = (this.rateMap.get(playerId) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX_MESSAGES) {
      return { ok: false, error: 'You are sending messages too fast. Wait a moment.' };
    }
    recent.push(now);
    this.rateMap.set(playerId, recent);

    const cleaned = filterProfanity(trimmed);
    const msg: ChatMessage = {
      id: randomUUID(),
      playerId,
      senderName: senderName.slice(0, 24),
      senderColor,
      text: cleaned,
      timestamp: now,
      type: 'chat',
    };
    this.push(msg);
    return { ok: true, message: msg };
  }

  private push(msg: ChatMessage): void {
    this.messages.push(msg);
    if (this.messages.length > MAX_CHAT_HISTORY) {
      this.messages.splice(0, this.messages.length - MAX_CHAT_HISTORY);
    }
  }
}
