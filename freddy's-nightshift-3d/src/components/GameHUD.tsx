import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Flashlight,
  Mic,
  MicOff,
  MessageSquare,
  Volume2,
  VolumeX,
  Zap,
  Send,
} from 'lucide-react';
import { ChatMessage, HudSnapshot } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  roomCode: string;
  chatMessages: ChatMessage[];
  chatOpen: boolean;
  onOpenChat: () => void;
  onCloseChat: () => void;
  onSendChat: (text: string) => void;
  voiceActive: boolean;
  voiceError: string | null;
  onToggleVoice: () => void;
  audioMuted: boolean;
  onToggleAudioMute: () => void;
  mouseSensitivity: number;
  onMouseSensitivityChange: (value: number) => void;
  onTogglePause: () => void;
  onResumePointerLock: () => void;
  onOpenCameras: () => void;
  onReturnToLobby: () => void;
}

function formatFnafHour(hour: number): string {
  return hour === 0 ? '12 AM' : `${hour} AM`;
}

const SENSITIVITY_PRESETS = [
  { label: 'Média', value: 1.4 },
  { label: 'Alta', value: 2.6 },
  { label: 'Muito Alta', value: 4.0 },
  { label: 'Ultra', value: 5.5 },
];

export const GameHUD: React.FC<GameHUDProps> = React.memo(({
  hud,
  roomCode,
  chatMessages,
  chatOpen,
  onOpenChat,
  onCloseChat,
  onSendChat,
  voiceActive,
  voiceError,
  onToggleVoice,
  audioMuted,
  onToggleAudioMute,
  mouseSensitivity,
  onMouseSensitivityChange,
  onTogglePause,
  onResumePointerLock,
  onOpenCameras,
  onReturnToLobby,
}) => {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatOpen) {
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [chatOpen]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (clean) {
      onSendChat(clean);
    }
    setDraft('');
    onCloseChat();
  };

  const showPauseOverlay = hud.phase === 'playing' && hud.paused && !hud.cameraOpen && !chatOpen;
  const showLockHint =
    hud.phase === 'playing' && !hud.paused && !hud.pointerLocked && !hud.cameraOpen && !chatOpen;

  const powerPct = Math.ceil(hud.office.power);
  const flashPct = Math.ceil(hud.flashlightBattery);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* Zero-FPS-cost atmospheric horror edge vignette (deepens crimson during active chase!) */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 pointer-events-none transition-opacity duration-300 ${
          hud.chasedBy && !hud.office.powerOut
            ? 'bg-[radial-gradient(ellipse_at_center,transparent_44%,rgba(127,15,15,0.45)_82%,rgba(45,4,6,0.82)_100%)] opacity-100'
            : 'bg-[radial-gradient(ellipse_at_center,transparent_54%,rgba(2,2,4,0.68)_100%)] opacity-90'
        }`}
      />

      {/* Top Row: Left Night/Clock/Room, Center non-blocking lock hint, Right Voice & Sound */}
      <div className="relative z-10 flex items-start justify-between gap-4">
        <div className="bg-[#090a0e]/85 border border-white/10 px-3.5 py-2.5">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-2xl font-bold tracking-wide text-[#f4f4f5] font-mono-tabular">
              {formatFnafHour(hud.office.hour)}
            </span>
            <span className="text-xs font-mono-tabular text-[#d97706]">
              Noite {hud.office.nightNumber}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-[#a1a1aa]">
            <span>{hud.currentRoomName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">Sala {roomCode}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              Vivos {hud.aliveCount}/{hud.playersCount}
            </span>
          </div>
          {hud.office.lightsOut && !hud.office.powerOut && (
            <div className="mt-1.5 text-[11px] font-mono-tabular text-[#f59e0b]">
              Luzes do prédio apagadas · Use a Lanterna (F)
            </div>
          )}
        </div>

        {showLockHint && (
          <button
            type="button"
            onClick={onResumePointerLock}
            className="pointer-events-auto hidden md:flex items-center gap-2 px-3.5 py-2 bg-[#090a0e]/90 border border-[#d97706]/55 text-xs font-mono-tabular text-[#fef3c7] hover:bg-[#171923] cursor-pointer"
          >
            <span>Clique para travar o mouse</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#a1a1aa]">P = Pausa / Sensibilidade</span>
          </button>
        )}

        <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePause}
              className="px-3 py-2 text-xs font-medium bg-[#090a0e]/88 border border-white/12 text-[#d4d4d8] hover:border-white/30 cursor-pointer whitespace-nowrap"
              title="Pausar e configurar sensibilidade (Tecla P)"
            >
              Pausa (P)
            </button>

            <button
              type="button"
              onClick={onToggleVoice}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                voiceActive
                  ? 'bg-[#143321]/92 border-[#22c55e] text-[#dcfce7]'
                  : 'bg-[#090a0e]/88 border-white/12 text-[#d4d4d8] hover:border-white/30'
              }`}
              title="Alternar Chat de Voz (Tecla V)"
            >
              {voiceActive ? <Mic className="w-3.5 h-3.5 text-[#22c55e]" /> : <MicOff className="w-3.5 h-3.5 text-[#9ca3af]" />}
              <span>{voiceActive ? 'Voz: Ativa (V)' : 'Voz: Mudo (V)'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAudioMute}
              className="p-2 bg-[#090a0e]/88 border border-white/12 text-[#d4d4d8] hover:border-white/30 cursor-pointer"
              title={audioMuted ? 'Ativar áudio do jogo' : 'Silenciar áudio do jogo'}
            >
              {audioMuted ? <VolumeX className="w-4 h-4 text-[#ef4444]" /> : <Volume2 className="w-4 h-4 text-[#d97706]" />}
            </button>
          </div>
          {voiceError && (
            <span className="text-[11px] px-2 py-1 bg-[#2a1215]/95 border border-[#7f1d1d] text-[#fca5a5]">
              {voiceError}
            </span>
          )}
        </div>
      </div>

      {/* Center Reticle & Contextual Interaction Prompt */}
      {hud.phase === 'playing' && !hud.cameraOpen && !hud.paused && (
        <div className="fixed inset-0 pointer-events-none flex flex-col items-center justify-center">
          <div
            className={`w-1.5 h-1.5 ${
              hud.interactionPrompt ? 'bg-[#f59e0b] scale-150' : 'bg-white/75'
            }`}
          />
          {hud.interactionPrompt && (
            <div className="mt-4 px-3 py-1.5 bg-[#090a0e]/92 border border-[#d97706]/60 text-xs font-medium text-[#fef3c7] font-mono-tabular">
              {hud.interactionPrompt}
            </div>
          )}
          {hud.noticeMessage && (
            <div className="mt-4 px-3.5 py-1.5 bg-[#12141e]/94 border border-[#38bdf8]/60 text-xs font-mono-tabular text-[#e0f2fe]">
              {hud.noticeMessage}
            </div>
          )}
          {hud.office.powerOut && (
            <div className="mt-6 px-3.5 py-1.5 bg-[#1c0c0e]/92 border border-[#7f1d1d] text-xs font-mono-tabular text-[#fca5a5]">
              ENERGIA DO ESCRITÓRIO ESGOTADA
            </div>
          )}
          {hud.office.goldenFreddyActive && hud.inOffice && !hud.office.powerOut && (
            <div className="mt-6 px-4 py-1.5 bg-[#090805]/95 border border-[#eab308]/80 text-sm font-mono-tabular font-bold tracking-[0.3em] text-[#fef08a]">
              IT&apos;S ME · ABRA AS CÂMERAS!
            </div>
          )}
          {hud.chasedBy && !hud.office.powerOut && (
            <div className="mt-6 px-3.5 py-1.5 bg-[#2a0a0d]/92 border border-[#dc2626] text-xs font-mono-tabular font-semibold text-[#fecaca]">
              PERSEGUIÇÃO ATIVA — CORRA PARA O ESCRITÓRIO E FECHE A PORTA!
            </div>
          )}
        </div>
      )}

      {/* Bottom Row: Left Chat & Office Power, Right Flashlight/Stamina/Monitor */}
      <div className="relative z-10 flex items-end justify-between gap-4">
        {/* Bottom-Left: Chat + Shared Office Power */}
        <div className="flex flex-col gap-2.5 w-[310px] max-w-[48vw]">
          {/* Discreet Text Chat Box (click header or press Enter to chat without mic) */}
          <div
            className={`bg-[#090a0e]/86 border ${
              chatOpen ? 'border-[#d97706]/70 pointer-events-auto' : 'border-white/10'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (!chatOpen) onOpenChat();
              }}
              className="pointer-events-auto w-full flex items-center justify-between px-2.5 py-1.5 border-b border-white/8 text-[11px] text-[#9ca3af] hover:text-[#e4e4e7] cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <MessageSquare className="w-3 h-3" />
                Chat de Texto
              </span>
              <span className="font-mono-tabular text-[#71717a]">
                {chatOpen ? 'Esc / Enter' : 'Enter ou clique'}
              </span>
            </button>

            <div
              ref={logRef}
              className="px-2.5 py-1.5 max-h-28 overflow-y-auto chat-scroll space-y-1 text-xs"
            >
              {chatMessages.length === 0 ? (
                <p className="text-[#71717a] text-[11px]">
                  Pressione Enter para enviar mensagens aos guardas.
                </p>
              ) : (
                chatMessages.slice(-25).map((m) => (
                  <div key={m.id} className="leading-snug break-words">
                    {m.system ? (
                      <span className="text-[#d97706] font-mono-tabular text-[11px]">
                        {m.text}
                      </span>
                    ) : (
                      <>
                        <span className="font-semibold text-[#e4e4e7]">{m.senderName}: </span>
                        <span className="text-[#d4d4d8]">{m.text}</span>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>

            {chatOpen && (
              <form onSubmit={handleChatSubmit} className="flex border-t border-white/10">
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={140}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setDraft('');
                      onCloseChat();
                    }
                  }}
                  placeholder="Digite sua mensagem..."
                  className="flex-1 bg-[#12141c] px-2.5 py-1.5 text-xs text-white placeholder-[#71717a] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 bg-[#1d202c] hover:bg-[#272b3b] text-[#e4e4e7] cursor-pointer"
                  aria-label="Enviar mensagem"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>

          {/* Shared Office Power Meter */}
          <div className="bg-[#090a0e]/88 border border-white/10 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="flex items-center gap-1.5 text-[#a1a1aa]">
                <Zap className="w-3.5 h-3.5 text-[#f59e0b]" />
                Energia do Escritório
              </span>
              <span
                className={`font-mono-tabular font-bold ${
                  powerPct <= 20 ? 'text-[#ef4444]' : 'text-[#f4f4f5]'
                }`}
              >
                {powerPct}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-[#9ca3af]">
              <div className="flex items-center gap-1">
                <span className="mr-1">Uso:</span>
                {[1, 2, 3, 4, 5].map((bar) => (
                  <span
                    key={bar}
                    className="inline-block w-2.5 h-3"
                    style={{
                      backgroundColor:
                        bar <= hud.office.usageLevel && !hud.office.powerOut
                          ? bar >= 4
                            ? '#ef4444'
                            : bar === 3
                            ? '#f59e0b'
                            : '#22c55e'
                          : '#27272a',
                    }}
                  />
                ))}
              </div>
              <span className="font-mono-tabular">
                O:{hud.office.westDoorClosed ? 'FECH' : 'ABR'} · L:{hud.office.eastDoorClosed ? 'FECH' : 'ABR'}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom-Right: Flashlight Battery, Sprint Stamina, Quick Camera Button */}
        <div className="flex flex-col items-end gap-2.5 w-[240px]">
          <button
            type="button"
            onClick={onOpenCameras}
            disabled={hud.office.powerOut || hud.phase !== 'playing' || !hud.inOffice}
            className="pointer-events-auto w-full flex items-center justify-center gap-2 py-2 px-3 bg-[#10131b]/92 hover:bg-[#191e2b] border border-white/15 text-xs font-medium text-[#e4e4e7] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
          >
            <Camera className="w-3.5 h-3.5 text-[#38bdf8]" />
            <span>
              {hud.inOffice ? 'Monitor de Câmeras (Tab)' : 'Câmeras (Só no Escritório)'}
            </span>
          </button>

          <div className="w-full bg-[#090a0e]/88 border border-white/10 px-3.5 py-2.5 space-y-2">
            {/* Flashlight Battery */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="flex items-center gap-1.5 text-[#a1a1aa]">
                  <Flashlight
                    className={`w-3.5 h-3.5 ${
                      hud.flashlightOn ? 'text-[#facc15]' : 'text-[#52525b]'
                    }`}
                  />
                  Lanterna (F)
                </span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    flashPct <= 20 ? 'text-[#ef4444]' : 'text-[#f4f4f5]'
                  }`}
                >
                  {flashPct}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#1f2028]">
                <div
                  className="h-full"
                  style={{
                    width: `${flashPct}%`,
                    backgroundColor: flashPct <= 20 ? '#ef4444' : '#eab308',
                  }}
                />
              </div>
            </div>

            {/* Stamina */}
            <div>
              <div className="flex items-center justify-between text-[11px] text-[#9ca3af] mb-1">
                <span>Fôlego (Shift)</span>
                <span className="font-mono-tabular">{Math.round(hud.stamina)}%</span>
              </div>
              <div className="w-full h-1 bg-[#1f2028]">
                <div
                  className="h-full bg-[#60a5fa]"
                  style={{ width: `${Math.round(hud.stamina)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pause & Mouse Sensitivity Overlay (Opened/Closed with P key) */}
      {showPauseOverlay && (
        <div className="fixed inset-0 z-20 pointer-events-auto flex items-center justify-center bg-black/78 p-4">
          <div className="w-full max-w-md bg-[#0c0d12] border border-white/16 p-6">
            <div className="flex items-baseline justify-between mb-1">
              <h2 className="font-display text-2xl font-bold text-[#f4f4f5]">
                Pausa e Controles
              </h2>
              <span className="text-xs font-mono-tabular text-[#d97706]">Tecla P</span>
            </div>
            <p className="text-xs text-[#a1a1aa] mb-5">
              Ajuste a sensibilidade do mouse em tempo real. Em multiplayer, o turno continua em andamento.
            </p>

            {/* Mouse Sensitivity Setting */}
            <div className="mb-5 p-3.5 bg-[#13151e] border border-white/10">
              <div className="flex items-center justify-between mb-2">
                <label
                  htmlFor="mouse-sens-slider"
                  className="text-xs font-semibold text-[#f4f4f5]"
                >
                  Sensibilidade do Mouse
                </label>
                <span className="font-mono-tabular text-sm font-bold text-[#f59e0b]">
                  {mouseSensitivity.toFixed(1)}x
                </span>
              </div>

              <input
                id="mouse-sens-slider"
                type="range"
                min={0.4}
                max={6.0}
                step={0.1}
                value={mouseSensitivity}
                onChange={(e) => onMouseSensitivityChange(parseFloat(e.target.value))}
                className="w-full accent-[#d97706] cursor-pointer"
              />

              <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                {SENSITIVITY_PRESETS.map((preset) => {
                  const active = Math.abs(mouseSensitivity - preset.value) < 0.08;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onMouseSensitivityChange(preset.value)}
                      className={`py-1.5 text-[11px] font-mono-tabular border cursor-pointer ${
                        active
                          ? 'bg-[#b91c1c] border-[#ef4444] text-white font-semibold'
                          : 'bg-[#0c0e14] border-white/10 text-[#a1a1aa] hover:text-white hover:border-white/25'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[#d4d4d8] font-mono-tabular mb-5 p-3 bg-[#13151e] border border-white/8">
              <span>W A S D : Andar</span>
              <span>Espaço : Pular</span>
              <span>Shift : Correr</span>
              <span>E : Botões / Interagir</span>
              <span>F : Lanterna</span>
              <span>Tab / C : Câmeras (Escrit.)</span>
              <span>P : Pausar / Sensib.</span>
              <span>Enter : Chat Texto</span>
              <span>V : Chat de Voz</span>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full py-2.5 px-4 bg-[#b91c1c] hover:bg-[#991b1b] text-white text-sm font-semibold cursor-pointer"
              >
                Voltar ao Turno (P)
              </button>
              <button
                type="button"
                onClick={onReturnToLobby}
                className="w-full py-2 px-4 bg-[#171923] hover:bg-[#222534] border border-white/12 text-[#d4d4d8] text-xs font-medium cursor-pointer"
              >
                Sair para o Menu Principal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
