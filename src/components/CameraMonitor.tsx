import React, { useEffect, useState } from 'react';
import { X, Radio } from 'lucide-react';
import { SECURITY_CAMERAS } from '../game/mapData';
import { CameraId, OfficeState } from '../game/types';

interface CameraMonitorProps {
  activeCamera: CameraId;
  office: OfficeState;
  onSelectCamera: (id: CameraId) => void;
  onClose: () => void;
}

export const CameraMonitor: React.FC<CameraMonitorProps> = React.memo(({
  activeCamera,
  office,
  onSelectCamera,
  onClose,
}) => {
  const [staticFlash, setStaticFlash] = useState(true);
  const activeDef = SECURITY_CAMERAS.find((c) => c.id === activeCamera) ?? SECURITY_CAMERAS[0];

  useEffect(() => {
    setStaticFlash(true);
    const t = window.setTimeout(() => setStaticFlash(false), 180);
    return () => window.clearTimeout(t);
  }, [activeCamera]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-5 pointer-events-auto">
      {/* CRT scanlines & dark vignette over live 3D camera feed */}
      <div className="fixed inset-0 pointer-events-none crt-scanlines" />
      <div className="fixed inset-0 pointer-events-none crt-vignette" />
      <div className="fixed inset-3 pointer-events-none border-2 border-white/25" />

      {/* Brief static flash when switching feeds */}
      {staticFlash && (
        <div
          className="fixed inset-0 pointer-events-none bg-white/25"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(255,255,255,0.4) 0px, rgba(0,0,0,0.6) 2px, rgba(255,255,255,0.2) 4px)',
          }}
        />
      )}

      {/* Kitchen Audio-Only Classic FNAF 1 Screen */}
      {activeDef.audioOnly && (
        <div className="fixed inset-0 pointer-events-none flex flex-col items-center justify-center bg-[#06070a]/94">
          <p className="font-mono-tabular text-xl md:text-2xl font-bold tracking-widest text-[#e4e4e7]">
            - CÂMERA DESATIVADA -
          </p>
          <p className="mt-2 font-mono-tabular text-xs text-[#9ca3af]">
            SOMENTE ÁUDIO · COZINHA (CAM 6)
          </p>
        </div>
      )}

      {/* Top Bar of Monitor */}
      <div className="relative z-10 flex items-start justify-between">
        <div className="bg-[#08090d]/88 border border-white/20 px-3.5 py-2 font-mono-tabular">
          <div className="flex items-center gap-2 text-xs text-[#ef4444] font-bold">
            <Radio className="w-3.5 h-3.5" />
            <span>REC · AO VIVO</span>
          </div>
          <div className="mt-1 text-base font-bold text-white">
            {activeDef.label} — {activeDef.roomName}
          </div>
          {activeCamera === 'CAM_1C' && (
            <div className="mt-1 text-[11px] text-[#f59e0b]">
              Vigiar esta câmera atrasa o avanço do Foxy.
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="bg-[#08090d]/88 border border-white/20 px-3 py-2 font-mono-tabular text-xs text-[#e4e4e7]">
            Energia: <span className="font-bold text-[#f59e0b]">{Math.ceil(office.power)}%</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#b91c1c] hover:bg-[#991b1b] text-white text-xs font-semibold cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Fechar Monitor (Tab)</span>
          </button>
        </div>
      </div>

      {/* Bottom Right Interactive Pizzeria Minimap */}
      <div className="relative z-10 flex items-end justify-end">
        <div className="w-[340px] max-w-[90vw] bg-[#08090d]/92 border border-white/25 p-3">
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#a1a1aa] mb-2">
            <span>MAPA DE CÂMERAS · FAZBEAR PIZZA</span>
            <span>YOU: ESCRITÓRIO</span>
          </div>

          <div className="relative w-full h-[230px] bg-[#0c0e14] border border-white/15">
            {/* Simplified Architectural Floorplan SVG */}
            <svg
              viewBox="0 0 100 100"
              className="absolute inset-0 w-full h-full stroke-white/30 fill-[#151822]/75"
              strokeWidth="0.9"
            >
              {/* Show Stage */}
              <rect x="35" y="4" width="30" height="14" />
              {/* Dining Area */}
              <rect x="28" y="18" width="44" height="36" />
              {/* Backstage */}
              <rect x="6" y="16" width="22" height="17" />
              {/* Pirate Cove */}
              <rect x="6" y="33" width="22" height="19" />
              {/* Restrooms */}
              <rect x="72" y="16" width="22" height="19" />
              {/* Kitchen */}
              <rect x="72" y="35" width="22" height="22" />
              {/* West Hall */}
              <rect x="29" y="54" width="12" height="36" />
              {/* Supply Closet */}
              <rect x="10" y="63" width="19" height="16" />
              {/* East Hall */}
              <rect x="59" y="54" width="12" height="36" />
              {/* Security Office */}
              <rect x="41" y="72" width="18" height="18" className="fill-[#1e293b]/80 stroke-[#f59e0b]/70" />
            </svg>

            <span
              className="absolute text-[9px] font-mono-tabular text-[#f59e0b] font-bold -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{ left: '50%', top: '81%' }}
            >
              VOCÊ
            </span>

            {/* Clickable Camera Buttons */}
            {SECURITY_CAMERAS.map((cam) => {
              const isSelected = cam.id === activeCamera;
              return (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onSelectCamera(cam.id)}
                  style={{ left: `${cam.mapX}%`, top: `${cam.mapY}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#15803d] border-[#4ade80] text-white z-20'
                      : 'bg-[#181b26] border-white/35 text-[#d4d4d8] hover:border-white hover:bg-[#272c3d] z-10'
                  }`}
                >
                  {cam.label.replace('CAM ', '')}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});
