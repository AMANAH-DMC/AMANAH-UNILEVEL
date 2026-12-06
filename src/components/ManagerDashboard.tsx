import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Wallet, CheckCircle2, Clock3, AlertCircle, LogOut, Users, Network, Award, UserRound } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { MonthlyActivityCard } from './ProductCodePanels';
import { DashboardProductHero, DashboardSidebar } from './DashboardDesignSystem';

type Profile = {
  id: string;
  member_number: string;
  full_name: string;
  role: string;
  account_status: string;
};

type DownlineMember = { id: string; member_number: string | null; full_name: string; role: string; account_status: string; joined_at: string; level_number?: number; personal_pv: number };
type ManagerDashboardData = { profile: Profile & { email?: string | null; mobile_number?: string | null; rank?: string; joined_at?: string }; sponsor: { id: string; member_number: string | null; full_name: string; role: string; account_status: string } | null; personal_pv: number; group_pv: number; direct_referral_count: number; direct_referrals: DownlineMember[]; downline: DownlineMember[]; level_totals: { level_number: number; member_count: number; group_pv: number }[]; pv_basis: string };

type CommissionSummary = {
  unilevel_approved: number;
  positional_approved: number;
  already_claimed: number;
  available_commission: number;
  withdrawal_threshold: number;
  eligible_to_withdraw: boolean;
};

type ManagerRankProgress = { personal_pv:number; group_pv:number; earned_rank:string; countdown_active:boolean; accumulation_ends_at:string; jmo:{personal_target:number;group_target:number;personal_progress:number;group_progress:number;qualified:boolean;qualified_at:string|null}; smo:{personal_target:number;group_target:number;personal_progress:number;group_progress:number;qualified:boolean;qualified_at:string|null} };
type LeadershipBonusRow = { month_start: string; branch_id: string; branch_name: string; operator_count: number; paid_purchase_count: number; paid_purchase_amount: number; leadership_bonus: number };

type WithdrawalRow = {
  id: string;
  requested_amount: number;
  status: string;
  requested_at: string;
  processed_at: string | null;
  payment_method: string | null;
  payment_reference: string | null;
  payment_notes: string | null;
  paid_amount: number | null;
  paid_at: string | null;
  receipt_confirmed_at: string | null;
};

const money = (value: number | string | null | undefined) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(value || 0));

