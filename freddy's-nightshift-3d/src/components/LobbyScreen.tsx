import React, { useState } from 'react';
import {
  Copy,
  Check,
  Users,
  Play,
  Radio,
  ShieldAlert,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  MessageSquare,
} from 'lucide-react';
import { LobbyPlayerInfo } from '../game/types';
import { NetworkRole } from '../game/network';

interface LobbyScreenProps {
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  roomCode: string;
  networkRole: NetworkRole;
  networkStatus: string;
  networkError: boolean;
  connectedPlayers: LobbyPlayerInfo[];
  nightNumber: number;
  onNightChange: (n: number) => void;
  audioMuted: boolean;
  onToggleAudioMute: () => void;
  voiceActive: boolean;
  voiceError: string | null;
  onToggleVoice: () => void;
  onStartSolo: () => void;
  onCreateHostRoom: () => void;
  onJoinRoom: (code: string) => void;
  onHostLaunchGame: () => void;
  onLeaveRoom: () => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  playerName,
  onPlayerNameChange,
  roomCode,
  networkRole,
  networkStatus,
  networkError,
  connectedPlayers,
  nightNumber,
  onNightChange,
  audioMuted,
  onToggleAudioMute,
  voiceActive,
  voiceError,
  onToggleVoice,
  onStartSolo,
  onCreateHostRoom,
  onJoinRoom,
  onHostLaunchGame,
  onLeaveRoom,
}) => {
  const [joinInput, setJoinInput] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 bg-[radial-gradient(ellipse_at_68%_45%,rgba(8,8,12,0.35)_0%,rgba(6,6,9,0.88)_65%,rgba(5,5,8,0.96)_100%)]">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-6">
        <div className="flex items-baseline gap-4">
          <span className="font-display text-xl tracking-wider uppercase text-[#f4f4f5] whitespace-nowrap">
            Freddy&apos;s Nightshift 3D
          </span>
          <span className="hidden sm:inline text-xs text-[#9ca3af] font-mono-tabular">
            Freddy Fazbear&apos;s Pizza · 1993 · Turno 12 AM – 6 AM
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleAudioMute}
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#d4d4d8] bg-[#12131a]/90 border border-white/10 hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {audioMuted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4 text-[#d97706]" />}
          <span>{audioMuted ? 'Som Desativado' : 'Som Ativado'}</span>
        </button>
      </header>

      {/* Main Content Grid: Left Menu Column leaving right 3D Show Stage visible */}
      <main className="my-auto w-full max-w-[490px] bg-[#0b0c10]/92 border border-white/12 p-6 md:p-7">
        <div className="mb-6">
          <p className="text-xs font-mono-tabular text-[#d97706] mb-1.5">
            Turno de Segurança Noturna · Cooperativo até 6 Jogadores
          </p>
          <h1
            className="font-display text-4xl md:text-5xl font-bold tracking-tight text-[#f4f4f5] leading-[1.05]"
            style={{ textWrap: 'balance' }}
          >
            Sobreviva até as 6 AM
          </h1>
          <p className="mt-2.5 text-sm text-[#a1a1aa] leading-relaxed">
            Explore a pizzaria em primeira pessoa, economize pilhas e energia compartilhada, vigie a Enseada do Pirata e tranque as portas antes que os animatrônicos entrem.
          </p>
        </div>

        {/* Guard Name Input */}
        <div className="mb-4">
          <label htmlFor="guard-name" className="block text-xs font-medium text-[#a1a1aa] mb-1.5">
            Nome do Guarda Noturno
          </label>
          <input
            id="guard-name"
            type="text"
            maxLength={16}
            value={playerName}
            onChange={(e) => onPlayerNameChange(e.target.value)}
            disabled={networkRole !== 'none'}
            placeholder="Mike Schmidt"
            className="w-full px-3.5 py-2.5 text-sm bg-[#14161e] border border-white/12 text-[#f4f4f5] placeholder-[#52525b] focus:outline-none focus:border-[#d97706] disabled:opacity-60"
          />
        </div>

        {/* Communication Selector on Start Screen: Voice Chat (optional) + Text Chat always available */}
        <div className="mb-4 p-3 bg-[#12141c] border border-white/10">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#f4f4f5]">
                {voiceActive ? (
                  <Mic className="w-3.5 h-3.5 text-[#22c55e] shrink-0" />
                ) : (
                  <MessageSquare className="w-3.5 h-3.5 text-[#d97706] shrink-0" />
                )}
                <span>Comunicação Multiplayer</span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#9ca3af]">
                {voiceActive
                  ? 'Chat de Voz ativo + Chat de Texto (Enter no jogo)'
                  : 'Apenas Chat de Texto (Enter no jogo) · Voz desativada'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleVoice}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                voiceActive
                  ? 'bg-[#143321] border-[#22c55e] text-[#dcfce7] hover:bg-[#1a432b]'
                  : 'bg-[#1a1d28] border-white/15 text-[#d4d4d8] hover:border-white/30'
              }`}
            >
              {voiceActive ? (
                <>
                  <Mic className="w-3.5 h-3.5 text-[#22c55e]" />
                  <span>Voz: Ativa</span>
                </>
              ) : (
                <>
                  <MicOff className="w-3.5 h-3.5 text-[#9ca3af]" />
                  <span>Ativar Voz</span>
                </>
              )}
            </button>
          </div>
          {voiceError && (
            <p className="mt-2 text-[11px] text-[#fca5a5] font-mono-tabular">
              {voiceError}
            </p>
          )}
        </div>

        {/* Difficulty Night Selector (available before starting or for Host) */}
        {(networkRole === 'none' || networkRole === 'host') && (
          <div className="mb-5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-[#a1a1aa]">Dificuldade da Noite</span>
              <span className="text-xs font-mono-tabular text-[#d97706]">
                Noite {nightNumber} {nightNumber >= 4 ? '(Agressiva)' : nightNumber >= 2 ? '(Moderada)' : '(Clássica)'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onNightChange(n)}
                  className={`py-2 text-xs font-mono-tabular font-semibold border transition-colors cursor-pointer ${
                    nightNumber === n
                      ? 'bg-[#b91c1c] border-[#ef4444] text-white'
                      : 'bg-[#14161e] border-white/10 text-[#a1a1aa] hover:text-white hover:border-white/25'
                  }`}
                >
                  N{n}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mode Selection when not yet in a room */}
        {networkRole === 'none' ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={onStartSolo}
              className="w-full flex items-center justify-center gap-2.5 py-3 px-4 bg-[#b91c1c] hover:bg-[#991b1b] text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Iniciar Turno Solo</span>
            </button>

            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <button
                type="button"
                onClick={onCreateHostRoom}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#181a24] hover:bg-[#222533] border border-white/15 text-[#f4f4f5] font-medium text-sm transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4 text-[#d97706]" />
                <span>Criar Sala Multiplayer (Host P2P)</span>
              </button>

              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                  placeholder="CÓDIGO DA SALA"
                  className="flex-1 px-3 py-2.5 text-sm font-mono-tabular uppercase tracking-widest bg-[#14161e] border border-white/12 text-[#f4f4f5] placeholder-[#52525b] focus:outline-none focus:border-[#d97706]"
                />
                <button
                  type="button"
                  onClick={() => onJoinRoom(joinInput)}
                  className="px-4 py-2.5 text-sm font-medium bg-[#1f222e] hover:bg-[#2a2e3e] border border-white/15 text-[#f4f4f5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Entrar
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Active Room Waiting Lobby */
          <div className="space-y-4">
            <div className="p-3.5 bg-[#12141c] border border-white/10">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs text-[#9ca3af]">Código da Sala P2P</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-lg font-bold tracking-widest text-[#f59e0b]">
                    {roomCode}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="p-1.5 bg-[#1b1e29] border border-white/10 hover:border-white/25 text-[#d4d4d8] cursor-pointer"
                    title="Copiar código"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#22c55e]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[#9ca3af] pt-2 border-t border-white/8">
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Jogadores na Sala
                </span>
                <span className="font-mono-tabular text-[#e4e4e7]">
                  {connectedPlayers.length} / 6
                </span>
              </div>

              <ul className="mt-2.5 space-y-1.5 max-h-32 overflow-y-auto chat-scroll">
                {connectedPlayers.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center justify-between text-xs py-1 px-2 bg-[#0d0f15] border border-white/6"
                  >
                    <span className="flex items-center gap-2 text-[#f4f4f5] truncate">
                      <span
                        className="inline-block w-2 h-2 shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="truncate">{p.name}</span>
                    </span>
                    <span className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#9ca3af]">
                      {p.voiceActive ? (
                        <Mic className="w-3 h-3 text-[#22c55e]" />
                      ) : (
                        <MicOff className="w-3 h-3 text-[#52525b]" />
                      )}
                      <span>{p.isHost ? 'Host' : 'Guarda'}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {networkRole === 'host' ? (
              <button
                type="button"
                onClick={onHostLaunchGame}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[#b91c1c] hover:bg-[#991b1b] text-white font-semibold text-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Começar Turno (Noite {nightNumber})</span>
              </button>
            ) : (
              <div className="p-3 text-center text-xs text-[#d4d4d8] bg-[#14161e] border border-white/10">
                Aguardando o Host iniciar a noite...
              </div>
            )}

            <button
              type="button"
              onClick={onLeaveRoom}
              className="w-full py-2 text-xs text-[#9ca3af] hover:text-white transition-colors cursor-pointer"
            >
              Desconectar e voltar
            </button>
          </div>
        )}

        {networkStatus && (
          <div
            className={`mt-4 flex items-center gap-2 text-xs px-3 py-2 border ${
              networkError
                ? 'bg-[#2a1215] border-[#7f1d1d] text-[#fca5a5]'
                : 'bg-[#12151e] border-white/10 text-[#a1a1aa]'
            }`}
          >
            {networkError && <ShieldAlert className="w-3.5 h-3.5 shrink-0" />}
            <span>{networkStatus}</span>
          </div>
        )}
      </main>

      {/* Subtle Controls Legend Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#9ca3af] font-mono-tabular">
        <span>WASD Mover · Espaço Pular · Shift Correr · F Lanterna · E Botões / Interagir</span>
        <span>Tab Câmeras (Escritório) · P Pausa / Sensibilidade · Enter Chat · V Voz</span>
      </footer>
    </div>
  );
};
