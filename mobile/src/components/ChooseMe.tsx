import { useCallback, useEffect, useState } from "react";
import { api, messageOf } from "../lib/api";
import { useMe } from "../lib/me";
import type { Member } from "../lib/types";
import { PersonForm } from "./PersonForm";
import { Loading, Pad, Row, Screen, Section, T, TextButton } from "./ui";

/** First run. Rendered before navigation exists, so it loads its own data. */
export function ChooseMe() {
  const { setId } = useMe();
  const [people, setPeople] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api<Member[]>("GET", "/members").then(setPeople, (e: unknown) => setError(messageOf(e)));
  }, []);
  useEffect(load, [load]);

  if (!people) return <Screen top><Loading error={error} onRetry={load} /></Screen>;
  const form = adding || people.length === 0;
  return (
    <Screen top>
      <Pad gap={6}>
        <T size="title" style={{ marginTop: 24 }}>{form ? "Add yourself" : "Who are you?"}</T>
        <T tone="soft">
          {form ? "Your name is what others see when you split a bill." : "Pick your name. You can change this later under People."}
        </T>
      </Pad>
      <Section>
        {form ? (
          <PersonForm saveLabel="Continue" onSaved={(m) => setId(m.id)} />
        ) : (
          people.map((p) => <Row key={p.id} title={p.name} detail={p.upiId} onPress={() => setId(p.id)} />)
        )}
      </Section>
      {people.length > 0 && (
        <Pad>
          <Section>
            <TextButton label={adding ? "Choose from the list" : "I'm not in the list"} onPress={() => setAdding(!adding)} />
          </Section>
        </Pad>
      )}
    </Screen>
  );
}
