import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { fd, titleCase } from "../lib/format";
import { Badge, Button, Field, Input, Money, toast } from "../components/ui";

export default function MarketplacePayments() {
  const [account, setAccount] = useState<any>(null);
  const [commission, setCommission] = useState<any>(null);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [bankCode, setBankCode] = useState("");
  const [number, setNumber] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [settlementError, setSettlementError] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError(""); setSettlementError("");
    const [a, c, s] = await Promise.allSettled([
      api.get("/api/dashboard/payments/merchant-account"),
      api.get("/api/dashboard/payments/commission-settings"),
      api.get("/api/dashboard/payments/settlements"),
    ]);
    if (a.status === "fulfilled") setAccount(a.value);
    if (c.status === "fulfilled") setCommission(c.value);
    if (a.status === "rejected" || c.status === "rejected") setError((a.status === "rejected" ? a.reason : c.status === "rejected" ? c.reason : null)?.message || "Couldn't load payment settings.");
    if (s.status === "fulfilled") setSettlements(Array.isArray(s.value?.settlements) ? s.value.settlements : []);
    else setSettlementError(s.reason?.message || "Couldn't load settlements.");
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const saveBank = async () => {
    if (bankCode.trim().length < 2 || !/^\d{10}$/.test(number)) return toast.error("Enter a bank code and a 10-digit account number.");
    setBusy("bank");
    try {
      const result = await api.put("/api/dashboard/payments/merchant-account", { bankCode: bankCode.trim(), accountNumber: number });
      setAccount({ ...result, configured: true }); setNumber("");
      toast.success(result?.status === "ACTIVE" ? "Online payments are ready." : "Bank setup submitted.");
    } catch (e: any) { toast.error(e.message || "Couldn't verify the bank account."); }
    finally { setBusy(""); }
  };
  const savePayer = async (feePayer: string) => {
    setBusy("commission");
    try { setCommission(await api.put("/api/dashboard/payments/commission-settings", { feePayer })); toast.success("Commission setting saved."); }
    catch (e: any) { toast.error(e.message || "Couldn't save commission settings."); }
    finally { setBusy(""); }
  };
  if (loading) return <p>Loading payment settings…</p>;
  const active = account?.status === "ACTIVE";
  return <div className="max-w-3xl space-y-5">
    <section className="card space-y-4 p-6">
      <h2 className="font-display text-lg font-extrabold">Flutterwave payments</h2>
      {error ? <><p className="text-danger-500">{error}</p><Button onClick={load}>Retry</Button></> : <>
        <Badge tone={active ? "green" : "neutral"}>{active ? "Online payments ready" : "Online payments not ready"}</Badge>
        <p className="text-sm">{account?.status ? `Bank status: ${titleCase(account.status)}` : "No verified bank account"}</p>
        {account?.bankName && <p className="text-sm text-ink-500">{account.bankName} · {account.accountName} · {account.accountNumberMasked}</p>}
        {active ? <p className="text-sm text-ink-500">Contact support to change an active settlement account.</p> : <>
          <Field label="Bank code"><Input value={bankCode} onChange={e => setBankCode(e.target.value)} placeholder="058" /></Field>
          <Field label="Account number"><Input value={number} onChange={e => setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10 digits" /></Field>
          <Button loading={busy === "bank"} onClick={saveBank}>Verify bank account</Button>
        </>}
        <h3 className="font-display text-lg font-extrabold">Brikoh commission</h3>
        <p className="text-sm text-ink-500">{typeof commission?.rateBasisPoints === "number" ? `${commission.rateBasisPoints / 100}% of the discounted product subtotal. ` : ""}Delivery is excluded. Bank transfers have no Brikoh commission.</p>
        <Field label="Who pays the commission"><select className="w-full rounded-xl border border-cream-200 p-3" value={commission?.feePayer || ""} disabled={!!busy || !commission} onChange={e => void savePayer(e.target.value)}>
          <option value="CUSTOMER">Customer pays</option><option value="MERCHANT">Merchant pays</option>
        </select></Field>
      </>}
    </section>
    <section className="card space-y-3 p-6"><h2 className="font-display text-lg font-extrabold">Payments and settlements</h2>
      {settlementError ? <><p className="text-danger-500">{settlementError}</p><Button onClick={load}>Retry</Button></> : settlements.length === 0 ? <p className="text-sm text-ink-500">No payments yet.</p> : settlements.map(s => <div key={s.reference || s.orderId} className="border-t border-cream-200 py-3 text-sm">
        <Money v={s.total} currency={s.currency || "NGN"} /><p>{s.reference} · {titleCase(s.transactionStatus || "unknown")}</p>
        <p>{titleCase(s.settlement?.status || "unknown")} · {fd(s.settlement?.settledAt || s.paidAt)}</p>
        <p className="text-ink-500">{s.settlement?.detail}</p>
      </div>)}
    </section>
  </div>;
}
