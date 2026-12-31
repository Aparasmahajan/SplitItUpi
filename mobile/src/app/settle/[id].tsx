import { router, useLocalSearchParams } from "expo-router";
import { PaymentForm } from "../../components/PaymentForm";
import { Loading, Pad, Row, Screen, Section, T } from "../../components/ui";
import { api } from "../../lib/api";
import { rupees } from "../../lib/format";
import { useSession } from "../../lib/me";
import type { Balance } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

/** The final settlement with one person, across every group you share. */
export default function Settle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const { data, error, reload } = useLoad<Balance>(`/me/balances/${id}`);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;

  const amount = Math.abs(data.net);
  const iOwe = data.net < 0;
  if (data.groups.length === 0) {
    return (
      <Screen>
        <Pad gap={4}>
          <T size="title">{data.name}</T>
          <T tone="soft">You're settled. Nothing to pay either way.</T>
        </Pad>
      </Screen>
    );
  }
  return (
    <Screen onRefresh={reload}>
      <PaymentForm
        amount={amount} role={amount === 0 ? "other" : iOwe ? "payer" : "payee"}
        payeeName={iOwe ? data.name : (session?.user.name ?? "")} payeeUpiId={data.upiId} link={data.upiLink} about="our shared expenses"
        onRecord={async (method, reference) => {
          try {
            await api("POST", `/me/balances/${id}/settle`, { amount, method, reference });
          } catch (e) {
            await reload(); // the amount may have changed since this screen opened
            throw e;
          }
          router.back();
        }}
      >
        <T size="small" tone="soft">{amount === 0 ? data.name : iOwe ? `You owe ${data.name}` : `${data.name} owes you`}</T>
        <T size="hero" tone={amount === 0 ? "ink" : iOwe ? "owe" : "accent"} style={{ marginTop: -12 }}>
          {amount === 0 ? "Evens out" : rupees(amount)}
        </T>
      </PaymentForm>
      <Section title="What this covers">
        {data.groups.map((g, i) => (
          <Row
            key={g.groupId} title={g.name} value={rupees(Math.abs(g.net))} valueDetail={g.net > 0 ? "owes you" : "you owe"}
            last={i === data.groups.length - 1} onPress={() => router.push(`/group/${g.groupId}`)}
          />
        ))}
        <Pad>
          <T size="small" tone="soft" style={{ marginTop: 8 }}>
            One payment clears every group listed. Amounts follow each group's shortest settle-up plan, so you may pay someone other than the person who paid the bill.
          </T>
        </Pad>
      </Section>
    </Screen>
  );
}
