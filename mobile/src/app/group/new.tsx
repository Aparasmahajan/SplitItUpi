import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { UserSearch } from "../../components/UserSearch";
import { Button, CheckRow, ErrorText, Field, Pad, Screen, T } from "../../components/ui";
import { api, messageOf } from "../../lib/api";
import type { Person } from "../../lib/types";

export default function NewGroup() {
  const [name, setName] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = (p: Person) =>
    setPeople((all) => (all.some((x) => x.id === p.id) ? all.filter((x) => x.id !== p.id) : [...all, p]));

  const save = async () => {
    setBusy(true);
    try {
      const group = await api<{ id: string }>("POST", "/groups", { name, memberIds: people.map((p) => p.id) });
      router.replace(`/group/${group.id}`);
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen footer={<><ErrorText text={problem} /><Button label="Create group" onPress={() => void save()} busy={busy} disabled={!name.trim()} /></>}>
      <Pad gap={18}>
        <Field label="Group name" placeholder="Flat 302" value={name} onChangeText={setName} />
        {people.length > 0 && (
          <View>
            <T size="small" tone="soft">You and</T>
            {people.map((p) => <CheckRow key={p.id} label={p.name} detail={`@${p.username}`} on onPress={() => toggle(p)} />)}
          </View>
        )}
        <UserSearch label="Add people" chosen={people.map((p) => p.id)} onPick={toggle} />
      </Pad>
    </Screen>
  );
}
