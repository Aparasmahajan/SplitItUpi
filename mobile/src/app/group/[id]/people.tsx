import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { UserSearch } from "../../../components/UserSearch";
import { Button, ErrorText, Field, Loading, Pad, Row, Screen, Section, T, TextButton } from "../../../components/ui";
import { api, messageOf } from "../../../lib/api";
import { rupees } from "../../../lib/format";
import { useMyId } from "../../../lib/me";
import type { GroupBundle } from "../../../lib/types";
import { useLoad } from "../../../lib/useLoad";

export default function EditGroup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMyId();
  const { data, error, reload } = useLoad<GroupBundle>(`/groups/${id}/bundle`);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;

  const name = typed ?? data.name;
  const netOf = (memberId: string) => data.balances.find((b) => b.memberId === memberId)?.net ?? 0;
  const run = async (change: () => Promise<unknown>, done: () => unknown = reload) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await change();
      await done();
    } catch (e) {
      setProblem(messageOf(e));
    }
    setBusy(false);
  };
  const remove = (memberId: string) =>
    run(() => api("DELETE", `/groups/${id}/members/${memberId}`), memberId === me ? () => router.dismissTo("/groups") : reload);

  return (
    <Screen>
      <Pad gap={12}>
        <Field label="Group name" value={name} onChangeText={setTyped} />
        {name.trim() !== "" && name.trim() !== data.name && (
          <Button label="Save name" onPress={() => void run(() => api("PATCH", `/groups/${id}`, { name }))} busy={busy} />
        )}
        <UserSearch
          label="Add people" chosen={data.members.map((m) => m.id)}
          onPick={(p) => {
            if (!data.members.some((m) => m.id === p.id)) void run(() => api("POST", `/groups/${id}/members`, { memberIds: [p.id] }));
          }}
        />
        <ErrorText text={problem} />
      </Pad>
      <Section title="Members">
        {data.members.map((m, i) => {
          const net = netOf(m.id);
          return (
            <Row
              key={m.id} title={m.id === me ? "You" : m.name} detail={`@${m.username}`} last={i === data.members.length - 1}
              value={net ? rupees(Math.abs(net)) : undefined} valueDetail={net > 0 ? "to get back" : "to pay"}
            >
              {net === 0 && <TextButton label={m.id === me ? "Leave group" : "Remove"} tone="owe" onPress={() => void remove(m.id)} />}
            </Row>
          );
        })}
        <Pad><T size="small" tone="soft" style={{ marginTop: 8 }}>Someone with a balance has to settle up before leaving.</T></Pad>
      </Section>
    </Screen>
  );
}
