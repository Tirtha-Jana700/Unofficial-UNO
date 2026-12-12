import { Check, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import React from 'react';
import {
  BOARD_COLOR_SWATCHES,
  BOARD_MATERIALS,
  CARD_BACK_THEMES,
  CARD_STYLES,
  DEFAULT_CUSTOMIZATION,
  getBoardSurfaceStyle,
  type CardBackTheme,
  type TableCustomization,
} from '../shared/customization';
import type { Card } from '../shared/types';
import { UnoCard } from './UnoCard';

const PREVIEW_CARDS: Card[] = [
  { id: 'prev-1', color: 'red', value: '7' },
  { id: 'prev-2', color: 'blue', value: 'skip' },
  { id: 'prev-3', color: 'wild', value: 'wild4' },
];

interface CustomizeModalProps {
  open: boolean;
  value: TableCustomization;
  onChange: (next: TableCustomization) => void;
  onClose: () => void;
}

export const CustomizeModal: React.FC<CustomizeModalProps> = ({ open, value, onChange, onClose }) => {
  if (!open) return null;

  const update = (patch: Partial<TableCustomization>) => {
    onChange({ ...value, ...patch });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-white/14 bg-[#141B24] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with explicit Close button */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 text-[#FDE047]" />
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">Customize Board &amp; Cards</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition"
            aria-label="Close customization"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto thin-scroll space-y-6">
          {/* Live Board + Card Preview */}
          <div
            style={getBoardSurfaceStyle(value.boardMaterial, value.boardColor)}
            className="relative rounded-2xl border border-white/15 p-5 overflow-hidden shadow-inner flex flex-col items-center justify-center gap-3 min-h-[175px]"
          >
            <div className="flex items-center justify-center gap-5">
              <div className="flex flex-col items-center gap-1">
                <UnoCard faceDown size="sm" cardStyle={value.cardStyle} cardBack={value.cardBack} />
                <span className="text-[10px] font-semibold text-white/80 bg-black/45 px-2 py-0.5 rounded">Deck</span>
              </div>

              <div className="flex items-center -space-x-3">
                {PREVIEW_CARDS.map((card, i) => (
                  <div key={card.id} style={{ transform: `rotate(${(i - 1) * 7}deg)` }}>
                    <UnoCard
                      card={card}
                      size="sm"
                      cardStyle={value.cardStyle}
                      cardBack={value.cardBack}
                      turnGlow={i === 1}
                    />
                  </div>
                ))}
              </div>
            </div>
            <p className="text-[11px] font-medium text-white/85 bg-black/45 px-3 py-1 rounded-lg">
              {BOARD_MATERIALS.find((m) => m.id === value.boardMaterial)?.label} ·{' '}
              {CARD_STYLES.find((s) => s.id === value.cardStyle)?.label} · {CARD_BACK_THEMES[value.cardBack].label}
            </p>
          </div>

          {/* 1. BOARD TYPE (Wood, Iron, Felt, Marble, Carbon) */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Board Material</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {BOARD_MATERIALS.map((mat) => {
                const active = value.boardMaterial === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => update({ boardMaterial: mat.id })}
                    className={`rounded-xl border p-2 text-left transition flex flex-col gap-1.5 ${
                      active
                        ? 'border-white bg-white/10 ring-1 ring-white/50'
                        : 'border-white/10 bg-[#0D131C] hover:bg-white/[0.05]'
                    }`}
                  >
                    <div
                      style={getBoardSurfaceStyle(mat.id, value.boardColor)}
                      className="w-full h-9 rounded-lg border border-white/15 relative"
                    >
                      {active && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white text-slate-950 flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white leading-tight">{mat.label}</p>
                      <p className="text-[10px] text-slate-400 leading-tight mt-0.5">{mat.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. BOARD COLOR */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Board Color</h3>
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <span>Custom Color</span>
                <input
                  type="color"
                  value={value.boardColor}
                  onChange={(e) => update({ boardColor: e.target.value })}
                  className="w-7 h-7 rounded-lg bg-transparent border border-white/25 cursor-pointer"
                  aria-label="Pick custom board color"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {BOARD_COLOR_SWATCHES.map((swatch) => {
                const active = value.boardColor.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => update({ boardColor: swatch.hex })}
                    title={swatch.name}
                    className={`h-10 rounded-xl border transition flex items-center justify-center ${
                      active ? 'border-white ring-2 ring-white/70 scale-105' : 'border-white/15 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {active && <Check className="w-4 h-4 text-white drop-shadow" />}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="h-px bg-white/10" />

          {/* 3. CARD FACE STYLE */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#FDE047]" />
              Card Frame Style
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CARD_STYLES.map((style) => {
                const active = value.cardStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => update({ cardStyle: style.id })}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-white bg-white/12 text-white'
                        : 'border-white/10 bg-[#0D131C] text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">{style.label}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">{style.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. CARD BACK THEME */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Card Back Design</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(Object.keys(CARD_BACK_THEMES) as CardBackTheme[]).map((themeId) => {
                const theme = CARD_BACK_THEMES[themeId];
                const active = value.cardBack === themeId;
                return (
                  <button
                    key={themeId}
                    type="button"
                    onClick={() => update({ cardBack: themeId })}
                    className={`rounded-xl border p-2.5 text-center transition flex flex-col items-center gap-1.5 ${
                      active
                        ? 'border-white bg-white/12'
                        : 'border-white/10 bg-[#0D131C] hover:bg-white/[0.05]'
                    }`}
                  >
                    <span
                      className="w-7 h-7 rounded-full border-2 border-white/80 shadow flex items-center justify-center"
                      style={{ backgroundColor: theme.swatch }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-white" />}
                    </span>
                    <span className="text-[11px] font-semibold text-white leading-tight">{theme.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-white/10 bg-[#101620] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_CUSTOMIZATION })}
            className="min-h-[40px] px-3.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 rounded-xl bg-white text-slate-950 hover:bg-slate-200 text-xs font-semibold transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
