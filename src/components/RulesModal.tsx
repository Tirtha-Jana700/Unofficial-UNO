import { X } from 'lucide-react';
import React, { useState } from 'react';
import type { GameMode } from '../shared/types';

interface RulesModalProps {
  open: boolean;
  initialMode?: GameMode;
  onClose: () => void;
}

type RulesTab = GameMode | 'compare';

export const RulesModal: React.FC<RulesModalProps> = ({ open, initialMode = 'classic', onClose }) => {
  const [tab, setTab] = useState<RulesTab>(initialMode);

  React.useEffect(() => {
    if (open) setTab(initialMode);
  }, [open, initialMode]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-white/12 bg-[#141B24] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with explicit Close button */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold tracking-wide text-white">
              UNO Complete Rule Book
            </h2>
            <p className="text-[11px] text-slate-400">
              Official Mattel rules for Classic UNO, UNO Show &apos;Em No Mercy &amp; UNO Flip!
            </p>
          </div>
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
        <div className="px-5 sm:px-6 pt-3.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-white/5 border border-white/8">
            {(['classic', 'no_mercy', 'flip', 'compare'] as RulesTab[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setTab(item)}
                className={`min-h-[36px] rounded-lg text-xs font-semibold transition px-2 ${
                  tab === item ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-300 hover:text-white'
                }`}
              >
                {item === 'classic'
                  ? 'Classic UNO'
                  : item === 'no_mercy'
                  ? 'No Mercy'
                  : item === 'flip'
                  ? 'UNO Flip!'
                  : 'Compare & Draw'}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Rules Content */}
        <div className="p-5 sm:p-6 overflow-y-auto thin-scroll space-y-5 text-sm text-slate-300 leading-relaxed">
          {tab === 'classic' && (
            <>
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <h3 className="text-base font-semibold text-white">1. Classic UNO (108 Cards)</h3>
                  <span className="text-[11px] font-mono text-amber-300">2–10 players · 7 cards · First to 500 pts</span>
                </div>
                <p>
                  Four colors (Red, Yellow, Green, Blue) with one <strong className="text-white">0</strong> and two each
                  of <strong className="text-white">1–9</strong>, <strong className="text-white">Draw Two</strong>,{' '}
                  <strong className="text-white">Reverse</strong>, and <strong className="text-white">Skip</strong>, plus
                  four <strong className="text-white">Wild</strong> and four{' '}
                  <strong className="text-white">Wild Draw Four</strong> cards.
                </p>
              </section>

              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Taking a Turn &amp; Opening Card</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li>
                    Match the top discard by <strong className="text-white">color, number, or symbol</strong>, or play a
                    Wild card. If you have no playable card, draw <strong className="text-white">1 card</strong>—play it
                    immediately if it fits, otherwise keep it and pass.
                  </li>
                  <li>
                    <strong className="text-white">No Stacking (Official Default):</strong> Draw Two and Wild Draw Four
                    cannot be stacked unless the host enables custom stacking.
                  </li>
                  <li>
                    <strong className="text-white">Very First Card Turned Up:</strong> Draw Two hits the first player (+2
                    &amp; skip); Reverse flips direction immediately; Skip skips the first player; Wild lets the first
                    player pick the starting color; Wild Draw Four is shuffled back and redrawn.
                  </li>
                </ul>
              </section>

              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Action Cards &amp; Wild Draw Four Challenge</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li>
                    <strong className="text-white">Draw Two (+2):</strong> Next player draws 2 cards and loses their turn.
                  </li>
                  <li>
                    <strong className="text-white">Reverse:</strong> Reverses direction (acts as a Skip in 2-player games).
                  </li>
                  <li>
                    <strong className="text-white">Skip:</strong> Next player loses their turn.
                  </li>
                  <li>
                    <strong className="text-white">Wild:</strong> Playable anytime; choose the continuing color.
                  </li>
                  <li>
                    <strong className="text-white">Wild Draw Four (+4):</strong> Legal only when holding{' '}
                    <strong className="text-white">no card of the color currently in play</strong>. Next player may{' '}
                    <strong className="text-white">Accept (+4 &amp; skip)</strong> or{' '}
                    <strong className="text-amber-300">Challenge</strong>: if guilty, the offender draws 4 and the
                    challenger plays; if innocent, the challenger draws <strong className="text-rose-300">6 cards</strong>{' '}
                    and loses their turn.
                  </li>
                </ul>
              </section>

              <section className="rounded-xl border border-white/10 bg-[#0D131C] p-3.5 space-y-2 text-xs">
                <h4 className="text-sm font-semibold text-white">Classic UNO Scoring &amp; Going Out</h4>
                <p>
                  Shout <strong className="text-white">UNO!</strong> when down to 1 card (caught = +2 penalty). If the
                  final card played is a <strong className="text-white">Draw Two</strong> or{' '}
                  <strong className="text-white">Wild Draw Four</strong>, the next player still draws those cards and they
                  count toward the winner&apos;s score. First to <strong className="text-amber-300">500 points</strong>{' '}
                  wins.
                </p>
                <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                  <div className="rounded-lg bg-white/5 px-2.5 py-2">
                    <div className="text-slate-400">Numbers 0–9</div>
                    <div className="font-mono font-bold text-white">Face value</div>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-2">
                    <div className="text-slate-400">Draw 2, Rev, Skip</div>
                    <div className="font-mono font-bold text-white">20 pts each</div>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-2">
                    <div className="text-slate-400">Wild, Wild +4</div>
                    <div className="font-mono font-bold text-white">50 pts each</div>
                  </div>
                </div>
              </section>
            </>
          )}

          {tab === 'no_mercy' && (
            <>
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <h3 className="text-base font-semibold text-white">2. UNO Show &apos;Em No Mercy (168 Cards)</h3>
                  <span className="text-[11px] font-mono text-rose-300">2–6 official · 25-Card KO · 1000 pts</span>
                </div>
                <p>
                  Two ways to win: be the first to play your <strong className="text-white">final card</strong> (wins
                  immediately), or be the <strong className="text-rose-300">last player standing</strong> after everyone
                  else is knocked out by the Mercy Rule. The opening discard card is always a number card (action/wild
                  cards are ignored and redrawn).
                </p>
              </section>

              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">The Four Special Rules</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li>
                    <strong className="text-white">1. Stacking (+2 ≤ +4 ≤ +6 ≤ +10):</strong> Stack any Draw card of{' '}
                    <strong className="text-white">equal or higher value</strong> to add to the total and pass the penalty
                    forward. Whoever cannot stack draws the entire total and loses their turn.
                  </li>
                  <li>
                    <strong className="text-rose-300">2. Mercy Rule (25+ Cards = KO):</strong> The moment you hold 25 or
                    more cards, you are knocked out! Your hand is set aside and reshuffled into the Draw pile only when
                    the Draw pile runs empty.
                  </li>
                  <li>
                    <strong className="text-white">3. 7s Swap:</strong> Playing any <strong className="text-white">7</strong>{' '}
                    forces you to swap your entire hand with another active player of your choice.
                  </li>
                  <li>
                    <strong className="text-white">4. 0s Pass:</strong> Playing any <strong className="text-white">0</strong>{' '}
                    rotates every active player&apos;s hand to the next player in the current direction of play.
                  </li>
                </ul>
              </section>

              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">Draw Until Playable &amp; Brutal Action Cards</h3>
                <ul className="space-y-1.5 list-disc pl-5">
                  <li>
                    <strong className="text-white">Draw Until Playable (Mandatory Play):</strong> With no playable card,
                    keep drawing until you find one—then you <strong className="text-white">must play that card</strong>.
                  </li>
                  <li>
                    <strong className="text-white">Discard All:</strong> Discards every card in your hand matching that
                    color all at once.
                  </li>
                  <li>
                    <strong className="text-white">Skip Everyone (⊘⊘):</strong> Skips all opponents so you take another
                    turn immediately.
                  </li>
                  <li>
                    <strong className="text-white">Draw 2, Draw 4, Wild +6, Wild +10:</strong> Stackable draw attacks.
                  </li>
                  <li>
                    <strong className="text-amber-300">Wild Reverse Draw 4:</strong> Reverses direction and hits the next
                    player in the new direction for +4.{' '}
                    <strong className="text-white">In 2-player games, it skips your opponent and hits YOU for +4</strong>—unless
                    you stack an equal-or-higher draw card (+4, +6, +10) to bounce it back!
                  </li>
                  <li>
                    <strong className="text-amber-300">Wild Color Roulette:</strong> The{' '}
                    <strong className="text-white">next player (victim)</strong> chooses a color, then reveals cards from
                    the Draw pile until a card of that color appears (<strong className="text-white">Wild cards do not count</strong>).
                    They add every revealed card to their hand and lose their turn.
                  </li>
                </ul>
              </section>

              <section className="rounded-xl border border-white/10 bg-[#0D131C] p-3.5 space-y-2 text-xs">
                <h4 className="text-sm font-semibold text-white">No Mercy Official Scoring (Target: 1000 Points)</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                  <div className="rounded-lg bg-white/5 px-2.5 py-2">
                    <div className="text-slate-400">Numbers 0–9</div>
                    <div className="font-mono font-bold text-white">Face value</div>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-2">
                    <div className="text-slate-400">Colored Actions</div>
                    <div className="font-mono font-bold text-white">20 pts each</div>
                  </div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-2">
                    <div className="text-slate-400">All Wilds</div>
                    <div className="font-mono font-bold text-white">50 pts each</div>
                  </div>
                  <div className="rounded-lg bg-rose-500/15 border border-rose-400/25 px-2.5 py-2">
                    <div className="text-rose-200">Per Mercy KO</div>
                    <div className="font-mono font-bold text-rose-300">+250 bonus</div>
                  </div>
                </div>
                <p className="text-slate-400">
                  Knocked-out players&apos; hands are ignored—instead the round winner receives{' '}
                  <strong className="text-rose-300">+250 points per player knocked out by Mercy</strong>.
                </p>
              </section>
            </>
          )}

          {tab === 'flip' && (
            <>
              <section>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <h3 className="text-base font-semibold text-white">3. UNO Flip! (112 Double-Sided Cards)</h3>
                  <span className="text-[11px] font-mono text-fuchsia-300">2–10 players · 1–9 only (no 0s) · 500 pts</span>
                </div>
                <p>
                  Every card has a <strong className="text-white">Light Side</strong> (Blue, Green, Red, Yellow) and a{' '}
                  <strong className="text-fuchsia-300">Dark Side</strong> (Pink, Teal, Orange, Purple). Rounds begin on
                  the Light Side. If you have no playable card, draw 1 card and play it if it fits.
                </p>
              </section>

              <section>
                <h3 className="text-base font-semibold text-white mb-1.5">How to Flip (Official Sequence)</h3>
                <p>
                  When a <strong className="text-fuchsia-300">Flip</strong> card is played: (1) the{' '}
                  <strong className="text-white">Discard pile flips over</strong> (the Flip card just played goes to the
                  bottom), (2) the <strong className="text-white">Draw pile flips</strong>, and (3){' '}
                  <strong className="text-white">everyone flips their hand</strong>. If the new top discard card is an
                  action card, its action is <strong className="text-white">ignored</strong>; if it is a{' '}
                  <strong className="text-white">Wild</strong>, the player who played the Flip card chooses the color.
                  Opening Wild Draw Two or Flip cards are returned and redrawn.
                </p>
              </section>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-3.5 space-y-1.5 text-xs">
                  <h4 className="text-sm font-semibold text-amber-200">Light Side Action Cards</h4>
                  <ul className="space-y-1 list-disc pl-4">
                    <li><strong className="text-white">Draw One (+1):</strong> Next player draws 1 &amp; skips.</li>
                    <li><strong className="text-white">Reverse / Skip / Wild / Flip:</strong> Standard Light actions.</li>
                    <li>
                      <strong className="text-white">Wild Draw Two (+2):</strong> Legal only with no card of the active
                      color. Challengeable: Win = offender draws 2; Lose = challenger draws{' '}
                      <strong className="text-rose-300">4</strong> &amp; skips.
                    </li>
                  </ul>
                </section>

                <section className="rounded-xl border border-fuchsia-400/25 bg-fuchsia-500/8 p-3.5 space-y-1.5 text-xs">
                  <h4 className="text-sm font-semibold text-fuchsia-200">Dark Side Action Cards</h4>
                  <ul className="space-y-1 list-disc pl-4">
                    <li><strong className="text-white">Draw Five (+5):</strong> Next player draws 5 &amp; skips.</li>
                    <li><strong className="text-white">Skip Everyone (⊘⊘):</strong> Skips everyone; you go again!</li>
                    <li>
                      <strong className="text-white">Wild Draw Color (+C):</strong> Choose a Dark color; next player draws
                      until that color appears &amp; skips. Challengeable: Win = offender draws until color; Lose =
                      challenger draws <strong className="text-rose-300">until color + 2 extra</strong> &amp; skips.
                    </li>
                  </ul>
                </section>
              </div>

              <section className="rounded-xl border border-white/10 bg-[#0D131C] p-3.5 space-y-2 text-xs">
                <h4 className="text-sm font-semibold text-white">UNO Flip! Scoring (Active Side at Round End · 500 Pts)</h4>
                <p>
                  If the final card is Draw One, Draw Five, Wild Draw Two, or Wild Draw Color, the next player still draws
                  those cards before points are tallied.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">1–9 Numbers: <strong className="text-white">Face</strong></div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">Draw One: <strong className="text-white">10 pts</strong></div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">Draw 5, Rev, Skip, Flip: <strong className="text-white">20 pts</strong></div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">Skip Everyone: <strong className="text-white">30 pts</strong></div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">Wild: <strong className="text-white">40 pts</strong></div>
                  <div className="rounded-lg bg-white/5 px-2.5 py-1.5">Wild +2 / Wild Color: <strong className="text-white">50 / 60 pts</strong></div>
                </div>
              </section>
            </>
          )}

          {tab === 'compare' && (
            <>
              <section>
                <h3 className="text-base font-semibold text-white mb-2">Rules at a Glance</h3>
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0D131C]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 bg-white/5 text-slate-200">
                        <th className="px-3 py-2 font-semibold">Rule</th>
                        <th className="px-3 py-2 font-semibold">Classic UNO</th>
                        <th className="px-3 py-2 font-semibold">No Mercy</th>
                        <th className="px-3 py-2 font-semibold">UNO Flip!</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 text-slate-300">
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Deck</td>
                        <td className="px-3 py-2">108 cards (0–9)</td>
                        <td className="px-3 py-2">168 cards (0–9; 7 swap, 0 pass)</td>
                        <td className="px-3 py-2">112 double-sided (1–9 only)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Target Score</td>
                        <td className="px-3 py-2">500 pts</td>
                        <td className="px-3 py-2">1000 pts (+250/KO)</td>
                        <td className="px-3 py-2">500 pts</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Stacking</td>
                        <td className="px-3 py-2">No (official)</td>
                        <td className="px-3 py-2 text-amber-300 font-semibold">Yes (equal or higher)</td>
                        <td className="px-3 py-2">No (official)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Challenges</td>
                        <td className="px-3 py-2">Wild Draw Four</td>
                        <td className="px-3 py-2">None</td>
                        <td className="px-3 py-2">Wild +2 &amp; Wild Draw Color</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Elimination</td>
                        <td className="px-3 py-2">No</td>
                        <td className="px-3 py-2 text-rose-300 font-semibold">25+ cards = KO</td>
                        <td className="px-3 py-2">No</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section>
                <h3 className="text-base font-semibold text-white mb-2">Master &ldquo;How Many Cards Do I Draw?&rdquo; Chart</h3>
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0D131C]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 bg-white/5 text-slate-200">
                        <th className="px-3 py-2 font-semibold">Situation</th>
                        <th className="px-3 py-2 font-semibold">Classic UNO</th>
                        <th className="px-3 py-2 font-semibold">No Mercy</th>
                        <th className="px-3 py-2 font-semibold">UNO Flip!</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8 text-slate-300">
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">No playable card</td>
                        <td className="px-3 py-2">1 card (play if it fits)</td>
                        <td className="px-3 py-2">Draw until playable, then play it</td>
                        <td className="px-3 py-2">1 card (play if it fits)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Smallest draw card</td>
                        <td className="px-3 py-2">Draw Two: 2</td>
                        <td className="px-3 py-2">Draw 2: 2 (stackable)</td>
                        <td className="px-3 py-2">Draw One: 1 (Light)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Bigger draw cards</td>
                        <td className="px-3 py-2">Wild Draw Four: 4</td>
                        <td className="px-3 py-2">Draw 4 / Rev +4: 4 · +6: 6 · +10: 10 (stacks!)</td>
                        <td className="px-3 py-2">Wild +2: 2 (Light) · Draw Five: 5 (Dark)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Color-hunt card</td>
                        <td className="px-3 py-2">None</td>
                        <td className="px-3 py-2">Wild Color Roulette (victim picks; Wilds don&apos;t count)</td>
                        <td className="px-3 py-2">Wild Draw Color (caster picks color)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Wrong / Right challenge</td>
                        <td className="px-3 py-2">6 cards / 0 (offender draws 4)</td>
                        <td className="px-3 py-2">No challenges</td>
                        <td className="px-3 py-2">4 or color+2 / 0 (offender takes penalty)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Forgot &ldquo;UNO!&rdquo;</td>
                        <td className="px-3 py-2">2 cards</td>
                        <td className="px-3 py-2">2 cards</td>
                        <td className="px-3 py-2">2 cards</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Last card is a draw card</td>
                        <td className="px-3 py-2">Next player draws 2/4 (counts in score)</td>
                        <td className="px-3 py-2">Final-card player wins immediately</td>
                        <td className="px-3 py-2">Next player draws 1/2/5/color (counts in score)</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-white">Draw pile empties</td>
                        <td className="px-3 py-2">Reshuffle Discard pile</td>
                        <td className="px-3 py-2">Reshuffle Discard + set-aside Mercy hands</td>
                        <td className="px-3 py-2">Reshuffle Discard pile</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          <section className="rounded-xl border border-white/10 bg-[#0D131C] p-3.5 text-xs text-slate-400">
            <strong className="text-slate-200">Table Controls &amp; Rooms:</strong> Every match picks a random starting
            player, deals unique shuffled cards, and runs a 5-second fullscreen countdown before Turn 1. If you hold no
            playable cards on your turn, cards draw automatically. Swipe or use the arrows to browse 5 hand cards at a
            time, or tap <strong className="text-slate-200">All Cards</strong> to view your full hand.
          </section>
        </div>

        {/* Footer Close Button */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-white/10 bg-[#101620] flex justify-end">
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
