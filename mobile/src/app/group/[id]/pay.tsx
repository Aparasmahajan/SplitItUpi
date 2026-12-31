import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { PaymentForm } from "../../../components/PaymentForm";
import { Field, Loading, Pad, Screen, T } from "../../../components/ui";
import { api } from "../../../lib/api";
import { toAmount } from "../../../lib/format";
import { useMyId } from "../../../lib/me";
import type { GroupBundle } from "../../../lib/types";
import { useLoad } from "../../../lib/useLoad";

/** One payment inside one group. The amount can be changed to pay part of it. */
export default function Pay() {
  const { id, from, to } = useLocalSearchParams<{ id: string; from: string; to: string }>();
  const me = useMyId();
  const { data, error, reload } = useLoad<GroupBundle>(`/groups/${id}/bundle`);
  const [typed, setTyped] = useState<string | null>(null);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;

  const plan = data.settleUps.find((t) => t.from === from && t.to === to);
  if (!plan) return <Screen><Pad><T>This payment is no longer needed.</T></Pad></Screen>;
  const text = typed ?? String(plan.amount);
  const amount = Math.max(toAmount(text) ?? 0, 0);
  return (
    <Screen>
      <PaymentForm
        amount={amount} role={from === me ? "payer" : to === me ? "payee" : "other"} payeeName={plan.toName}
        payeeUpiId={data.members.find((m) => m.id === to)?.upiId ?? ""} about={data.name}
        link={plan.upiLink?.replace(/am=[\d.]+/, `am=${amount.toFixed(2)}`) ?? null}
        onRecord={async (method, reference) => {
          if (amount <= 0) throw new Error("Enter an amount.");
          await api("POST", `/groups/${id}/settlements`, { fromMember: from, toMember: to, amount, method, reference });
          router.back();
        }}
      >
        <T size="title">{from === me ? "You pay" : `${plan.fromName} pays`} {to === me ? "you" : plan.toName}</T>
        <Field label="Amount" keyboardType="decimal-pad" value={text} onChangeText={setTyped} />
      </PaymentForm>
    </Screen>
  );
}
