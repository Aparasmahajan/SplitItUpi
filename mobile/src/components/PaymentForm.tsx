import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppState, Linking, Share } from "react-native";
import { messageOf } from "../lib/api";
import { rupees } from "../lib/format";
import { Button, Choices, ErrorText, Field, Notice, Pad, Section, T } from "./ui";

export type Method = "UPI" | "CASH" | "OTHER";
const METHODS: { value: Method; label: string }[] = [
  { value: "UPI", label: "UPI" }, { value: "CASH", label: "Cash" }, { value: "OTHER", label: "Other" },
];

/** Pay or request through UPI, then record it. Shared by group payments and the settlement with one person. */
export function PaymentForm({
  amount, role, payeeName, payeeUpiId, link, about, children, onRecord,
}: {
  amount: number; role: "payer" | "payee" | "other"; payeeName: string; payeeUpiId: string; link: string | null;
  about: string; children?: ReactNode; onRecord: (method: Method, reference: string) => Promise<void>;
}) {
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

  const pay = async () => {
    setProblem(null);
    try {
      wentToPay.current = true;
      await Linking.openURL(link!);
    } catch {
      wentToPay.current = false;
      setProblem(`No UPI app opened. Pay ${payeeUpiId} from your UPI app, then record it here.`);
    }
  };
  const request = () =>
    Share.share({ message: `Please pay ${rupees(amount)} for ${about}.\nUPI ID: ${payeeUpiId}\nPay: ${link}` }).catch(
      (e: unknown) => setProblem(messageOf(e)),
    );
  const record = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await onRecord(method, reference);
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <>
      <Pad gap={16}>
        {children}
        {role === "payer" && link && <Button label="Pay with a UPI app" onPress={() => void pay()} disabled={amount <= 0} />}
        {role === "payee" && link && <Button label="Send a payment request" onPress={() => void request()} disabled={amount <= 0} />}
        {!link && amount > 0 && role !== "other" && (
          <T tone="soft">
            {role === "payee" ? "Add your UPI ID under Account to send a payment request." : `${payeeName} hasn't added a UPI ID yet.`}
          </T>
        )}
        {role === "payer" && link && <T size="small" tone="soft" selectable>UPI ID: {payeeUpiId}</T>}
        {asking && <Notice text="Did the payment go through? If it did, record it below." />}
      </Pad>
      <Section title="Record the payment">
        <Pad gap={16}>
          <Choices options={METHODS} value={method} onChange={setMethod} />
          <Field label="UTR or note (optional)" value={reference} onChangeText={setReference} />
          <ErrorText text={problem} />
          <Button
            label={amount > 0 ? `Record ${rupees(amount)} as paid` : "Mark as settled"} kind={asking ? "primary" : "secondary"}
            onPress={() => void record()} busy={busy}
          />
        </Pad>
      </Section>
    </>
  );
}
