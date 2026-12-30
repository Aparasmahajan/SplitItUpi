import { router } from "expo-router";
import { Button, Empty, Loading, Pad, Row, Screen, Section, T, TextButton } from "../../components/ui";
import { useMe } from "../../lib/me";
import type { Member } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

export default function People() {
  const { id, setId } = useMe();
  const { data, error, reload } = useLoad<Member[]>("/members");
  const me = data?.find((m) => m.id === id);
  const others = data?.filter((m) => m.id !== id) ?? [];
  const open = (m: Member) => router.push(`/person?id=${m.id}`);

  return (
    <Screen top onRefresh={reload}>
      <Pad gap={16}>
        <T size="title" accessibilityRole="header">People</T>
        <Button label="Add person" kind="secondary" onPress={() => router.push("/person")} />
      </Pad>
      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : (
        <>
          <Section title="You" action={<TextButton label="Switch person" onPress={() => setId(null)} />}>
            {me ? (
              <Row title={me.name} detail={me.upiId || "Add your UPI ID so others can pay you"} onPress={() => open(me)} last />
            ) : (
              <Empty text="Your name was removed. Switch person to continue." />
            )}
          </Section>
          <Section title="Everyone else">
            {others.length === 0 && <Empty text="Add the people you share bills with." />}
            {others.map((m, i) => (
              <Row key={m.id} title={m.name} detail={m.upiId || "No UPI ID"} onPress={() => open(m)} last={i === others.length - 1} />
            ))}
          </Section>
        </>
      )}
    </Screen>
  );
}
