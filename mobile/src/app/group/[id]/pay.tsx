import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Share } from "react-native";
import { Button, Choices, ErrorText, Field, Loading, Notice, Pad, Screen, Section, T } from "../../../components/ui";
import { api, messageOf } from "../../../lib/api";
import { rupees, toAmount } from "../../../lib/format";
import { useMyId } from "../../../lib/me";
import type { GroupBundle } from "../../../lib/types";
import { useLoad } from "../../../lib/useLoad";

type Method = "UPI" | "CASH" | "OTHER";
const METHODS: { value: Method; label: string }[] = [
  { value: "UPI", label: "UPI" }, { value: "CASH", label: "Cash" }, { value: "OTHER", label: "Other" },
];

export default function Pay() {
  const { id, from, to } = useLocalSearchParams<{ id: string; from: string; to: string }>();
  const me = useMyId();
  const { data, error, reload } = useLoad<GroupBundle>(`/groups/${id}/bundle`);
  const [typed, setTyped] = useState<string | null>(null);
  const [method, setMethod] = useState<Method>("UPI");
  const [reference, setReference] = useState("");
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // UPI apps don't report back to a link, so ask once the person returns.
  const wentToPay = useRef(false);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && wentToPay.current) {
        wentToPay.current = false;
        setAsking(true);
      }
    });
    return () => listener.remove();
  }, []);

  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;
  const plan = data.settleUps.find((t) => t.from === from && t.to === to);
  const payer = data.members.find((m) => m.id === from);
  const payee = data.members.find((m) => m.id === to);
  if (!plan || !payer || !payee) return <Screen><Pad><T>This payment is no longer needed.</T></Pad></Screen>;

  const text = typed ?? String(plan.amount);
  const amount = toAmount(text) ?? 0;
  const link = plan.upiLink?.replace(/am=[\d.]+/, `am=${amount.toFixed(2)}`);

  const payWithUpi = async () => {
    setProblem(null);
    try {
      wentToPay.current = true;
      await Linking.openURL(link!);
    } catch {
      wentToPay.current = false;
      setProblem(`No UPI app opened. Pay ${payee.upiId} from your UPI app, then record it here.`);
    }
  };
  const request = () =>
    Share.share({
      message: `Please pay ${rupees(amount)} for ${data.name}.\nUPI ID: ${payee.upiId}\nPay: ${link}`,
    }).catch((e: unknown) => setProblem(messageOf(e)));
  const record = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await api("POST", `/groups/${id}/settlements`, { fromMember: from, toMember: to, amount, method, reference });
      router.back();
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Pad gap={16}>
        <T size="title">
          {from === me ? "You" : payer.name} {from === me ? "pay" : "pays"} {to === me ? "you" : payee.name}
        </T>
        <Field label="Amount" keyboardType="decimal-pad" value={text} onChangeText={setTyped} />
        {from === me && link && <Button label="Pay with a UPI app" onPress={() => void payWithUpi()} disabled={amount <= 0} />}
        {to === me && link && <Button label="Send a payment request" onPress={() => void request()} disabled={amount <= 0} />}
        {!link && <T tone="soft">{to === me ? "Add your UPI ID under People to send a payment request." : `${payee.name} has no UPI ID saved. Add one under People to pay from here.`}</T>}
        {from === me && link && <T size="small" tone="soft" selectable>UPI ID: {payee.upiId}</T>}
        {asking && <Notice text="Did the payment go through? If it did, record it below." />}
      </Pad>
      <Section title="Record a payment">
        <Pad gap={16}>
          <Choices options={METHODS} value={method} onChange={setMethod} />
          <Field label="UTR or note (optional)" value={reference} onChangeText={setReference} />
          <ErrorText text={problem} />
          <Button label={`Record ${rupees(amount)} as paid`} kind={asking ? "primary" : "secondary"} onPress={() => void record()} busy={busy} disabled={amount <= 0} />
        </Pad>
      </Section>
    </Screen>
  );
}
