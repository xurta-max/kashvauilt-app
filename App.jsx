import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Wallet,
  Trophy,
  PlusCircle,
  Users,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownLeft,
  Sparkles,
  Copy,
  Check,
  Lock,
  Crown,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './lib/supabase';

const GAMES = [
  {
    id: 'Spades',
    name: 'Spades',
    tagline: '2v2 or 1v1 Cutthroat • First to 500',
    variants: ['1v1 Cutthroat (250 pts)', '2v2 Classic (500 pts)', 'Solo Blind Nil'],
    rules: ['No Blind Nil', 'Bags Penalty (-100)', '2 Jokers High', 'Reneging = -30'],
    badge: 'POPULAR',
  },
  {
    id: 'Dominoes',
    name: 'Dominoes',
    tagline: 'All Fives / Block • Fast Paced',
    variants: ['All Fives (150 pts)', 'Block Game (100 pts)', 'Capicú Puerto Rican'],
    rules: ['Double-6 Set', 'Spinners Active', '15s Shot Clock', 'Chuchazo Bonus'],
    badge: 'HOT',
  },
  {
    id: 'Chess',
    name: 'Chess',
    tagline: 'Blitz & Bullet Skill Duels',
    variants: ['3+2 Blitz', '5+0 Blitz', '1+0 Bullet'],
    rules: ['No Takebacks', 'Auto-Claim Draw', 'FIDE Standard', 'Anti-Cheat Verified'],
    badge: 'PRO',
  },
];

