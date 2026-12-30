import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, ErrorText, Input, Loading, Pad, s, Screen, Section, T } from "../components/ui";
import { api, messageOf } from "../lib/api";
import { toAmount } from "../lib/format";
import { useMyId } from "../lib/me";
import { CATEGORIES, type Category } from "../lib/types";
import { useLoad } from "../lib/useLoad";

type Budget = { category: Category; limit: number };

export default function Budgets() {
  const me = useMyId();
  const { data, error, reload } = useLoad<Budget[]>(`/members/${me}/budgets`);
  const [edits, setEdits] = useState<Partial<Record<Category, string>>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;

  const textFor = (c: Category) => edits[c] ?? String(data.find((b) => b.category === c)?.limit ?? "");
  const save = async () => {
    const budgets: Budget[] = [];
    for (const category of CATEGORIES) {
      const text = textFor(category).trim();
      if (!text) continue;
      const limit = toAmount(text);
      if (limit === null || limit < 0) return setProblem(`Enter a number for ${category}, or leave it empty.`);
      budgets.push({ category, limit });
    }
    setBusy(true);
    try {
      await api("PUT", `/members/${me}/budgets`, { budgets });
      router.back();
    } catch (e) {
      setProblem(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen footer={<><ErrorText text={problem} /><Button label="Save budgets" onPress={save} busy={busy} /></>}>
      <Pad>
        <T tone="soft">Set a monthly limit for the categories you want to watch. Leave the rest empty.</T>
        <Section>
          {CATEGORIES.map((c) => (
            <View key={c} style={[s.between, { marginBottom: 10 }]}>
              <T>{c}</T>
              <Input
                accessibilityLabel={`${c} monthly budget in rupees`} placeholder="No limit" keyboardType="number-pad"
                value={textFor(c)} onChangeText={(t) => setEdits((e) => ({ ...e, [c]: t }))}
                style={{ width: 130, textAlign: "right" }}
              />
            </View>
          ))}
        </Section>
      </Pad>
    </Screen>
  );
}
