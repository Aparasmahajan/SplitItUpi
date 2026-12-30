import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { PersonForm } from "../components/PersonForm";
import { Button, ErrorText, Loading, Pad, Screen, Section } from "../components/ui";
import { api, messageOf } from "../lib/api";
import { useMe } from "../lib/me";
import type { Member } from "../lib/types";
import { useLoad } from "../lib/useLoad";

export default function Person() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { id: me } = useMe();
  const { data, error, reload } = useLoad<Member>(id ? `/members/${id}` : null);
  const [problem, setProblem] = useState<string | null>(null);
  if (id && !data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;

  const remove = () =>
    Alert.alert(`Delete ${data!.name}?`, "Their personal expenses and budgets are deleted too.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: () => api("DELETE", `/members/${id}`).then(() => router.back(), (e: unknown) => setProblem(messageOf(e))),
      },
    ]);

  return (
    <Screen>
      <PersonForm person={data ?? undefined} saveLabel={data ? "Save" : "Add person"} onSaved={() => router.back()} />
      {data && id !== me && (
        <Section>
          <Pad gap={8}>
            <ErrorText text={problem} />
            <Button label="Delete person" kind="danger" onPress={remove} />
          </Pad>
        </Section>
      )}
    </Screen>
  );
}
