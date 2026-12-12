import { X } from 'lucide-react';
import React, { useState } from 'react';
import type { GameMode } from '../shared/types';

interface RulesModalProps {
  open: boolean;
  initialMode?: GameMode;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, initialMode = 'classic', onClose }) => {
  const [tab, setTab] = useState<GameMode>(initialMode);

  React.useEffect(() => {
    if (open) setTab(initialMode);
  }, [open, initialMode]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl border border-white/12 bg-[#141B24] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with explicit Close button */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">UNO Arena Game Rules</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition"
            aria-label="Close rules"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-white/5 border border-white/8">
            {(['classic', 'no_mercy', 'flip'] as GameMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTab(mode)}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                  tab === mode ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white'
                }`}
              >
                {mode === 'classic' ? 'Classic UNO' : mode === 'no_mercy' ? 'UNO No Mercy' : 'UNO Flip!'}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Rules Content */}
        <div className="p-6 overflow-y-auto thin-scroll space-y-5 text-sm text-slate-300 leading-relaxed">
          {tab === 'classic' && (
            <>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Classic 108-Card Deck</h3>
                <p>
                  Four colors (Red, Blue, Green, Yellow) with one 0, two each of 1–9, Skip, Reverse, and Draw Two, plus
                  four Wild and four Wild Draw Four cards. Everyone starts with 7 auto-sorted cards.
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Action &amp; Wild Cards</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li><strong className="text-white">Skip:</strong> Next player loses their turn.</li>
                  <li><strong className="text-white">Reverse:</strong> Reverses turn direction (acts as Skip in 2-player games).</li>
                  <li><strong className="text-white">Draw Two (+2):</strong> Next player draws 2 cards and loses their turn.</li>
                  <li><strong className="text-white">Wild &amp; Wild +4 Challenge:</strong> Declare the active color. On Wild +4, the next player can Accept (+4) or Challenge—if the sender had the previous color, the sender draws 4; if legal, the challenger draws 6.</li>
                </ul>
              </section>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">UNO Call &amp; Catch (+2)</h3>
                <p>
                  Press <strong className="text-white">UNO!</strong> at 1–2 cards. If you forget, the next player is
                  prompted to press <strong className="text-rose-300">Catch (+2)</strong> to deal a 2-card penalty.
                </p>
              </section>
            </>
          )}

          {tab === 'no_mercy' && (
            <>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">168-Card Brutal Deck &amp; Mercy Rule</h3>
                <p>
                  <strong className="text-rose-300">Mercy Rule (25-Card KO):</strong> Any player who holds 25 or more
                  cards at any point is immediately knocked out of the round—their profile turns gray and their cards
                  return to the deck. Win by emptying your hand or being the last player standing!
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Built-In No Mercy Mechanics</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li><strong className="text-white">Equal-or-Higher Stacking:</strong> Stack any Draw card of equal or higher value (+2 ≤ +4 ≤ +6 ≤ +10) to pass the combined penalty forward.</li>
                  <li><strong className="text-white">7-0 Hand Swap:</strong> Always on! Playing 7 swaps hands with any active player; playing 0 rotates every hand in play direction.</li>
                  <li><strong className="text-white">Draw Until Playable:</strong> Drawing keeps pulling cards until you find a playable card (or hit 25 cards and get knocked out!).</li>
                </ul>
              </section>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">No Mercy Special Cards</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li><strong className="text-white">Skip Everyone (⊘⊘):</strong> Skips all opponents so you go again immediately.</li>
                  <li><strong className="text-white">Discard All:</strong> Discards every card in your hand matching that color at once.</li>
                  <li><strong className="text-white">Colored Draw 4, Wild Reverse +4, Wild +6, Wild +10:</strong> Massive stackable draw attacks!</li>
                  <li><strong className="text-white">Wild Color Roulette:</strong> Next player reveals cards from the deck until drawing the chosen color, keeping every card drawn.</li>
                </ul>
              </section>
            </>
          )}

          {tab === 'flip' && (
            <>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Double-Sided Light &amp; Dark Deck</h3>
                <p>
                  Every card in UNO Flip! has two sides. Games begin on the <strong className="text-white">Light Side</strong>{' '}
                  (Red, Blue, Green, Yellow). Whenever anyone plays a <strong className="text-fuchsia-300">Flip</strong>{' '}
                  card, every card in every hand, the draw pile, and the discard pile flips simultaneously to the{' '}
                  <strong className="text-fuchsia-300">Dark Side</strong> (Pink, Teal, Orange, Purple)—and flips back on
                  the next Flip card!
                </p>
              </section>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Light Side Cards</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li><strong className="text-white">Draw One (+1):</strong> Next player draws 1 card and loses their turn.</li>
                  <li><strong className="text-white">Wild Draw Two (+2):</strong> Choose a Light color; next player draws 2 and skips.</li>
                  <li><strong className="text-white">Skip, Reverse, Wild, Flip:</strong> Classic flow with Light colors.</li>
                </ul>
              </section>
              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Dark Side Cards (High Stakes)</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li><strong className="text-white">Draw Five (+5):</strong> Next player draws 5 cards and loses their turn.</li>
                  <li><strong className="text-white">Skip Everyone (⊘⊘):</strong> Skips every other seat so you play again right away.</li>
                  <li><strong className="text-white">Wild Draw Color (+C):</strong> Choose a Dark color; the next player keeps drawing until they draw a card of that color and loses their turn.</li>
                  <li><strong className="text-white">Flip:</strong> Flips the entire table back to the Light Side!</li>
                </ul>
              </section>
            </>
          )}

          <section className="rounded-xl border border-white/10 bg-[#0D131C] p-3.5 space-y-2 text-xs text-slate-300">
            <h3 className="text-sm font-semibold text-white">Official Scoring &amp; Table Flow</h3>
            <ul className="space-y-1.5 list-disc pl-4">
              <li>
                <strong className="text-white">Official Remaining-Hand Score:</strong> Only the round winner earns
                points, equal to the sum of all opponents&apos; remaining cards (<strong className="text-white">0–9</strong>{' '}
                = face value, <strong className="text-white">Action / Flip</strong> = 20 pts,{' '}
                <strong className="text-white">Wilds</strong> = 50 pts).
              </li>
              <li>
                <strong className="text-white">Random Start &amp; Unique Deal:</strong> Every match selects a random
                starting player, deals unique shuffled cards to every seat, and runs a 5-second fullscreen countdown
                before Turn 1.
              </li>
              <li>
                <strong className="text-white">Auto-Draw &amp; Hand View:</strong> If you hold zero playable cards on
                your turn, cards draw automatically. Your hand stays auto-sorted with 5 cards shown at a time (scroll
                left/right or tap <strong className="text-white">All Cards</strong> to see every card at once).
              </li>
            </ul>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#0D131C] p-3.5 text-xs text-slate-400">
            <strong className="text-slate-200">Rooms &amp; Spectators:</strong> Create Public or password-protected
            Private rooms. Spectators can watch the live match and hear game sound effects, while chat, voice calls, and
            emoji reactions stay private to seated players. If a seated player leaves mid-match, their card turns gray
            and their cards shuffle back into the draw pile.
          </section>
        </div>

        {/* Footer Close Button */}
        <div className="px-6 py-3.5 border-t border-white/10 bg-[#101620] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 rounded-xl bg-white text-slate-950 hover:bg-slate-200 text-xs font-semibold transition"
          >
            Close Rules
          </button>
        </div>
      </div>
    </div>
  );
};