export default function ManagerDashboard({ profile, onSignOut }: { profile: Profile; onSignOut: () => void }) {
  const [dashboard, setDashboard] = useState<ManagerDashboardData | null>(null);
  const [summary, setSummary] = useState<CommissionSummary | null>(null);
  const [history, setHistory] = useState<WithdrawalRow[]>([]);
  const [leadershipBonus, setLeadershipBonus] = useState<LeadershipBonusRow[]>([]);
  const [rankProgress, setRankProgress] = useState<ManagerRankProgress | null>(null);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError('');
    try {
      const [dashboardResult, summaryResult, historyResult, bonusResult, rankResult] = await Promise.all([
        supabase.rpc('get_manager_dashboard'),
        supabase.rpc('get_member_commission_summary'),
        supabase.rpc('get_member_withdrawal_history'),
        supabase.rpc('get_manager_leadership_bonus'),
        supabase.rpc('get_manager_rank_progress'),
      ]);
      if (dashboardResult.error) throw dashboardResult.error;
      if (summaryResult.error) throw summaryResult.error;
      if (historyResult.error) throw historyResult.error;
      if (bonusResult.error) throw bonusResult.error;
      if (rankResult.error) throw rankResult.error;
      setDashboard(dashboardResult.data as ManagerDashboardData);
      const row = Array.isArray(summaryResult.data) ? summaryResult.data[0] : summaryResult.data;
      setSummary(row || null);
      setHistory((historyResult.data || []) as WithdrawalRow[]);
      setLeadershipBonus((bonusResult.data || []) as LeadershipBonusRow[]);
      setRankProgress((rankResult.data || null) as ManagerRankProgress | null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load commission information.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const requestWithdrawal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !summary) return;
    const requested = Number(amount);
    if (!Number.isFinite(requested) || requested <= 0) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('request_commission_withdrawal', { p_amount: requested });
      if (rpcError) throw rpcError;
      setAmount('');
      setNotice('Your commission withdrawal request has been submitted for Admin review.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit withdrawal request.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmReceipt = async (id: string) => {
    if (!supabase || !window.confirm('Confirm that you have received this external payment?')) return;
    setError('');
    setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('confirm_commission_receipt', { p_withdrawal_id: id });
      if (rpcError) throw rpcError;
      if (data !== true) throw new Error('Receipt could not be confirmed. Refresh and check the request status.');
      setNotice('Receipt confirmation recorded.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm receipt.');
    }
  };

  return (
    <main className="amanah-dashboard min-h-screen bg-slate-100 pt-20">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-5 lg:flex-row px-4 py-6 sm:px-6 lg:px-8"><DashboardSidebar role="Manager" onSignOut={onSignOut} /><div id="dashboard-content" className="min-w-0 flex-1 space-y-6"><DashboardProductHero />
        <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">JP MARKETING Manager Portal</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Welcome, {profile.full_name}</h1>
            <p className="text-sm text-slate-500">{profile.member_number} · Manager</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
            <button onClick={onSignOut} className="inline-flex items-center gap-2 rounded-xl bg-emerald-950 px-4 py-2.5 text-sm font-semibold text-white"><LogOut className="h-4 w-4" /> Sign out</button>
          </div>
        </header>

        {error && <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
        {notice && <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

        <MonthlyActivityCard />

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold text-slate-900">Unilevel rank progression</h2><p className="mt-1 text-sm text-slate-500">Manager rank qualification follows the same Distributor thresholds, including paid purchase PV in your ten-level network.</p></div><div className="text-right"><p className="text-xs uppercase text-slate-500">Rank achieved</p><p className="text-xl font-black text-emerald-950">{rankProgress?.earned_rank||'Regular Member'}</p></div></div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {(['jmo','smo'] as const).map((key)=>{const rank=rankProgress?.[key];return <article key={key} className="rounded-xl bg-slate-50 p-4"><h3 className="font-bold text-slate-900">{key.toUpperCase()} qualification</h3><p className="mt-1 text-xs text-slate-500">Personal {Number(rank?.personal_pv||0).toLocaleString('en-PH')} / {Number(rank?.personal_target||0).toLocaleString('en-PH')} PV · Group {Number(rankProgress?.group_pv||0).toLocaleString('en-PH')} / {Number(rank?.group_target||0).toLocaleString('en-PH')} PV</p><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-700" style={{width:`${Math.min(100,Number(rank?.personal_progress||0))}%`}}/></div><p className="mt-2 text-xs text-slate-600">Personal {Number(rank?.personal_progress||0).toFixed(1)}% · Group {Number(rank?.group_progress||0).toFixed(1)}%</p><p className="mt-1 text-xs font-semibold">{rank?.qualified?'Qualified':'In progress'}</p></article>})}
          </div>
          {rankProgress?.accumulation_ends_at&&<p className="mt-3 text-xs text-slate-500">Qualification window ends {new Date(rankProgress.accumulation_ends_at).toLocaleDateString('en-PH')}.</p>}
        </section>

        {(() => {
          const monthParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
          const currentMonth = `${monthParts.find(p => p.type === 'year')?.value}-${monthParts.find(p => p.type === 'month')?.value}-01`;
          const currentRows = leadershipBonus.filter(row => row.month_start === currentMonth);
          const currentTotal = currentRows.reduce((sum, row) => sum + Number(row.leadership_bonus || 0), 0);
          return <section id="leadership-bonus" className="space-y-4">
            <article className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-bold text-slate-900">Leadership Bonus · 9%</h2><p className="mt-1 text-sm text-slate-500">Separate from Unilevel. Paid Branch Operator purchases in branches assigned to you.</p></div>
                <div className="text-right"><p className="text-xs font-semibold uppercase text-emerald-800">This month</p><p className="mt-1 text-2xl font-black text-emerald-950">{money(currentTotal)}</p></div>
              </div>
            </article>
            <article className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 p-5"><h3 className="font-bold text-slate-900">Leadership Bonus history</h3><p className="mt-1 text-xs text-slate-500">Monthly branch detail · last 12 Manila calendar months · paid purchases only</p></div>
              <table className="w-full min-w-[750px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Month</th><th className="px-4 py-3">Branch</th><th className="px-4 py-3">Operators</th><th className="px-4 py-3">Paid purchases</th><th className="px-4 py-3 text-right">Purchase total</th><th className="px-4 py-3 text-right">9% bonus</th></tr></thead><tbody className="divide-y divide-slate-100">{leadershipBonus.map((row, i) => <tr key={row.branch_id + row.month_start + i}><td className="px-4 py-3">{new Date(row.month_start + 'T00:00:00').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' })}</td><td className="px-4 py-3 font-medium">{row.branch_name}</td><td className="px-4 py-3">{row.operator_count}</td><td className="px-4 py-3">{row.paid_purchase_count}</td><td className="px-4 py-3 text-right tabular-nums">{money(row.paid_purchase_amount)}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{money(row.leadership_bonus)}</td></tr>)}{!loading && leadershipBonus.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No assigned branches yet. Admin must assign branches to your Manager account.</td></tr>}</tbody></table>
            </article>
          </section>;
        })()}

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <a href="#account" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"><article className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-slate-500"><UserRound className="h-4 w-4" /><span className="text-xs font-semibold uppercase tracking-wide">Personal PV</span></div>
            <p className="mt-3 text-3xl font-extrabold text-emerald-950 tabular-nums">{loading ? '—' : Number(dashboard?.personal_pv || 0).toLocaleString('en-PH')}</p>
            <p className="mt-1 text-xs text-slate-500">From paid purchases</p>
          </article></a>
          <a href="#network" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"><article className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-slate-500"><Network className="h-4 w-4" /><span className="text-xs font-semibold uppercase tracking-wide">Group PV</span></div>
            <p className="mt-3 text-3xl font-extrabold text-emerald-950 tabular-nums">{loading ? '—' : Number(dashboard?.group_pv || 0).toLocaleString('en-PH')}</p>
            <p className="mt-1 text-xs text-slate-500">Personal PV plus levels 1–10</p>
          </article></a>
          <a href="#network" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"><article className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-slate-500"><Users className="h-4 w-4" /><span className="text-xs font-semibold uppercase tracking-wide">Direct Referrals</span></div>
            <p className="mt-3 text-3xl font-extrabold text-emerald-950 tabular-nums">{loading ? '—' : dashboard?.direct_referral_count ?? 0}</p>
            <p className="mt-1 text-xs text-slate-500">Personally sponsored members</p>
          </article></a>
          <a href="#account" className="block rounded-2xl outline-none transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2"><article className="h-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-slate-500"><Award className="h-4 w-4" /><span className="text-xs font-semibold uppercase tracking-wide">Current Rank</span></div>
            <p className="mt-3 text-xl font-extrabold capitalize text-emerald-950">{dashboard?.profile?.rank?.replaceAll('_', ' ') || 'Regular Member'}</p>
            <p className="mt-1 text-xs text-slate-500">Rank qualification rules pending configuration</p>
          </article></a>
        </section>

        <section id="account" className="grid gap-6 lg:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">My account</h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Member number</dt><dd className="font-semibold text-right">{dashboard?.profile?.member_number || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Email</dt><dd className="font-semibold text-right break-all">{dashboard?.profile?.email || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Mobile</dt><dd className="font-semibold text-right">{dashboard?.profile?.mobile_number || '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-slate-500">Status</dt><dd className="font-semibold capitalize">{dashboard?.profile?.account_status || '—'}</dd></div>
            </dl>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
            <h2 className="font-bold text-slate-900">My sponsor</h2>
            {dashboard?.sponsor ? <div className="mt-4 rounded-xl bg-slate-50 p-4"><p className="font-bold text-slate-900">{dashboard.sponsor.full_name}</p><p className="mt-1 text-sm text-slate-500">{dashboard.sponsor.member_number || 'Member number unavailable'} · {dashboard.sponsor.role.replaceAll('_', ' ')}</p></div> : <p className="mt-4 text-sm text-slate-500">No sponsor is recorded for this account.</p>}
          </article>
        </section>

        <section id="network" className="grid gap-6 lg:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-5"><h2 className="font-bold text-slate-900">Direct referrals</h2><p className="mt-1 text-xs text-slate-500">Members directly sponsored by you</p></div>
            <div className="divide-y divide-slate-100">
              {(dashboard?.direct_referrals || []).map((member) => <div key={member.id} className="flex items-center justify-between gap-3 p-4"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{member.full_name}</p><p className="text-xs text-slate-500">{member.member_number || 'No member number'} · {member.role.replaceAll('_', ' ')}</p></div><div className="text-right"><p className="text-sm font-semibold tabular-nums">{Number(member.personal_pv || 0).toLocaleString('en-PH')} PV</p><p className="text-xs capitalize text-slate-500">{member.account_status}</p></div></div>)}
              {!loading && (dashboard?.direct_referrals?.length || 0) === 0 && <p className="p-6 text-center text-sm text-slate-500">No direct referrals yet.</p>}
            </div>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-5"><h2 className="font-bold text-slate-900">Unilevel levels</h2><p className="mt-1 text-xs text-slate-500">Downline members and paid-purchase PV across ten levels</p></div>
            <div className="divide-y divide-slate-100">
              {(dashboard?.level_totals || []).map((level) => <div key={level.level_number} className="flex items-center justify-between gap-3 p-3 text-sm"><span className="font-semibold text-slate-700">Level {level.level_number}</span><span className="text-slate-500">{level.member_count} members</span><strong className="tabular-nums text-slate-900">{Number(level.group_pv || 0).toLocaleString('en-PH')} PV</strong></div>)}
              {!loading && (dashboard?.level_totals?.length || 0) === 0 && <p className="p-6 text-center text-sm text-slate-500">No downline members yet.</p>}
            </div>
          </article>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5"><h2 className="font-bold text-slate-900">My Unilevel downline</h2><p className="mt-1 text-xs text-slate-500">Members in your sponsored network, up to ten levels</p></div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Level</th><th className="px-4 py-3">Member</th><th className="px-4 py-3">Member number</th><th className="px-4 py-3">Role</th><th className="px-4 py-3 text-right">Personal PV</th><th className="px-4 py-3">Status</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {(dashboard?.downline || []).map((member) => <tr key={member.id}><td className="px-4 py-3 font-semibold">L{member.level_number}</td><td className="px-4 py-3 font-medium">{member.full_name}</td><td className="px-4 py-3 text-slate-500">{member.member_number || '—'}</td><td className="px-4 py-3 capitalize">{member.role.replaceAll('_', ' ')}</td><td className="px-4 py-3 text-right tabular-nums">{Number(member.personal_pv || 0).toLocaleString('en-PH')}</td><td className="px-4 py-3 capitalize">{member.account_status}</td></tr>)}
                {!loading && (dashboard?.downline?.length || 0) === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Your Unilevel downline will appear here as members join your network.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <p className="text-xs text-slate-500">{dashboard?.pv_basis || 'PV is based on paid purchase records.'}</p>

        <section id="commission-history" className="grid gap-4 lg:grid-cols-3">
          <article className="rounded-2xl bg-emerald-950 p-6 text-white shadow-sm lg:col-span-2">
            <div className="flex items-center gap-2 text-emerald-200"><Wallet className="h-5 w-5" /><span className="text-sm font-semibold">Available Commission</span></div>
            <p className="mt-4 text-4xl font-extrabold tabular-nums">{loading ? '—' : money(summary?.available_commission)}</p>
            <p className="mt-2 text-sm text-emerald-100/80">Approved commissions you can still request for external payout.</p>
            <p className="mt-4 text-xs text-emerald-200">Minimum combined available commission to qualify: {money(summary?.withdrawal_threshold || 300)}</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-bold text-slate-900">Commission breakdown</h2>
            <div className="mt-4 flex justify-between gap-3 text-sm"><span className="text-slate-500">Approved Unilevel</span><strong>{money(summary?.unilevel_approved)}</strong></div>
            <div className="mt-3 flex justify-between gap-3 text-sm"><span className="text-slate-500">Approved JMO / SMO</span><strong>{money(summary?.positional_approved)}</strong></div>
            <div className="mt-3 flex justify-between gap-3 border-t border-slate-100 pt-3 text-sm"><span className="text-slate-500">Already claimed</span><strong>{money(summary?.already_claimed)}</strong></div>
          </article>
        </section>

        <section id="withdrawals" className="grid gap-6 lg:grid-cols-5">
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-2">
            <h2 className="text-lg font-bold text-slate-900">Request commission payout</h2>
            <p className="mt-1 text-sm text-slate-500">Request all available commission or enter a smaller partial amount. Payment is made externally by GCash or cash after Admin review.</p>
            <form onSubmit={requestWithdrawal} className="mt-5 space-y-4">
              <label className="block text-sm font-semibold text-slate-700" htmlFor="withdraw-amount">Requested amount (PHP)</label>
              <input id="withdraw-amount" type="number" min="0.01" step="0.01" max={summary?.available_commission || undefined} required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Enter amount" className="w-full rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-emerald-700" />
              <button type="button" disabled={!summary?.eligible_to_withdraw || loading} onClick={() => setAmount(Number(summary?.available_commission || 0).toFixed(2))} className="w-full rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-900 disabled:opacity-40">Request full available amount</button>
              {!summary?.eligible_to_withdraw && <p className="text-xs text-amber-800">You can request a payout once your available approved commissions reach PHP 300.</p>}
              <button type="submit" disabled={!summary?.eligible_to_withdraw || submitting || loading} className="w-full rounded-xl bg-emerald-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit withdrawal request'}</button>
            </form>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-3">
            <div className="border-b border-slate-100 p-6"><h2 className="text-lg font-bold text-slate-900">Withdrawal history</h2><p className="mt-1 text-sm text-slate-500">Track requests and confirm receipt after Admin records an external payment.</p></div>
            <div className="divide-y divide-slate-100">
              {history.map((item) => (
                <div key={item.id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><p className="font-bold text-slate-900">{money(item.requested_amount)}</p><p className="text-xs text-slate-500">Requested {new Date(item.requested_at).toLocaleString()}</p></div>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${item.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : item.status === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>{item.status}</span>
                  </div>
                  {item.status === 'paid' && <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><p>Paid via: <strong>{item.payment_method === 'gcash' ? 'GCash' : 'Cash'}</strong></p>{item.payment_reference && <p>Reference: {item.payment_reference}</p>}{item.payment_notes && <p>Admin note: {item.payment_notes}</p>}<p>Paid: {item.paid_at ? new Date(item.paid_at).toLocaleString() : '—'}</p>{item.receipt_confirmed_at ? <p className="mt-2 font-semibold text-emerald-800">Receipt confirmed</p> : <button onClick={() => void confirmReceipt(item.id)} className="mt-3 rounded-lg bg-emerald-900 px-3 py-2 text-xs font-bold text-white">Confirm I received this payment</button>}</div>}
                  {item.status === 'pending' && <p className="text-xs text-amber-800"><Clock3 className="mr-1 inline h-3.5 w-3.5" />Awaiting Admin review. This request is already deducted from the available amount to prevent duplicate claims.</p>}
                  {item.status === 'approved' && <p className="text-xs text-emerald-800">Approved. Awaiting external payment recording by Admin.</p>}
                </div>
              ))}
              {!loading && history.length === 0 && <p className="p-8 text-center text-sm text-slate-500">No withdrawal requests yet.</p>}
            </div>
          </article>
        </section>
        <p className="text-xs leading-relaxed text-slate-500">JP MARKETING records commission and payout confirmations only. It does not hold cash, maintain an e-wallet, or transfer money. A rejected request returns to your available commission calculation.</p>
      </div>
      </div>
    </main>
  );
}
