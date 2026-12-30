import { useState } from "react";
import { api, messageOf } from "../lib/api";
import type { Member } from "../lib/types";
import { Button, ErrorText, Field, Pad } from "./ui";

export function PersonForm({ person, saveLabel, onSaved }: { person?: Member; saveLabel: string; onSaved: (m: Member) => void }) {
  const [form, setForm] = useState({
    name: person?.name ?? "", upiId: person?.upiId ?? "", phone: person?.phone ?? "", email: person?.email ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChangeText: (value: string) => setForm((f) => ({ ...f, [key]: value })),
  });

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await (person ? api<Member>("PATCH", `/members/${person.id}`, form) : api<Member>("POST", "/members", form)));
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Pad gap={18}>
      <Field label="Name" autoComplete="name" autoCapitalize="words" {...bind("name")} />
      <Field
        label="UPI ID" placeholder="name@okaxis" autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
        hint="Used to fill in payments when settling up." {...bind("upiId")}
      />
      <Field label="Phone (optional)" keyboardType="phone-pad" autoComplete="tel" {...bind("phone")} />
      <Field label="Email (optional)" keyboardType="email-address" autoCapitalize="none" autoComplete="email" {...bind("email")} />
      <ErrorText text={error} />
      <Button label={saveLabel} onPress={save} busy={busy} disabled={!form.name.trim()} />
    </Pad>
  );
}
