import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Button, CheckRow, ErrorText, Field, Loading, Pad, Screen, Section, T } from "../../../components/ui";
import { api, messageOf } from "../../../lib/api";
import { rupees } from "../../../lib/format";
import type { GroupBundle, Member } from "../../../lib/types";
import { useLoad } from "../../../lib/useLoad";

export default function GroupPeople() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const group = useLoad<GroupBundle>(`/groups/${id}/bundle`);
  const people = useLoad<Member[]>("/members");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  if (!group.data || !people.data) {
    return (
      <Screen>
        <Loading error={group.error ?? people.error} onRetry={() => { void group.reload(); void people.reload(); }} />
      </Screen>
    );
  }
  const balances = new Map(group.data.balances.map((b) => [b.memberId, b.net]));

  const name = typed ?? group.data.name;

  const run = async (change: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await change();
      await group.reload();
    } catch (e) {
      setProblem(messageOf(e));
    }
    setBusy(false);
  };
  const toggle = (memberId: string) =>
    run(() =>
      balances.has(memberId)
        ? api("DELETE", `/groups/${id}/members/${memberId}`)
        : api("POST", `/groups/${id}/members`, { memberIds: [memberId] }),
    );
  const rename = () =>
    run(async () => {
      await api("PATCH", `/groups/${id}`, { name });
      setTyped(null);
    });

  return (
    <Screen>
      <Pad gap={12}>
        <Field label="Group name" value={name} onChangeText={setTyped} />
        {name.trim() !== "" && name.trim() !== group.data.name && (
          <Button label="Save name" onPress={() => void rename()} busy={busy} />
        )}
        <ErrorText text={problem} />
      </Pad>
      <Section title="Members">
        <Pad>
          <T tone="soft">Tap to add or remove. Someone with a balance has to settle up before leaving.</T>
          {people.data.map((m) => {
            const net = balances.get(m.id);
            return (
              <CheckRow
                key={m.id} label={m.name} on={net !== undefined} onPress={() => void toggle(m.id)}
                detail={net ? `${net > 0 ? "is owed" : "owes"} ${rupees(Math.abs(net))}` : undefined}
              />
            );
          })}
        </Pad>
      </Section>
    </Screen>
  );
}
