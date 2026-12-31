import { router } from "expo-router";
import { Button, Empty, Loading, Pad, Row, Screen, Section, T } from "../../components/ui";
import { plural, rupees } from "../../lib/format";
import type { GroupListItem } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

export default function Groups() {
  const { data, error, reload } = useLoad<GroupListItem[]>("/groups");
  return (
    <Screen top onRefresh={reload}>
      <Pad gap={16}>
        <T size="title" accessibilityRole="header">Groups</T>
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
