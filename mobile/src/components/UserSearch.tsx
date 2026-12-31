import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, messageOf } from "../lib/api";
import type { Person } from "../lib/types";
import { CheckRow, ErrorText, Field, T } from "./ui";

/** Find people by username or name. Those in `chosen` show as ticked. */
export function UserSearch({ label, chosen, onPick }: { label: string; chosen: string[]; onPick: (p: Person) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ text: string; people: Person[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = text.trim().replace(/^@/, "");

  useEffect(() => {
    if (search.length < 2) return;
    let stale = false;
    const timer = setTimeout(() => {
      api<Person[]>("GET", `/users?search=${encodeURIComponent(search)}`).then(
        (people) => {
          if (stale) return;
          setError(null);
          setFound({ text: search, people });
        },
        (e: unknown) => !stale && setError(messageOf(e)),
      );
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [search]);

  const people = found && found.text === search ? found.people : null;
  return (
    <View style={{ gap: 8 }}>
      <Field label={label} placeholder="Search by username" autoCapitalize="none" autoCorrect={false} value={text} onChangeText={setText} />
      <ErrorText text={error} />
      {people?.length === 0 && <T size="small" tone="soft">No one found for “{search}”. Ask them to sign up first.</T>}
      <View>
        {people?.map((p) => (
          <CheckRow key={p.id} label={p.name} detail={`@${p.username}`} on={chosen.includes(p.id)} onPress={() => onPick(p)} />
        ))}
      </View>
    </View>
  );
}
