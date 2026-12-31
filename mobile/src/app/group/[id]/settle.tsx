import { router, useLocalSearchParams } from "expo-router";
import { Empty, Loading, Pad, Row, Screen, Section, T } from "../../../components/ui";
import { rupees } from "../../../lib/format";
import { useMyId } from "../../../lib/me";
import type { GroupBundle } from "../../../lib/types";
import { useLoad } from "../../../lib/useLoad";

/** The group's final settlement, worked out when someone asks for it. */
export default function GroupSettle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMyId();
  const { data, error, reload } = useLoad<GroupBundle>(`/groups/${id}/bundle`);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;
  return (
    <Screen onRefresh={reload}>
      <Pad gap={4}>
        <T size="title">{data.name}</T>
        <T tone="soft">The fewest payments that clear everyone's balance.</T>
      </Pad>
      <Section>
        {data.settleUps.length === 0 && <Empty text="Everyone is settled." />}
        {data.settleUps.map((t, i) => (
          <Row
            key={`${t.from}${t.to}`} last={i === data.settleUps.length - 1}
            title={`${t.from === me ? "You pay" : `${t.fromName} pays`} ${t.to === me ? "you" : t.toName}`}
            detail={t.from === me ? "Tap to pay" : t.to === me ? "Tap to request or record" : "Tap to record"}
            value={rupees(t.amount)} valueTone={t.from === me ? "owe" : t.to === me ? "accent" : undefined}
            onPress={() => router.push(`/group/${id}/pay?from=${t.from}&to=${t.to}`)}
          />
        ))}
      </Section>
    </Screen>
  );
}
