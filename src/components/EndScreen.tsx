import React from 'react';
import { Eye, RotateCcw, Home, Trophy, Skull } from 'lucide-react';
import { HudSnapshot, JumpscareSourceId } from '../game/types';

interface EndScreenProps {
  hud: HudSnapshot;
  isHost: boolean;
  onCycleSpectate: () => void;
  onRestartNight: () => void;
  onReturnToLobby: () => void;
}

const ANIMATRONIC_NAMES: Record<JumpscareSourceId, string> = {
  freddy: 'Freddy Fazbear',
  bonnie: 'Bonnie',
  chica: 'Chica',
  foxy: 'Foxy',
  golden_freddy: 'Golden Freddy',
};

export const EndScreen: React.FC<EndScreenProps> = React.memo(({
  hud,
  isHost,
  onCycleSpectate,
  onRestartNight,
  onReturnToLobby,
}) => {
  if (hud.phase === 'jumpscare') {
    return (
      <div className="fixed inset-0 z-40 pointer-events-none bg-[#7f1d1d]/25 crt-scanlines" />
    );
  }

  if (hud.phase === 'victory') {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#06070a]/92 p-6">
        <div className="w-full max-w-md bg-[#0d0f15] border border-[#d97706]/50 p-8 text-center">
          <Trophy className="w-10 h-10 text-[#f59e0b] mx-auto mb-3" />
          <p className="font-mono-tabular text-xs text-[#f59e0b] tracking-widest mb-1">
            NOITE {hud.office.nightNumber} CONCLUÍDA
          </p>
          <h2 className="font-display text-6xl font-bold text-white font-mono-tabular">
            6:00 AM
          </h2>
          <p className="mt-3 text-sm text-[#a1a1aa]">
            O turno terminou e os animatrônicos retornaram ao palco. Energia restante:{' '}
            <span className="text-white font-mono-tabular font-semibold">
              {Math.ceil(hud.office.power)}%
            </span>
            .
          </p>

          <div className="mt-7 flex flex-col gap-2.5">
            {isHost && (
              <button
                type="button"
                onClick={onRestartNight}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[#b91c1c] hover:bg-[#991b1b] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Jogar Próxima Noite</span>
              </button>
            )}
            <button
              type="button"
              onClick={onReturnToLobby}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#171a24] hover:bg-[#232736] border border-white/12 text-[#e4e4e7] text-sm font-medium transition-colors cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Voltar ao Lobby</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.phase === 'dead') {
    const killer = hud.jumpscareBy ? ANIMATRONIC_NAMES[hud.jumpscareBy] : 'um animatrônico';
    const hasAliveTeammates = hud.aliveCount > 0 && hud.playersCount > 1;

    // If teammates are still alive, show compact spectator bar instead of blocking the screen!
    if (hasAliveTeammates) {
      return (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 pointer-events-auto bg-[#0c0d12]/94 border border-[#7f1d1d] px-5 py-3 flex flex-wrap items-center gap-4">
          <div className="text-xs">
            <span className="font-semibold text-[#fca5a5]">Eliminado por {killer}</span>
            {hud.spectatingName && (
              <span className="text-[#a1a1aa]"> · Assistindo {hud.spectatingName}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCycleSpectate}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1b1e2b] hover:bg-[#272b3d] border border-white/15 text-xs text-white cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Trocar Câmera</span>
            </button>
            <button
              type="button"
              onClick={onReturnToLobby}
              className="px-3 py-1.5 bg-[#161822] hover:bg-[#232635] border border-white/12 text-xs text-[#d4d4d8] cursor-pointer"
            >
              Sair
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#090506]/90 p-6">
        <div className="w-full max-w-md bg-[#0e0b0d] border border-[#7f1d1d] p-8 text-center">
          <Skull className="w-10 h-10 text-[#ef4444] mx-auto mb-3" />
          <h2 className="font-display text-5xl font-bold tracking-wide text-[#ef4444]">
            GAME OVER
          </h2>
          <p className="mt-3 text-sm text-[#d4d4d8]">
            Você foi capturado por <span className="font-semibold text-white">{killer}</span> às{' '}
            <span className="font-mono-tabular text-[#f59e0b]">
              {hud.office.hour === 0 ? '12 AM' : `${hud.office.hour} AM`}
            </span>
            .
          </p>

          <div className="mt-7 flex flex-col gap-2.5">
            {isHost ? (
              <button
                type="button"
                onClick={onRestartNight}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[#b91c1c] hover:bg-[#991b1b] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Tentar Noite {hud.office.nightNumber} Novamente</span>
              </button>
            ) : (
              <p className="text-xs text-[#a1a1aa] py-2">
                Aguardando o Host reiniciar a noite...
              </p>
            )}
            <button
              type="button"
              onClick={onReturnToLobby}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#171a24] hover:bg-[#232736] border border-white/12 text-[#e4e4e7] text-sm font-medium transition-colors cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Voltar ao Lobby</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
});
