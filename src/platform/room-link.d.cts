export type Wire = {
  readonly fast?: boolean;
  send: (s: string) => void;
  close: () => void;
  bind: (onData: (s: string) => void, onLost: () => void) => void;
};
export type Matcher = { start: () => void; stop: () => void };
export function key(n?: number): string;
export function roomCode(directOnly?: boolean): string;
export function seed(): number;
export function description(s: unknown, type: 'offer' | 'answer'): boolean;
export function signal(o: {
  game: 'tower' | 'goose' | 'north';
  host: boolean;
  code: string;
  cap?: number;
  registered?: (code: string) => void;
  channel: (wire: Wire) => void;
  failed: (reason: string) => void;
  progress?: (text: string) => void;
  mode?: (kind: 'server' | 'direct') => void;
  recovery?: (down: boolean) => void;
}): Matcher;
export function wechat(): boolean;
export function present(code: string): void;
export function invitation(): string;
export function consume(): void;
export const NO_SERVICE: string;
export const NO_ROOM: string;
