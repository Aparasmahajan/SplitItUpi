import { router } from "expo-router";
import { useState } from "react";
import { Button, CheckRow, ErrorText, Field, Loading, Pad, Screen, Section, T } from "../../components/ui";
import { api, messageOf } from "../../lib/api";
import { useMyId } from "../../lib/me";
import type { Member } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

export default function NewGroup() {
  const me = useMyId();
  const { data, error, reload } = useLoad<Member[]>("/members");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const save = async () => {
    setBusy(true);
    try {
      const group = await api<{ id: string }>("POST", "/groups", { name, memberIds: [me, ...picked] });
      router.replace(`/group/${group.id}`);
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen footer={<><ErrorText text={problem} /><Button label="Create group" onPress={save} busy={busy} disabled={!name.trim()} /></>}>
      <Pad>
        <Field label="Group name" placeholder="Flat 302" value={name} onChangeText={setName} />
        <Section>
          <T size="heading">Who is in it, besides you?</T>
          {data.filter((m) => m.id !== me).map((m) => (
            <CheckRow key={m.id} label={m.name} on={picked.includes(m.id)} onPress={() => toggle(m.id)} />
          ))}
          <T size="small" tone="soft" style={{ marginTop: 12 }}>Someone missing? Add them under People first.</T>
        </Section>
      </Pad>
    </Screen>
  );
}
