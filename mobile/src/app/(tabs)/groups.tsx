import { router } from "expo-router";
import { View } from "react-native";
import { Button, Empty, Loading, Pad, Row, s, Screen, Section, T } from "../../components/ui";
import { plural, rupees } from "../../lib/format";
import { useMyId } from "../../lib/me";
import type { GroupListItem } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

export default function Groups() {
  const me = useMyId();
  const { data, error, reload } = useLoad<GroupListItem[]>(`/groups?memberId=${me}`);
  const add = (pick: (n: number) => number) =>
    Math.round((data ?? []).reduce((t, g) => t + pick(g.myNet), 0) * 100) / 100;
  const owed = add((n) => Math.max(n, 0));
  const owe = add((n) => Math.max(-n, 0));

  return (
    <Screen top onRefresh={reload}>
      <Pad gap={16}>
        <T size="title" accessibilityRole="header">Groups</T>
        {data && data.length > 0 && (
          <View style={[s.between, { justifyContent: "flex-start", gap: 40 }]}>
            <View><T size="small" tone="soft">You are owed</T><T size="title" tone={owed ? "accent" : "ink"}>{rupees(owed)}</T></View>
            <View><T size="small" tone="soft">You owe</T><T size="title" tone={owe ? "owe" : "ink"}>{rupees(owe)}</T></View>
          </View>
        )}
        <Button label="New group" kind="secondary" onPress={() => router.push("/group/new")} />
      </Pad>
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : (
        <Section>
          {data.length === 0 && <Empty text="Create a group for a flat, a trip or a dinner, and split its bills there." />}
          {data.map((g, i) => (
            <Row
              key={g.id} title={g.name} detail={plural(g.memberIds.length, "person", "people")}
              value={g.myNet === 0 ? "Settled" : rupees(Math.abs(g.myNet))}
              valueDetail={g.myNet === 0 ? undefined : g.myNet > 0 ? "you are owed" : "you owe"}
              valueTone={g.myNet === 0 ? undefined : g.myNet > 0 ? "accent" : "owe"}
              last={i === data.length - 1} onPress={() => router.push(`/group/${g.id}`)}
            />
          ))}
        </Section>
      )}
    </Screen>
  );
}
