import * as Y from 'yjs';
import * as sync from 'y-protocols/sync';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import type { Role, User } from './api';

export type LiveState = { connection: 'connecting' | 'connected' | 'reconnecting' | 'denied';
  save: 'loading' | 'saving' | 'saved' | 'save-failed' | 'unsaved'; synced: boolean; role: Role; message?: string; revision: number };
export type Participant = { id: string; name: string; color: string };
const REASONS: Record<string, string> = {
  'access-revoked': 'Your access was removed or your session expired. Pending edits were not sent.',
  'session-expired': 'Your session ended. Sign in again to continue.',
  'room-deleted': 'The owner deleted this room.',
  'write-denied': 'You have viewing access. Editing updates were rejected.',
  'document-too-large': 'The document reached its 100 KB text or 2 MB shared-state limit. Reload to restore the accepted version.',
  'invalid-document': 'The document update was rejected.',
  'rate-limited': 'The connection sent too many updates. Reload after a short pause.',
  'invalid-message': 'The server rejected an invalid collaboration message.',
};

// Yjs wire protocol plus application messages for durable save acknowledgements.
export class CollaborationProvider {
  awareness: Awareness;
  state: LiveState;
  socket?: WebSocket;
  sequence = 0;
  acknowledged = -1;
  stopped = false;
  blocked = false;
  retry?: ReturnType<typeof setTimeout>;
  listeners = new Set<() => void>();
  constructor(public doc: Y.Doc, public roomId: string, public documentId: string, user: User, role: Role,
    public onControl: (message: Record<string, any>) => void) {
    this.state = { connection: 'connecting', save: 'loading', synced: false, role, revision: 0 };
    this.awareness = new Awareness(doc);
    this.awareness.setLocalStateField('user', { id: user.id, name: user.name, color: '#9c8cff' });
    doc.on('update', this.onUpdate);
    this.awareness.on('update', this.onAwareness);
    window.addEventListener('offline', this.onOffline);
    window.addEventListener('online', this.onOnline);
    this.connect();
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  emit() { this.listeners.forEach((listener) => listener()); }
  setState(value: Partial<LiveState>) { this.state = { ...this.state, ...value }; this.emit(); }
  getSnapshot = () => this.state;
  sendPacket(kind: number, writer: (e: encoding.Encoder) => void) {
    if (this.socket?.readyState !== WebSocket.OPEN || this.blocked) return;
    const encoder = encoding.createEncoder(); encoding.writeVarUint(encoder, kind); writer(encoder);
    this.socket.send(encoding.toUint8Array(encoder));
  }
  checkpoint() {
    if (this.socket?.readyState === WebSocket.OPEN && !this.blocked) {
      this.socket.send(JSON.stringify({ type: 'checkpoint', sequence: this.sequence }));
    }
  }
  onUpdate = (update: Uint8Array, source: unknown) => {
    if (source === this) return;
    this.sequence++;
    this.setState({ save: this.state.connection === 'connected' ? 'saving' : 'unsaved' });
    if (this.state.role !== 'viewer') {
      this.sendPacket(0, (e) => sync.writeUpdate(e, update)); this.checkpoint();
    }
  };
  onAwareness = ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, source: unknown) => {
    this.emit();
    if (source === this || ![...added, ...updated, ...removed].includes(this.doc.clientID)) return;
    this.sendPacket(1, (e) => encoding.writeVarUint8Array(e, encodeAwarenessUpdate(this.awareness, [this.doc.clientID])));
  };
  onOffline = () => {
    if (this.stopped || this.blocked) return;
    this.setState({ connection: 'reconnecting', save: 'unsaved' });
    this.socket?.close();
  };
  onOnline = () => {
    clearTimeout(this.retry);
    if (this.socket?.readyState !== WebSocket.OPEN && this.socket?.readyState !== WebSocket.CONNECTING) this.connect();
  };
  connect() {
    if (this.stopped || this.blocked) return;
    if (!navigator.onLine) { this.setState({ connection: 'reconnecting', save: 'unsaved' }); return; }
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.socket = new WebSocket(`${protocol}//${location.host}/collaboration/${this.roomId}/${this.documentId}`);
    this.socket.binaryType = 'arraybuffer';
    this.socket.onopen = () => {
      this.setState({ connection: 'connected', save: 'saving' });
      this.sendPacket(0, (e) => sync.writeSyncStep1(e, this.doc));
      this.sendPacket(1, (e) => encoding.writeVarUint8Array(e, encodeAwarenessUpdate(this.awareness, [this.doc.clientID])));
    };
    this.socket.onmessage = ({ data }) => {
      try {
        if (typeof data === 'string') {
          const message = JSON.parse(data);
          if (message.type === 'ready') {
            if (this.state.synced && this.state.role !== 'viewer' && message.role === 'viewer') {
              this.blocked = true; this.onControl({ type: 'role-changed' }); return;
            }
            this.setState({ role: message.role, revision: message.revision });
          } else if (message.type === 'saving') this.setState({ save: 'saving' });
          else if (message.type === 'save-failed') this.setState({ save: 'save-failed' });
          else if (message.type === 'persisted') {
            this.setState({ revision: message.revision }); this.checkpoint();
          } else if (message.type === 'saved') {
            this.acknowledged = Math.max(this.acknowledged, message.sequence);
            this.setState({ save: this.acknowledged >= this.sequence ? 'saved' : 'saving', revision: message.revision });
          } else if (message.type === 'room-renamed') this.onControl(message);
          else if (message.type === 'role-changed') {
            this.blocked = true; this.onControl(message);
          } else if (REASONS[message.type]) {
            this.blocked = true; this.setState({ connection: 'denied', save: 'unsaved', message: REASONS[message.type] });
          }
          return;
        }
        const decoder = decoding.createDecoder(new Uint8Array(data));
        const kind = decoding.readVarUint(decoder);
        if (kind === 1) return applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(decoder), this);
        if (kind !== 0) return;
        const encoder = encoding.createEncoder(); encoding.writeVarUint(encoder, 0);
        const subtype = sync.readSyncMessage(decoder, encoder, this.doc, this);
        if (encoding.length(encoder) > 1 && this.state.role !== 'viewer') {
          this.socket?.send(encoding.toUint8Array(encoder)); this.sequence++; this.checkpoint();
        }
        if (subtype === sync.messageYjsSyncStep2) {
          this.setState({ synced: true }); this.checkpoint();
        }
      } catch {
        this.blocked = true; this.setState({ connection: 'denied', message: 'Could not read a collaboration update. Reload this room.' });
        this.socket?.close();
      }
    };
    this.socket.onclose = () => {
      removeAwarenessStates(this.awareness, [...this.awareness.getStates().keys()].filter((id) => id !== this.doc.clientID), this);
      if (this.stopped || this.blocked) return;
      this.setState({ connection: 'reconnecting', save: 'unsaved' });
      // REST gives a useful access error when a WebSocket handshake is denied.
      fetch(`/api/rooms/${this.roomId}`).then((response) => {
        if (response.status === 401 || response.status === 404) {
          this.blocked = true; this.setState({ connection: 'denied', message: REASONS['access-revoked'] });
        }
      }).catch(() => {});
      this.retry = setTimeout(() => this.connect(), 1500);
    };
  }
  participants(): Participant[] {
    const unique = new Map<string, Participant>();
    for (const entry of this.awareness.getStates().values()) if (entry.user?.id) unique.set(entry.user.id, entry.user);
    return [...unique.values()];
  }
  destroy() {
    this.stopped = true; clearTimeout(this.retry);
    window.removeEventListener('offline', this.onOffline); window.removeEventListener('online', this.onOnline);
    this.awareness.setLocalState(null); this.awareness.destroy();
    this.doc.off('update', this.onUpdate); this.socket?.close(); this.listeners.clear();
  }
}
