import { useCallback, useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/GameEngine';
import { NetworkRole, PeerNetworkManager } from './game/network';
import { audioEngine } from './game/audio';
import { PLAYER_SPAWN_POINTS } from './game/mapData';
import {
  CameraId,
  ChatMessage,
  HudSnapshot,
  LobbyPlayerInfo,
  NetMessage,
  PlayerSyncState,
} from './game/types';
import { LobbyScreen } from './components/LobbyScreen';
import { GameHUD } from './components/GameHUD';
import { CameraMonitor } from './components/CameraMonitor';
import { EndScreen } from './components/EndScreen';

const PLAYER_COLORS = ['#f59e0b', '#38bdf8', '#22c55e', '#e879f9', '#fb7185', '#a78bfa'];

const INITIAL_HUD: HudSnapshot = {
  flashlightOn: true,
  flashlightBattery: 100,
  stamina: 100,
  office: {
    westDoorClosed: false,
    eastDoorClosed: false,
    westLightOn: false,
    eastLightOn: false,
    power: 100,
    powerOut: false,
    lightsOut: false,
    usageLevel: 1,
    hour: 0,
    nightTimeSeconds: 0,
    nightDurationSeconds: 360,
    nightNumber: 1,
    goldenFreddyActive: false,
  },
  currentRoomName: 'Escritório de Segurança',
  inOffice: true,
  interactionPrompt: null,
  noticeMessage: null,
  pointerLocked: false,
  paused: false,
  cameraOpen: false,
  activeCamera: 'CAM_1A',
  playersCount: 1,
  aliveCount: 1,
  spectatingName: null,
  jumpscareBy: null,
  chasedBy: null,
  phase: 'lobby',
  powerOutStage: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const netRef = useRef<PeerNetworkManager | null>(null);

  const [playerName, setPlayerName] = useState('Mike');
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;

  const [nightNumber, setNightNumber] = useState(1);
  const [networkRole, setNetworkRole] = useState<NetworkRole>('none');
  const [roomCode, setRoomCode] = useState('');
  const [networkStatus, setNetworkStatus] = useState('');
  const [networkError, setNetworkError] = useState(false);
  const [connectedPlayers, setConnectedPlayers] = useState<LobbyPlayerInfo[]>([]);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [mouseSensitivity, setMouseSensitivity] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('fnaf3d_mouse_sens');
      const parsed = saved ? parseFloat(saved) : NaN;
      return Number.isFinite(parsed) && parsed >= 0.4 && parsed <= 6.0 ? parsed : 2.6;
    } catch {
      return 2.6;
    }
  });
  const mouseSensitivityRef = useRef(mouseSensitivity);
  mouseSensitivityRef.current = mouseSensitivity;

  const handleMouseSensitivityChange = useCallback((val: number) => {
    const clamped = Math.max(0.4, Math.min(6.0, Number(val.toFixed(1))));
    setMouseSensitivity(clamped);
    engineRef.current?.setMouseSensitivity(clamped);
    try {
      localStorage.setItem('fnaf3d_mouse_sens', String(clamped));
    } catch {
      // ignore storage failure
    }
  }, []);

  const appendChat = useCallback((msg: ChatMessage) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev.slice(-60), msg];
    });
  }, []);

  const appendSystemChat = useCallback(
    (text: string) => {
      appendChat({
        id: `sys-${Date.now()}-${Math.random()}`,
        senderId: 'system',
        senderName: 'Sistema',
        text,
        timestamp: Date.now(),
        system: true,
      });
    },
    [appendChat]
  );

  const syncLobbyPlayerList = useCallback(() => {
    const eng = engineRef.current;
    if (!eng) return;
    const list: LobbyPlayerInfo[] = Object.values(eng.players).map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      color: p.color,
      voiceActive: p.voiceActive,
    }));
    setConnectedPlayers(list);
  }, []);

  const handleToggleVoice = useCallback(async () => {
    const net = netRef.current;
    if (!net) return;
    await net.toggleVoice();
  }, []);

  // Initialize Three.js GameEngine and PeerJS NetworkManager once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const net = new PeerNetworkManager({
      onStatusChange: (status, isError = false) => {
        setNetworkStatus(status);
        setNetworkError(isError);
      },
      onRoomReady: (code, peerId, role) => {
        setRoomCode(code);
        setNetworkRole(role);
        const eng = engineRef.current;
        if (!eng) return;
        eng.localPlayerId = peerId;
        eng.isHost = role === 'host';

        if (role === 'host') {
          const sp = PLAYER_SPAWN_POINTS[0];
          eng.players = {
            [peerId]: {
              id: peerId,
              name: playerNameRef.current.trim() || 'Host',
              color: PLAYER_COLORS[0],
              x: sp[0],
              y: sp[1],
              z: sp[2],
              yaw: 0,
              pitch: 0,
              flashlightOn: true,
              alive: true,
              inCamera: false,
              isHost: true,
              voiceActive: net.voiceActive,
            },
          };
          syncLobbyPlayerList();
        }
      },
      onMessage: (fromPeerId: string, msg: NetMessage) => {
        const eng = engineRef.current;
        if (!eng) return;

        if (net.role === 'host') {
          if (msg.type === 'join_request') {
            const idx = Object.keys(eng.players).length;
            const sp = PLAYER_SPAWN_POINTS[idx % PLAYER_SPAWN_POINTS.length];
            const anyoneAlive = Object.values(eng.players).some((p) => p.alive);
            const newPlayer: PlayerSyncState = {
              id: fromPeerId,
              name: msg.name.slice(0, 16) || `Guarda ${idx + 1}`,
              color: msg.color || PLAYER_COLORS[idx % PLAYER_COLORS.length],
              x: sp[0],
              y: sp[1],
              z: sp[2],
              yaw: 0,
              pitch: 0,
              flashlightOn: true,
              alive: eng.phase === 'lobby' || eng.phase === 'playing' || anyoneAlive,
              inCamera: false,
              isHost: false,
              voiceActive: false,
            };
            eng.players[fromPeerId] = newPlayer;
            syncLobbyPlayerList();
            net.syncVoicePeers(Object.keys(eng.players));

            const world = eng.getWorldSyncPayload();
            net.sendToPeer(fromPeerId, {
              type: 'join_accepted',
              yourId: fromPeerId,
              world,
            });
            net.broadcastWorldState(world);
            const sysMsg: ChatMessage = {
              id: `join-${fromPeerId}-${Date.now()}`,
              senderId: 'system',
              senderName: 'Sistema',
              text: `${newPlayer.name} entrou no turno.`,
              timestamp: Date.now(),
              system: true,
            };
            appendChat(sysMsg);
            net.broadcast({ type: 'chat', message: sysMsg });
          } else if (msg.type === 'player_update') {
            const existing = eng.players[fromPeerId];
            if (existing) {
              const wasAlive = existing.alive;
              const voiceChanged = existing.voiceActive !== msg.voiceActive;
              existing.x = msg.x;
              existing.y = msg.y;
              existing.z = msg.z;
              existing.yaw = msg.yaw;
              existing.pitch = msg.pitch;
              existing.flashlightOn = msg.flashlightOn;
              existing.inCamera = msg.inCamera;
              existing.alive = msg.alive;
              existing.voiceActive = msg.voiceActive;
              if (voiceChanged && eng.phase === 'lobby') {
                syncLobbyPlayerList();
                net.broadcastWorldState(eng.getWorldSyncPayload());
              }
              if (wasAlive && !msg.alive) {
                const deadMsg: ChatMessage = {
                  id: `dead-${fromPeerId}-${Date.now()}`,
                  senderId: 'system',
                  senderName: 'Sistema',
                  text: `${existing.name} foi pego por um animatrônico!`,
                  timestamp: Date.now(),
                  system: true,
                };
                appendChat(deadMsg);
                net.broadcast({ type: 'chat', message: deadMsg });
              }
            }
          } else if (msg.type === 'office_action') {
            eng.handleHostOfficeAction(msg.action, fromPeerId);
            net.broadcastWorldState(eng.getWorldSyncPayload());
          } else if (msg.type === 'pickup_battery') {
            eng.handleHostBatteryPickup(msg.batteryId);
            net.broadcastWorldState(eng.getWorldSyncPayload());
          } else if (msg.type === 'chat') {
            appendChat(msg.message);
            net.broadcast(msg, fromPeerId);
          }
        } else if (net.role === 'client') {
          if (msg.type === 'join_rejected') {
            setNetworkStatus(msg.reason);
            setNetworkError(true);
            net.disconnect(true);
            setNetworkRole('none');
            setRoomCode('');
          } else if (msg.type === 'join_accepted') {
            eng.localPlayerId = msg.yourId;
            eng.isHost = false;
            eng.players = { ...msg.world.players };
            const me = eng.players[msg.yourId];
            if (me) {
              me.voiceActive = net.voiceActive;
              if (net.voiceActive) {
                net.sendToHost({
                  type: 'player_update',
                  id: msg.yourId,
                  x: me.x,
                  y: me.y,
                  z: me.z,
                  yaw: me.yaw,
                  pitch: me.pitch,
                  flashlightOn: me.flashlightOn,
                  inCamera: me.inCamera,
                  alive: me.alive,
                  voiceActive: true,
                });
              }
            }
            eng.applyRemoteWorldState(msg.world);
            syncLobbyPlayerList();
            net.syncVoicePeers(Object.keys(eng.players));
            if (msg.world.phase === 'playing' && (!me || me.alive)) {
              const idx = Object.keys(msg.world.players).indexOf(msg.yourId);
              setChatOpen(false);
              eng.setChatTyping(false);
              setNightNumber(msg.world.office.nightNumber);
              eng.startNight(
                msg.world.office.nightNumber,
                false,
                msg.yourId,
                Math.max(0, idx),
                true
              );
            }
          } else if (msg.type === 'world_state') {
            eng.applyRemoteWorldState(msg.world);
            const me = eng.players[eng.localPlayerId];
            if (me) me.voiceActive = net.voiceActive;
            net.syncVoicePeers(Object.keys(eng.players));
            if (eng.phase === 'lobby') {
              syncLobbyPlayerList();
            }
          } else if (msg.type === 'start_game' || msg.type === 'restart_game') {
            const idx = Object.keys(eng.players).indexOf(eng.localPlayerId);
            setChatOpen(false);
            eng.setChatTyping(false);
            eng.startNight(msg.nightNumber, false, eng.localPlayerId, Math.max(0, idx));
            setNightNumber(msg.nightNumber);
          } else if (msg.type === 'chat') {
            appendChat(msg.message);
          } else if (msg.type === 'sound_event') {
            eng.playNetworkSound(msg.sound, msg.x, msg.z);
          }
        }
      },
      onPeerDisconnected: (peerId) => {
        const eng = engineRef.current;
        if (!eng) return;
        if (net.role === 'host') {
          const leaving = eng.players[peerId];
          eng.removePlayer(peerId);
          syncLobbyPlayerList();
          net.syncVoicePeers(Object.keys(eng.players));
          if (leaving) {
            const sysMsg: ChatMessage = {
              id: `left-${peerId}-${Date.now()}`,
              senderId: 'system',
              senderName: 'Sistema',
              text: `${leaving.name} saiu da sala.`,
              timestamp: Date.now(),
              system: true,
            };
            appendChat(sysMsg);
            net.broadcast({ type: 'chat', message: sysMsg });
          }
          net.broadcastWorldState(eng.getWorldSyncPayload());
        } else {
          setChatOpen(false);
          eng.setChatTyping(false);
          eng.returnToLobby();
          setNetworkRole('none');
          setRoomCode('');
          setConnectedPlayers([]);
        }
      },
      onVoiceStateChange: (active, error) => {
        setVoiceActive(active);
        setVoiceError(error ?? null);
        if (error) {
          setTimeout(() => setVoiceError(null), 4000);
        }
        const eng = engineRef.current;
        if (eng) {
          const me = eng.players[eng.localPlayerId];
          if (me) {
            me.voiceActive = active;
            syncLobbyPlayerList();
            if (net.role === 'host') {
              net.broadcastWorldState(eng.getWorldSyncPayload());
            } else if (net.role === 'client') {
              net.sendToHost({
                type: 'player_update',
                id: net.peerId,
                x: me.x,
                y: me.y,
                z: me.z,
                yaw: me.yaw,
                pitch: me.pitch,
                flashlightOn: me.flashlightOn,
                inCamera: me.inCamera,
                alive: me.alive,
                voiceActive: active,
              });
            }
          }
        }
      },
    });
    netRef.current = net;

    const engine = new GameEngine(
      mount,
      {
        hasConnectedClients: () => net.getConnectedPeerIds().length > 0,
        onHudUpdate: (snapshot) => setHud(snapshot),
        onLocalPlayerTransform: (x, y, z, yaw, pitch, flashlightOn, inCamera, alive) => {
          if (net.role === 'client') {
            net.sendToHost({
              type: 'player_update',
              id: net.peerId,
              x,
              y,
              z,
              yaw,
              pitch,
              flashlightOn,
              inCamera,
              alive,
              voiceActive: net.voiceActive,
            });
          }
        },
        onOfficeAction: (action) => {
          net.sendToHost({ type: 'office_action', action });
        },
        onBatteryPickup: (batteryId) => {
          net.sendToHost({ type: 'pickup_battery', batteryId });
        },
        onHostBroadcastWorld: (world) => {
          net.broadcastWorldState(world);
        },
        onHostSoundEvent: (sound, x, z, excludePeerId) => {
          net.broadcast({ type: 'sound_event', sound, x, z }, excludePeerId);
        },
        onOpenChatRequested: () => {
          setChatOpen(true);
          engine.setChatTyping(true);
        },
        onToggleVoiceRequested: () => {
          net.toggleVoice().catch(() => {});
        },
      },
      mouseSensitivityRef.current
    );
    engineRef.current = engine;

    return () => {
      net.disconnect();
      engine.dispose();
      audioEngine.dispose();
    };
  }, [appendChat, syncLobbyPlayerList]);

  const handleStartSolo = () => {
    const net = netRef.current;
    const eng = engineRef.current;
    if (!net || !eng) return;
    setChatOpen(false);
    eng.setChatTyping(false);
    net.startSoloLocal();
    eng.startNight(nightNumber, true, 'host-local', 0);
    appendSystemChat(`Turno iniciado — Noite ${nightNumber}. Sobreviva até as 6 AM.`);
    setTimeout(() => eng.lockPointer(), 80);
  };

  const handleCreateHostRoom = () => {
    netRef.current?.createHostRoom();
  };

  const handleJoinRoom = (code: string) => {
    const color = PLAYER_COLORS[1 + Math.floor(Math.random() * (PLAYER_COLORS.length - 1))];
    netRef.current?.joinRoom(code, playerName.trim() || 'Guarda', color);
  };

  const handleHostLaunchGame = () => {
    const net = netRef.current;
    const eng = engineRef.current;
    if (!net || !eng) return;
    setChatOpen(false);
    eng.setChatTyping(false);
    eng.startNight(nightNumber, true, eng.localPlayerId, 0);
    net.broadcast({ type: 'start_game', nightNumber });
    net.broadcastWorldState(eng.getWorldSyncPayload());
    appendSystemChat(`Turno multiplayer iniciado — Noite ${nightNumber}.`);
    setTimeout(() => eng.lockPointer(), 80);
  };

  const handleRestartNight = () => {
    const net = netRef.current;
    const eng = engineRef.current;
    if (!net || !eng) return;
    const nextNight = hud.phase === 'victory' ? Math.min(5, nightNumber + 1) : nightNumber;
    setNightNumber(nextNight);
    setChatOpen(false);
    eng.setChatTyping(false);
    eng.startNight(nextNight, true, eng.localPlayerId, 0);
    net.broadcast({ type: 'restart_game', nightNumber: nextNight });
    net.broadcastWorldState(eng.getWorldSyncPayload());
    setTimeout(() => eng.lockPointer(), 80);
  };

  const handleLeaveRoom = () => {
    netRef.current?.disconnect(true);
    engineRef.current?.returnToLobby();
    setNetworkRole('none');
    setRoomCode('');
    setConnectedPlayers([]);
    setNetworkStatus('');
    setNetworkError(false);
    setChatMessages([]);
    setChatOpen(false);
  };

  const handleSendChat = (text: string) => {
    const net = netRef.current;
    const msg: ChatMessage = {
      id: `${net?.peerId || 'local'}-${Date.now()}-${Math.random()}`,
      senderId: net?.peerId || 'local',
      senderName: playerName.trim() || 'Guarda',
      text,
      timestamp: Date.now(),
    };
    appendChat(msg);
    net?.sendChat(msg);
  };

  const handleOpenChat = useCallback(() => {
    setChatOpen(true);
    engineRef.current?.setChatTyping(true);
  }, []);

  const handleCloseChat = () => {
    setChatOpen(false);
    engineRef.current?.setChatTyping(false);
  };

  const handleToggleAudioMute = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    audioEngine.setMuted(next);
  };

  const handleSelectCamera = useCallback((id: CameraId) => {
    engineRef.current?.selectSecurityCamera(id);
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleResumePointerLock = useCallback(() => {
    engineRef.current?.lockPointer();
  }, []);

  const handleOpenCameras = useCallback(() => {
    engineRef.current?.toggleCameraMonitor(true);
  }, []);

  const handleCloseCameras = useCallback(() => {
    engineRef.current?.toggleCameraMonitor(false);
  }, []);

  const handleCycleSpectate = useCallback(() => {
    engineRef.current?.cycleSpectateTarget();
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#050508]">
      {/* Isolated WebGL Canvas Mount — React state never tears down the canvas */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* Main Menu / Multiplayer Lobby */}
      {hud.phase === 'lobby' && (
        <LobbyScreen
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          roomCode={roomCode}
          networkRole={networkRole}
          networkStatus={networkStatus}
          networkError={networkError}
          connectedPlayers={connectedPlayers}
          nightNumber={nightNumber}
          onNightChange={setNightNumber}
          audioMuted={audioMuted}
          onToggleAudioMute={handleToggleAudioMute}
          voiceActive={voiceActive}
          voiceError={voiceError}
          onToggleVoice={handleToggleVoice}
          onStartSolo={handleStartSolo}
          onCreateHostRoom={handleCreateHostRoom}
          onJoinRoom={handleJoinRoom}
          onHostLaunchGame={handleHostLaunchGame}
          onLeaveRoom={handleLeaveRoom}
        />
      )}

      {/* Active Gameplay HUD */}
      {(hud.phase === 'playing' || hud.phase === 'dead') && !hud.cameraOpen && (
        <GameHUD
          hud={hud}
          roomCode={roomCode || 'LOCAL'}
          chatMessages={chatMessages}
          chatOpen={chatOpen}
          onOpenChat={handleOpenChat}
          onCloseChat={handleCloseChat}
          onSendChat={handleSendChat}
          voiceActive={voiceActive}
          voiceError={voiceError}
          onToggleVoice={handleToggleVoice}
          audioMuted={audioMuted}
          onToggleAudioMute={handleToggleAudioMute}
          mouseSensitivity={mouseSensitivity}
          onMouseSensitivityChange={handleMouseSensitivityChange}
          onTogglePause={handleTogglePause}
          onResumePointerLock={handleResumePointerLock}
          onOpenCameras={handleOpenCameras}
          onReturnToLobby={handleLeaveRoom}
        />
      )}

      {/* Security Camera CCTV Monitor */}
      {hud.phase === 'playing' && hud.cameraOpen && (
        <CameraMonitor
          activeCamera={hud.activeCamera}
          office={hud.office}
          onSelectCamera={handleSelectCamera}
          onClose={handleCloseCameras}
        />
      )}

      {/* Jumpscare, Spectator Bar, Game Over, and 6 AM Victory */}
      <EndScreen
        hud={hud}
        isHost={networkRole !== 'client'}
        onCycleSpectate={handleCycleSpectate}
        onRestartNight={handleRestartNight}
        onReturnToLobby={handleLeaveRoom}
      />
    </div>
  );
}
