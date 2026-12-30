import { ServerReply } from '@/types/multiplayer';

const REPLY_TIMEOUT_MS = 10000;
const MAX_RETRY_MS = 8000;
// API Gateway closes connections that are quiet for ten minutes.
const HEARTBEAT_MS = 5 * 60 * 1000;

interface GameSocketHandlers {
  onOpen: () => void;
  onClose: () => void;
  onEvent: (event: string, data: unknown) => void;
}

// A WebSocket with request/reply and automatic reconnection. It stays closed
// until connect() is called, so just visiting the site doesn't hold one open.
export class GameSocket {
  private socket: WebSocket | null = null;
  private wanted = false;
  private failures = 0;
  private nextId = 1;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private pending = new Map<number, (reply: ServerReply) => void>();

  constructor(
    private url: string,
    private handlers: GameSocketHandlers
  ) {}

  get isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  connect(): void {
    this.wanted = true;
    if (this.socket) return;
    clearTimeout(this.retryTimer);

    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onopen = () => {
      this.failures = 0;
      this.heartbeat = setInterval(() => void this.request('refresh'), HEARTBEAT_MS);
      this.handlers.onOpen();
    };
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.event) this.handlers.onEvent(message.event, message.data);
      else this.pending.get(message.reply)?.(message.result);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return; // already replaced or closed by us
      this.drop();
      this.handlers.onClose();
      if (!this.wanted) return;
      const delay = Math.min(500 * 2 ** this.failures++, MAX_RETRY_MS);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  close(): void {
    this.wanted = false;
    clearTimeout(this.retryTimer);
    const socket = this.socket;
    this.drop();
    socket?.close();
  }

  // Never queues while offline: replaying old moves later would be wrong.
  request<T extends ServerReply = ServerReply>(event: string, ...args: unknown[]): Promise<T> {
    if (!this.isOpen) {
      return Promise.resolve({ success: false, error: 'Not connected to server' } as T);
    }
    const id = this.nextId++;
    return new Promise((resolve) => {
      const settle = (reply: ServerReply) => {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve(reply as T);
      };
      const timer = setTimeout(
        () => settle({ success: false, error: 'The server did not respond' }),
        REPLY_TIMEOUT_MS
      );
      this.pending.set(id, settle);
      this.socket!.send(JSON.stringify({ id, event, args }));
    });
  }

  private drop(): void {
    this.socket = null;
    clearInterval(this.heartbeat);
    [...this.pending.values()].forEach((settle) =>
      settle({ success: false, error: 'Connection lost' })
    );
  }
}
