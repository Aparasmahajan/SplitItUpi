export const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

/** Standard NPCI payment link. `amount` is in paise. */
export function upiLink(p: { upiId: string; name: string; amount: number; note: string }): string {
  const query = {
    pa: p.upiId,
    pn: p.name,
    am: (p.amount / 100).toFixed(2),
    cu: "INR",
    tn: p.note.slice(0, 50),
  };
  // Some UPI apps show "+" literally, so spaces have to be %20. The @ stays readable.
  return `upi://pay?${Object.entries(query)
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, "@")}`)
    .join("&")}`;
}
