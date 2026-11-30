import Peer, { DataConnection, MediaConnection } from 'peerjs';
import { ChatMessage, NetMessage, WorldSyncPayload } from './types';

export const MAX_PLAYERS = 6;
const ROOM_PREFIX = 'fnaf3d-ns-';

export type NetworkRole = 'none' | 'host' | 'client';

export interface NetworkCallbacks {
  onStatusChange: (status: string, isError?: boolean) => void;
  onRoomReady: (roomCode: string, peerId: string, role: NetworkRole) => void;
  onMessage: (fromPeerId: string, msg: NetMessage) => void;
  onPeerDisconnected: (peerId: string) => void;
  onVoiceStateChange: (active: boolean, error?: string) => void;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

const PEER_ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export class PeerNetworkManager {
  public role: NetworkRole = 'none';
  public peerId = '';
  public roomCode = '';
  public voiceActive = false;

  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private clientConns = new Map<string, DataConnection>();
  private knownPeerIds = new Set<string>();
  private mediaCalls = new Map<string, MediaConnection>();
  private sentLocalStreamTo = new Set<string>();
  private remoteAudios = new Map<string, HTMLAudioElement>();
  private localStream: MediaStream | null = null;
  private joinTimeoutId: number | null = null;
  private callbacks: NetworkCallbacks;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  public getConnectedPeerIds(): string[] {
    const ids = new Set<string>();
    if (this.role === 'host') {
      this.clientConns.forEach((conn, id) => {
        if (conn.open) ids.add(id);
      });
    } else if (this.role === 'client' && this.hostConn?.open) {
      ids.add(this.hostConn.peer);
    }
    this.knownPeerIds.forEach((id) => {
      if (id && id !== this.peerId && id !== 'host-local') {
        ids.add(id);
      }
    });
    return Array.from(ids);
  }

  // Full-mesh voice sync: ensures every client can hear and speak with every other client, not just the Host!
  public syncVoicePeers(allPlayerIds: string[]): void {
    const nextSet = new Set<string>();
    for (let i = 0; i < allPlayerIds.length; i++) {
      const id = allPlayerIds[i];
      if (id && id !== this.peerId && id !== 'host-local') {
        nextSet.add(id);
      }
    }

    // Cleanup audio for peers who left the room
    this.knownPeerIds.forEach((oldId) => {
      if (!nextSet.has(oldId)) {
        this.cleanupPeerAudio(oldId);
      }
    });
    this.knownPeerIds = nextSet;

    if (this.voiceActive && this.peer && this.localStream) {
      this.callAllConnectedPeers();
    }
  }

  public startSoloLocal(): void {
    this.disconnect(true);
    this.role = 'host';
    this.roomCode = 'LOCAL';
    this.peerId = 'host-local';
    this.callbacks.onRoomReady(this.roomCode, this.peerId, 'host');
    this.callbacks.onStatusChange('Modo Solo ativo');
  }

  public createHostRoom(preferredCode?: string): void {
    this.disconnect(true);
    const code = (preferredCode || generateRoomCode()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const fullId = `${ROOM_PREFIX}${code}`;
    this.role = 'host';
    this.roomCode = code;
    this.callbacks.onStatusChange('Abrindo sala WebRTC (PeerJS)...');

    try {
      const peer = new Peer(fullId, { debug: 0, config: PEER_ICE_CONFIG });
      this.peer = peer;

      peer.on('open', (id) => {
        this.peerId = id;
        this.callbacks.onRoomReady(code, id, 'host');
        this.callbacks.onStatusChange(`Sala ${code} ativa — aguardando jogadores (até ${MAX_PLAYERS})`);
      });

      peer.on('connection', (conn) => {
        if (this.clientConns.size >= MAX_PLAYERS - 1) {
          conn.on('open', () => {
            conn.send({
              type: 'join_rejected',
              reason: `Sala cheia (máximo ${MAX_PLAYERS} jogadores).`,
            } as NetMessage);
            setTimeout(() => conn.close(), 200);
          });
          return;
        }

        this.clientConns.set(conn.peer, conn);

        conn.on('open', () => {
          if (this.voiceActive) {
            this.callAllConnectedPeers();
          }
        });

        conn.on('data', (raw) => {
          const msg = raw as NetMessage;
          if (msg && typeof msg === 'object' && 'type' in msg) {
            this.callbacks.onMessage(conn.peer, msg);
          }
        });

        conn.on('close', () => {
          this.clientConns.delete(conn.peer);
          this.cleanupPeerAudio(conn.peer);
          this.callbacks.onPeerDisconnected(conn.peer);
        });

        conn.on('error', () => {
          this.clientConns.delete(conn.peer);
          this.cleanupPeerAudio(conn.peer);
          this.callbacks.onPeerDisconnected(conn.peer);
        });
      });

      this.attachVoiceListener(peer);

      peer.on('error', (err) => {
        const msg = err?.type === 'unavailable-id'
          ? 'Código de sala em uso. Tente gerar outro código.'
          : 'Erro de rede P2P. Você ainda pode iniciar em Modo Solo.';
        this.callbacks.onStatusChange(msg, true);
      });
    } catch {
      this.callbacks.onStatusChange('Falha ao inicializar PeerJS. Use o Modo Solo.', true);
    }
  }

  public joinRoom(roomCodeInput: string, playerName: string, playerColor: string): void {
    this.disconnect(true);
    const code = roomCodeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      this.callbacks.onStatusChange('Digite um código de sala válido.', true);
      return;
    }

    this.role = 'client';
    this.roomCode = code;
    const hostPeerId = `${ROOM_PREFIX}${code}`;
    this.callbacks.onStatusChange(`Conectando à sala ${code}...`);

    try {
      const peer = new Peer({ debug: 0, config: PEER_ICE_CONFIG });
      this.peer = peer;

      this.joinTimeoutId = window.setTimeout(() => {
        if (this.role === 'client' && !this.hostConn?.open) {
          this.callbacks.onStatusChange(
            `Tempo esgotado ao conectar à sala "${code}". Verifique o código ou a conexão do Host.`,
            true
          );
          this.disconnect(true);
        }
      }, 12000);

      peer.on('open', (myId) => {
        this.peerId = myId;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          if (this.joinTimeoutId !== null) {
            clearTimeout(this.joinTimeoutId);
            this.joinTimeoutId = null;
          }
          this.callbacks.onRoomReady(code, myId, 'client');
          this.callbacks.onStatusChange(`Conectado à sala ${code}`);
          conn.send({
            type: 'join_request',
            name: playerName,
            color: playerColor,
          } as NetMessage);
          // If the player enabled Voice Chat on the Start Screen, connect audio immediately!
          if (this.voiceActive) {
            this.callAllConnectedPeers();
          }
        });

        conn.on('data', (raw) => {
          const msg = raw as NetMessage;
          if (msg && typeof msg === 'object' && 'type' in msg) {
            this.callbacks.onMessage(hostPeerId, msg);
          }
        });

        conn.on('close', () => {
          if (this.joinTimeoutId !== null) {
            clearTimeout(this.joinTimeoutId);
            this.joinTimeoutId = null;
          }
          this.callbacks.onStatusChange('Conexão com o Host encerrada.', true);
          this.callbacks.onPeerDisconnected(hostPeerId);
        });

        conn.on('error', () => {
          if (this.joinTimeoutId !== null) {
            clearTimeout(this.joinTimeoutId);
            this.joinTimeoutId = null;
          }
          this.callbacks.onStatusChange('Erro na conexão com o Host.', true);
        });
      });

      this.attachVoiceListener(peer);

      peer.on('error', (err) => {
        if (this.joinTimeoutId !== null) {
          clearTimeout(this.joinTimeoutId);
          this.joinTimeoutId = null;
        }
        const msg =
          err?.type === 'peer-unavailable'
            ? `Sala "${code}" não encontrada. Verifique o código com o Host.`
            : 'Não foi possível conectar via PeerJS.';
        this.callbacks.onStatusChange(msg, true);
      });
    } catch {
      this.callbacks.onStatusChange('Erro ao iniciar cliente PeerJS.', true);
    }
  }

  public sendToHost(msg: NetMessage): void {
    if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send(msg);
    }
  }

  public sendToPeer(peerId: string, msg: NetMessage): void {
    const conn = this.clientConns.get(peerId);
    if (conn?.open) {
      conn.send(msg);
    }
  }

  public broadcast(msg: NetMessage, excludePeerId?: string): void {
    if (this.role === 'host') {
      this.clientConns.forEach((conn, id) => {
        if (id !== excludePeerId && conn.open) {
          conn.send(msg);
        }
      });
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send(msg);
    }
  }

  public broadcastWorldState(world: WorldSyncPayload): void {
    if (this.role !== 'host') return;
    const msg: NetMessage = { type: 'world_state', world };
    this.clientConns.forEach((conn) => {
      if (conn.open) {
        conn.send(msg);
      }
    });
  }

  public sendChat(message: ChatMessage): void {
    const msg: NetMessage = { type: 'chat', message };
    this.broadcast(msg);
  }

  // Optional WebRTC Voice Chat (Muted by default, toggled via button or V key)
  public async toggleVoice(): Promise<boolean> {
    if (!this.voiceActive) {
      try {
        if (!this.localStream) {
          if (!navigator.mediaDevices?.getUserMedia) {
            this.callbacks.onVoiceStateChange(false, 'Microfone indisponível neste navegador.');
            return false;
          }
          this.localStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false,
          });
        }
        this.localStream.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        this.voiceActive = true;
        this.callAllConnectedPeers();
        this.callbacks.onVoiceStateChange(true);
        return true;
      } catch {
        this.voiceActive = false;
        this.callbacks.onVoiceStateChange(false, 'Permissão de microfone negada.');
        return false;
      }
    } else {
      if (this.localStream) {
        this.localStream.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
      }
      this.voiceActive = false;
      this.callbacks.onVoiceStateChange(false);
      return false;
    }
  }

  private callAllConnectedPeers(): void {
    if (!this.peer || !this.localStream || this.peer.destroyed) return;
    const targets = this.getConnectedPeerIds();
    for (const remoteId of targets) {
      if (!remoteId || remoteId === this.peerId) continue;
      // Only skip if we already have an active call AND actually sent our local mic stream to this peer!
      const hasCall = this.mediaCalls.has(remoteId);
      const alreadySent = this.sentLocalStreamTo.has(remoteId);
      if (hasCall && alreadySent) continue;
      try {
        const isUpgrade = hasCall && !alreadySent;
        const call = this.peer.call(remoteId, this.localStream, {
          metadata: { upgrade: isUpgrade },
        });
        if (call) {
          this.sentLocalStreamTo.add(remoteId);
          this.registerMediaCall(remoteId, call);
        }
      } catch {
        // Ignore single peer media error
      }
    }
  }

  private attachVoiceListener(peer: Peer): void {
    peer.on('call', (call) => {
      const remoteId = call.peer;
      const existing = this.mediaCalls.get(remoteId);
      const isUpgrade = Boolean(
        (call.metadata as { upgrade?: boolean } | undefined)?.upgrade
      );
      // Deterministic WebRTC glare tie-breaker: if both peers simultaneously called with audio,
      // keep the call initiated by the lexicographically smaller peerId (unless remote is upgrading from listen-only)!
      if (
        !isUpgrade &&
        existing &&
        this.sentLocalStreamTo.has(remoteId) &&
        remoteId > this.peerId
      ) {
        try {
          call.close();
        } catch {
          // ignore
        }
        return;
      }

      // Answer incoming voice call even if local player is muted (pass localStream if available so toggling voice unmutes instantly!)
      if (this.localStream) {
        call.answer(this.localStream);
        this.sentLocalStreamTo.add(remoteId);
      } else {
        call.answer();
      }
      this.registerMediaCall(remoteId, call);
    });
  }

  private registerMediaCall(remotePeerId: string, call: MediaConnection): void {
    const existing = this.mediaCalls.get(remotePeerId);
    this.mediaCalls.set(remotePeerId, call);
    if (existing && existing !== call) {
      try {
        existing.close();
      } catch {
        // ignore
      }
    }
    call.on('stream', (remoteStream) => {
      let audioEl = this.remoteAudios.get(remotePeerId);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.style.display = 'none';
        document.body.appendChild(audioEl);
        this.remoteAudios.set(remotePeerId, audioEl);
      }
      audioEl.srcObject = remoteStream;
      audioEl.play().catch(() => {});
    });
    call.on('close', () => {
      if (this.mediaCalls.get(remotePeerId) === call) {
        this.cleanupPeerAudio(remotePeerId);
      }
    });
    call.on('error', () => {
      if (this.mediaCalls.get(remotePeerId) === call) {
        this.cleanupPeerAudio(remotePeerId);
      }
    });
  }

  private cleanupPeerAudio(remotePeerId: string): void {
    const call = this.mediaCalls.get(remotePeerId);
    this.mediaCalls.delete(remotePeerId);
    this.sentLocalStreamTo.delete(remotePeerId);
    if (call) {
      try {
        call.close();
      } catch {
        // ignore
      }
    }
    const audio = this.remoteAudios.get(remotePeerId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.remoteAudios.delete(remotePeerId);
    }
  }

  public disconnect(preserveVoice = false): void {
    if (this.joinTimeoutId !== null) {
      clearTimeout(this.joinTimeoutId);
      this.joinTimeoutId = null;
    }
    this.clientConns.forEach((c) => {
      try {
        c.close();
      } catch {
        // ignore
      }
    });
    this.clientConns.clear();
    this.knownPeerIds.clear();
    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }
    Array.from(this.mediaCalls.keys()).forEach((id) => this.cleanupPeerAudio(id));
    this.sentLocalStreamTo.clear();
    if (!preserveVoice) {
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      this.voiceActive = false;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    this.role = 'none';
    this.peerId = '';
    this.roomCode = '';
  }
}