const BUY_INS = [5, 10, 25, 50, 100];

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('lobby');
  const [selectedGame, setSelectedGame] = useState(GAMES[0]);
  const [selectedVariant, setSelectedVariant] = useState(GAMES[0].variants[0]);
  const [selectedRules, setSelectedRules] = useState([GAMES[0].rules[0], GAMES[0].rules[1]]);
  const [buyIn, setBuyIn] = useState(25);
  const [balance, setBalance] = useState(250.0);
  const [matches, setMatches] = useState([]);
  const [ledger, setLedger] = useState([
    {
      id: 'init-1',
      tx_type: 'VAULT_DEPOSIT',
      amount: 250.0,
      created_at: new Date().toISOString(),
    },
  ]);
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [statusBanner, setStatusBanner] = useState('');
  const [loading, setLoading] = useState(false);

  const totalPot = buyIn * 2;
  const platformFee = Number((totalPot * 0.1).toFixed(2));
  const winnerPayout = Number((totalPot - platformFee).toFixed(2));

  useEffect(() => {
    setSelectedVariant(selectedGame.variants[0]);
    setSelectedRules(selectedGame.rules.slice(0, 2));
  }, [selectedGame]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    fetchLiveData();
  }, []);

  async function fetchLiveData() {
    try {
      const { data: matchRows } = await supabase
        .from('matches')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(15);
      if (matchRows) setMatches(matchRows);

      const { data: txRows } = await supabase
        .from('ledger_transactions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(15);
      if (txRows && txRows.length > 0) setLedger(txRows);
    } catch (err) {
      console.error('Supabase fetch error:', err);
    }
  }

  function notify(msg) {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner(''), 4000);
  }

  function toggleRule(rule) {
    setSelectedRules((prev) =>
      prev.includes(rule) ? prev.filter((r) => r !== rule) : [...prev, rule]
    );
  }

  async function handleCreateMatch() {
    if (balance < buyIn) {
      notify('Insufficient Vault balance for this buy-in.');
      return;
    }

    setLoading(true);
    const room_code = generateRoomCode();
    const newMatch = {
      id: crypto.randomUUID(),
      room_code,
      game_category: selectedGame.id,
      game_variant: selectedVariant,
      house_rules: selectedRules,
      buy_in: buyIn,
      total_pot: totalPot,
      platform_fee: platformFee,
      winner_payout: winnerPayout,
      status: 'LOCKED',
      created_at: new Date().toISOString(),
    };

    const newTx = {
      id: crypto.randomUUID(),
      match_id: newMatch.id,
      tx_type: 'ESCROW_LOCK',
      amount: -buyIn,
      created_at: new Date().toISOString(),
    };

    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('matches')
        .insert([
          {
            room_code: newMatch.room_code,
            game_category: newMatch.game_category,
            game_variant: newMatch.game_variant,
            house_rules: newMatch.house_rules,
            buy_in: newMatch.buy_in,
            total_pot: newMatch.total_pot,
            platform_fee: newMatch.platform_fee,
            winner_payout: newMatch.winner_payout,
            status: 'LOCKED',
          },
        ])
        .select()
        .single();

      if (!error && data) {
        newMatch.id = data.id;
        await supabase.from('ledger_transactions').insert([
          {
            match_id: data.id,
            tx_type: 'ESCROW_LOCK',
            amount: -buyIn,
          },
        ]);
      }
    }

    setBalance((prev) => Number((prev - buyIn).toFixed(2)));
    setMatches((prev) => [newMatch, ...prev]);
    setLedger((prev) => [newTx, ...prev]);
    setLoading(false);
    setActiveTab('matches');
    notify(`Match ${room_code} locked in escrow ($${buyIn.toFixed(2)}).`);
  }

  async function handleSettleWin(match) {
    if (match.status === 'SETTLED') return;

    if (isSupabaseConfigured) {
      await supabase
        .from('matches')
        .update({ status: 'SETTLED' })
        .eq('id', match.id);

      await supabase.from('ledger_transactions').insert([
        {
          match_id: match.id,
          tx_type: 'WINNER_PAYOUT_90PCT',
          amount: Number(match.winner_payout),
        },
      ]);
    }

    const payout = Number(match.winner_payout);
    setBalance((prev) => Number((prev + payout).toFixed(2)));
    setMatches((prev) =>
      prev.map((m) => (m.id === match.id ? { ...m, status: 'SETTLED' } : m))
    );
    setLedger((prev) => [
      {
        id: crypto.randomUUID(),
        match_id: match.id,
        tx_type: 'WINNER_PAYOUT_90PCT',
        amount: payout,
        created_at: new Date().toISOString(),
      },
      ...prev,
    ]);
    notify(`Settled! +$${payout.toFixed(2)} (90% pot) credited to your Vault.`);
  }

  function handleDeposit(amount) {
    setBalance((prev) => Number((prev + amount).toFixed(2)));
    setLedger((prev) => [
      {
        id: crypto.randomUUID(),
        tx_type: 'VAULT_DEPOSIT',
        amount,
        created_at: new Date().toISOString(),
      },
      ...prev,
    ]);
    notify(`Added $${amount.toFixed(2)} to KashVault.`);
  }

  function copyCode(code) {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(''), 2000);
  }

  return (
    <div className="min-h-screen bg-[#06110B] text-slate-100 pb-24">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/60 bg-[#06110B]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/50 bg-gradient-to-br from-emerald-600 via-emerald-800 to-[#06110B] shadow-lg shadow-emerald-950">
              <span className="bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 bg-clip-text text-xl font-black tracking-tighter text-transparent">
                K
              </span>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="text-base font-extrabold tracking-tight text-white">
                  Kash<span className="text-amber-400">Vault</span>
                </h1>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {isSupabaseConfigured ? 'LIVE DB' : 'DEMO'}
                </span>
              </div>
              <p className="text-[11px] text-emerald-300/70">P2P Skill Escrow • 90% Payout</p>
            </div>
          </div>

          <button
            onClick={() => setActiveTab('vault')}
            className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-[#0D2116] px-3 py-2 text-right transition hover:border-amber-400"
          >
            <Wallet className="h-4 w-4 text-amber-400" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-emerald-300/70">Vault</div>
              <div className="text-sm font-bold text-amber-300">${balance.toFixed(2)}</div>
            </div>
          </button>
        </div>
      </header>

      {/* Notification Toast */}
      {statusBanner && (
        <div className="mx-auto mt-3 max-w-lg px-4">
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-950/90 px-3.5 py-2.5 text-xs font-medium text-emerald-200 shadow-lg">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>{statusBanner}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-lg space-y-5 px-4 pt-4">
        {activeTab === 'lobby' && (
          <>
            {/* Hero Banner */}
            <div className="relative overflow-hidden rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#0F291B] via-[#0A1C12] to-[#06110B] p-4 shadow-xl">
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                    <ShieldCheck className="h-3.5 w-3.5" /> Peer-to-Peer Skill Escrow
                  </div>
                  <h2 className="text-lg font-bold text-white">Lock Stakes. Play Clean. Win 90%.</h2>
                  <p className="text-xs text-emerald-200/75">
                    Create a verified skill room for Spades, Dominoes, or Chess with transparent 10% platform rake.
                  </p>
                </div>
                <Crown className="h-8 w-8 shrink-0 text-amber-400/80" />
              </div>

              {/* Quick Room Join */}
              <div className="mt-4 flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ENTER 6-DIGIT ROOM CODE"
                  className="w-full rounded-xl border border-emerald-800 bg-[#06110B]/90 px-3 py-2.5 text-xs font-semibold tracking-widest text-white placeholder-emerald-500/50 focus:border-amber-400 focus:outline-none"
                />
                <button
                  onClick={() => {
                    if (joinCode.length < 4) {
                      notify('Enter a valid 6-character room code.');
                      return;
                    }
                    notify(`Searching escrow room ${joinCode}...`);
                  }}
                  className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-600/20 px-4 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-600/30"
                >
                  Join Room
                </button>
              </div>
            </div>

            {/* Game Selector */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300/80">
                  1. Select Skill Arena
                </h3>
                <span className="text-[11px] text-amber-400">100% Skill Based</span>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {GAMES.map((game) => {
                  const active = selectedGame.id === game.id;
                  return (
                    <button
                      key={game.id}
                      onClick={() => setSelectedGame(game)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-amber-400 bg-gradient-to-b from-emerald-900/60 to-[#0D2116] shadow-lg shadow-amber-500/10'
                          : 'border-emerald-900/60 bg-[#0D2116]/70 hover:border-emerald-700'
                      }`}
                    >
                      <span className="inline-block rounded bg-amber-400/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                        {game.badge}
                      </span>
                      <div className="mt-2 text-sm font-extrabold text-white">{game.name}</div>
                      <div className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-emerald-200/70">
                        {game.tagline}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Variant & House Rules */}
            <section className="space-y-3 rounded-2xl border border-emerald-900/60 bg-[#0D2116] p-4">
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-emerald-300/80">
                  2. Format & House Rules ({selectedGame.name})
                </label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {selectedGame.variants.map((variant) => (
                    <button
                      key={variant}
                      onClick={() => setSelectedVariant(variant)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selectedVariant === variant
                          ? 'border-emerald-400 bg-emerald-500/20 text-white'
                          : 'border-emerald-900 bg-[#06110B] text-emerald-300/70'
                      }`}
                    >
                      {variant}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-1">
                <div className="text-[11px] font-semibold text-emerald-300/70">Agreed House Rules</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedGame.rules.map((rule) => {
                    const checked = selectedRules.includes(rule);
                    return (
                      <button
                        key={rule}
                        onClick={() => toggleRule(rule)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                          checked
                            ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                            : 'border-emerald-900/70 bg-[#06110B]/70 text-emerald-400/60'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {rule}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Buy-in & Escrow Split */}
            <section className="space-y-3 rounded-2xl border border-emerald-900/60 bg-[#0D2116] p-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-emerald-300/80">
                  3. Match Entry Buy-In
                </label>
                <span className="text-xs font-semibold text-emerald-300">1v1 Escrow</span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {BUY_INS.map((amt) => (
                  <button
                    key={amt}
                    onClick={() => setBuyIn(amt)}
                    className={`rounded-xl border py-2.5 text-xs font-extrabold transition ${
                      buyIn === amt
                        ? 'border-amber-400 bg-amber-400 text-[#06110B] shadow-md shadow-amber-500/20'
                        : 'border-emerald-900 bg-[#06110B] text-emerald-200 hover:border-emerald-700'
                    }`}
                  >
                    ${amt}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5 rounded-xl border border-emerald-900/80 bg-[#06110B] p-3 text-xs">
                <div className="flex justify-between text-emerald-200/75">
                  <span>Total Locked Pot (2 Players)</span>
                  <span className="font-semibold text-white">${totalPot.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-emerald-200/75">
                  <span>KashVault Platform Fee (10%)</span>
                  <span className="font-semibold text-emerald-400">-${platformFee.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-t border-emerald-900/70 pt-1.5 text-sm font-extrabold">
                  <span className="text-amber-300">Winner Payout (90%)</span>
                  <span className="text-amber-400">${winnerPayout.toFixed(2)}</span>
                </div>
              </div>

              <button
                onClick={handleCreateMatch}
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 py-3.5 text-sm font-black text-[#06110B] shadow-lg shadow-amber-500/20 transition hover:brightness-105 disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {loading ? 'Locking Escrow...' : `Lock $${buyIn.toFixed(2)} & Create Room`}
              </button>
            </section>
          </>
        )}

        {activeTab === 'matches' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-white">Active & Settled Escrow Rooms</h2>
              <span className="text-xs text-emerald-300/70">{matches.length} Rooms</span>
            </div>

            {matches.length === 0 ? (
              <div className="rounded-2xl border border-emerald-900/60 bg-[#0D2116] p-8 text-center">
                <Trophy className="mx-auto h-8 w-8 text-amber-400/70" />
                <p className="mt-2 text-sm font-bold text-white">No Escrow Rooms Yet</p>
                <p className="mt-1 text-xs text-emerald-200/70">
                  Create a Spades, Dominoes, or Chess challenge in the Arena tab to generate a shareable room code.
                </p>
                <button
                  onClick={() => setActiveTab('lobby')}
                  className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Create First Match
                </button>
              </div>
            ) : (
              matches.map((match) => (
                <div
                  key={match.id}
                  className="space-y-3 rounded-2xl border border-emerald-800/70 bg-[#0D2116] p-4"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-white">{match.game_category}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            match.status === 'SETTLED'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-400/20 text-amber-300'
                          }`}
                        >
                          {match.status}
                        </span>
                      </div>
                      <p className="text-xs text-emerald-200/75">{match.game_variant}</p>
                    </div>

                    <button
                      onClick={() => copyCode(match.room_code)}
                      className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-[#06110B] px-2.5 py-1.5 text-xs font-black tracking-widest text-amber-300"
                    >
                      {match.room_code}
                      {copiedCode === match.room_code ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-[#06110B] px-3 py-2 text-xs">
                    <span className="text-emerald-300/70">
                      Buy-in: <strong className="text-white">${Number(match.buy_in).toFixed(2)}</strong>
                    </span>
                    <span className="text-amber-300">
                      90% Winner Payout: <strong>${Number(match.winner_payout).toFixed(2)}</strong>
                    </span>
                  </div>

                  {match.status !== 'SETTLED' && (
                    <button
                      onClick={() => handleSettleWin(match)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-600/25 py-2.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-600/40"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                      Verify Match Win & Release ${Number(match.winner_payout).toFixed(2)}
                    </button>
                  )}
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === 'vault' && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#0F291B] to-[#06110B] p-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300/80">
                Available Vault Balance
              </div>
              <div className="mt-1 text-3xl font-black text-amber-300">${balance.toFixed(2)}</div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[25, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    onClick={() => handleDeposit(amt)}
                    className="rounded-xl border border-emerald-500/40 bg-emerald-600/20 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-600/30"
                  >
                    + Deposit ${amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300/80">
                Immutable Ledger History
              </h3>
              {ledger.map((tx) => {
                const positive = Number(tx.amount) >= 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-xl border border-emerald-900/60 bg-[#0D2116] px-3.5 py-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      {positive ? (
                        <ArrowDownLeft className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4 text-amber-400" />
                      )}
                      <div>
                        <div className="font-bold text-white">{tx.tx_type}</div>
                        <div className="text-[10px] text-emerald-300/60">
                          {new Date(tx.created_at).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                    <span className={`font-extrabold ${positive ? 'text-emerald-400' : 'text-amber-300'}`}>
                      {positive ? `+$${Number(tx.amount).toFixed(2)}` : `-$${Math.abs(Number(tx.amount)).toFixed(2)}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Bottom Mobile Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-emerald-900/70 bg-[#06110B]/95 backdrop-blur-md">
        <div className="mx-auto grid max-w-lg grid-cols-3 py-2">
          <button
            onClick={() => setActiveTab('lobby')}
            className={`flex flex-col items-center gap-1 py-1 text-[11px] font-bold ${
              activeTab === 'lobby' ? 'text-amber-400' : 'text-emerald-300/60'
            }`}
          >
            <PlusCircle className="h-5 w-5" />
            Arena
          </button>
          <button
            onClick={() => setActiveTab('matches')}
            className={`flex flex-col items-center gap-1 py-1 text-[11px] font-bold ${
              activeTab === 'matches' ? 'text-amber-400' : 'text-emerald-300/60'
            }`}
          >
            <Users className="h-5 w-5" />
            Rooms ({matches.length})
          </button>
          <button
            onClick={() => setActiveTab('vault')}
            className={`flex flex-col items-center gap-1 py-1 text-[11px] font-bold ${
              activeTab === 'vault' ? 'text-amber-400' : 'text-emerald-300/60'
            }`}
          >
            <Wallet className="h-5 w-5" />
            Vault
          </button>
        </div>
      </nav>
    </div>
  );
}
