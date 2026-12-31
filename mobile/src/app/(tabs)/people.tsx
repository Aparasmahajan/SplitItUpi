import { router } from "expo-router";
import { View } from "react-native";
import { Empty, Loading, Pad, Row, Screen, Section, T } from "../../components/ui";
import { plural, rupees } from "../../lib/format";
import type { Balances } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

export default function People() {
  const { data, error, reload } = useLoad<Balances>("/me/balances");
  return (
    <Screen top onRefresh={reload}>
      <Pad gap={16}>
        <T size="title" accessibilityRole="header">People</T>
        {data && data.people.length > 0 && (
          <View style={{ flexDirection: "row", gap: 40 }}>
            <View><T size="small" tone="soft">You are owed</T><T size="title" tone={data.owed ? "accent" : "ink"}>{rupees(data.owed)}</T></View>
            <View><T size="small" tone="soft">You owe</T><T size="title" tone={data.owe ? "owe" : "ink"}>{rupees(data.owe)}</T></View>
          </View>
        )}
      </Pad>
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : (
        <Section>
          {data.people.length === 0 && <Empty text="People you split bills with appear here, each with one balance across all your groups." />}
          {data.people.map((p, i) => (
            <Row
              key={p.id} title={p.name} last={i === data.people.length - 1}
              detail={p.groups.length > 1 ? `Across ${plural(p.groups.length, "group")}` : p.username ? `@${p.username}` : undefined}
              value={p.net === 0 ? (p.groups.length ? "Evens out" : "Settled") : rupees(Math.abs(p.net))}
              valueDetail={p.net === 0 ? undefined : p.net > 0 ? "owes you" : "you owe"}
              valueTone={p.net === 0 ? undefined : p.net > 0 ? "accent" : "owe"}
              onPress={() => router.push(`/settle/${p.id}`)}
            />
          ))}
        </Section>
      )}
    </Screen>
  );
}
