/* frontend/src/app/garage/components/SpecsDisplay.tsx */
"use client";

import { EnrichedMobileSuit, TERRAIN_KEYS } from "@/utils/rankUtils";
import { STATUS_LABELS } from "@/utils/displayUtils";

interface SpecsDisplayProps {
  selectedMs: EnrichedMobileSuit;
}

export default function SpecsDisplay({ selectedMs }: SpecsDisplayProps) {
  return (
    <div>
      {/* Terrain Adaptability */}
      <div className="mb-4 p-3 bg-gray-900 rounded border border-green-800">
        <h4 className="text-sm font-bold mb-2 text-green-400">地形適正</h4>
        <div className="grid grid-cols-5 gap-1 sm:gap-2">
          {TERRAIN_KEYS.map((env) => {
            const info = selectedMs.display.terrain[env];
            return (
              <div key={env} className="py-2 bg-gray-800 rounded text-center">
                <info.icon className="w-5 h-5 mx-auto mb-1" />
                <div className="text-[10px] sm:text-xs text-gray-400 mb-1 whitespace-nowrap">{info.label}</div>
                <div className={`text-lg font-bold ${info.colorClass}`}>{info.rank}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Combat Aptitude */}
      <div className="mb-4 p-3 bg-gray-900 rounded">
        <h4 className="text-sm font-bold mb-2 text-red-400">
          戦闘適性
        </h4>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-gray-400">{STATUS_LABELS.melee_aptitude}:</span>
            <span className="ml-2 font-bold text-red-400">
              ×{(selectedMs.melee_aptitude ?? 1.0).toFixed(1)}
            </span>
          </div>
          <div>
            <span className="text-gray-400">{STATUS_LABELS.shooting_aptitude}:</span>
            <span className="ml-2 font-bold text-blue-400">
              ×{(selectedMs.shooting_aptitude ?? 1.0).toFixed(1)}
            </span>
          </div>
          <div>
            <span className="text-gray-400">{STATUS_LABELS.accuracy_bonus}:</span>
            <span className="ml-2 font-bold text-green-400">
              {(selectedMs.accuracy_bonus ?? 0.0) >= 0 ? "+" : ""}{(selectedMs.accuracy_bonus ?? 0.0).toFixed(1)}%
            </span>
          </div>
          <div>
            <span className="text-gray-400">{STATUS_LABELS.evasion_bonus}:</span>
            <span className="ml-2 font-bold text-yellow-400">
              {(selectedMs.evasion_bonus ?? 0.0) >= 0 ? "+" : ""}{(selectedMs.evasion_bonus ?? 0.0).toFixed(1)}%
            </span>
          </div>
        </div>
      </div>

      {/* Mobility Detail */}
      <div className="mb-4 p-3 bg-gray-900 rounded">
        <h4 className="text-sm font-bold mb-2 text-purple-400">
          機動性詳細
        </h4>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-gray-400">{STATUS_LABELS.acceleration_bonus}:</span>
            <span className="ml-2 font-bold text-purple-400">
              ×{(selectedMs.acceleration_bonus ?? 1.0).toFixed(1)}
            </span>
          </div>
          <div>
            <span className="text-gray-400">{STATUS_LABELS.turning_bonus}:</span>
            <span className="ml-2 font-bold text-purple-400">
              ×{(selectedMs.turning_bonus ?? 1.0).toFixed(1)}
            </span>
          </div>
        </div>
      </div>

      {/* Energy & Propellant */}
      <div className="mb-4 p-3 bg-gray-900 rounded">
        <h4 className="text-sm font-bold mb-2 text-cyan-400">
          エネルギー・推進剤
        </h4>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-gray-400">{STATUS_LABELS.max_en}:</span>
            <span className="ml-2 font-bold text-cyan-400">
              {selectedMs.max_en || 1000}
            </span>
          </div>
          <div>
            <span className="text-gray-400">{STATUS_LABELS.en_recovery}:</span>
            <span className="ml-2 font-bold text-cyan-400">
              {selectedMs.en_recovery ?? 100}/秒
            </span>
          </div>
          <div>
            <span className="text-gray-400">{STATUS_LABELS.max_propellant}:</span>
            <span className="ml-2 font-bold text-purple-400">
              {selectedMs.max_propellant || 1000}
            </span>
          </div>
        </div>
      </div>

      {/* Resistance */}
      <div className="mb-4 p-3 bg-gray-900 rounded">
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-gray-400">{STATUS_LABELS.beam_resistance}:</span>
            <span className="ml-2 font-bold text-blue-400">
              {((selectedMs.beam_resistance || 0) * 100).toFixed(0)}%
            </span>
          </div>
          <div>
            <span className="text-gray-400">{STATUS_LABELS.physical_resistance}:</span>
            <span className="ml-2 font-bold text-yellow-400">
              {((selectedMs.physical_resistance || 0) * 100).toFixed(0)}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
