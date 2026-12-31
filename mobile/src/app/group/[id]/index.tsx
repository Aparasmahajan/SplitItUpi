import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { Button, Empty, ErrorText, Loading, Pad, Row, Screen, Section, T, TextButton } from "../../../components/ui";
import { api, messageOf } from "../../../lib/api";
import { dayTitle, plural, rupees } from "../../../lib/format";
import { useMyId } from "../../../lib/me";
import type { GroupBundle, Settlement } from "../../../lib/types";
import { useLoad } from "../../../lib/useLoad";

export default function Group() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMyId();
  const { data, error, reload } = useLoad<GroupBundle>(`/groups/${id}/bundle`);
  const [problem, setProblem] = useState<string | null>(null);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;

  const nameOf = (memberId: string) =>
    memberId === me ? "You" : (data.members.find((m) => m.id === memberId)?.name ?? "Someone who left");
  const myNet = data.balances.find((b) => b.memberId === me)?.net ?? 0;

  const run = (work: Promise<unknown>, done: () => unknown) =>
    work.then(done, (e: unknown) => setProblem(messageOf(e)));
  const undo = (p: Settlement) =>
    Alert.alert("Undo this payment?", `${nameOf(p.fromMember)} to ${nameOf(p.toMember)}, ${rupees(p.amount)}`, [
      { text: "Keep it", style: "cancel" },
      { text: "Undo", style: "destructive", onPress: () => run(api("DELETE", `/settlements/${p.id}`), reload) },
    ]);
  const removeGroup = () =>
    Alert.alert(`Delete ${data.name}?`, "All its expenses and payments are deleted for everyone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => run(api("DELETE", `/groups/${id}`), () => router.back()) },
    ]);

  return (
    <Screen
      onRefresh={reload}
      footer={<Button label="Add group expense" onPress={() => router.push(`/group/${id}/expense`)} />}
    >
      <Stack.Screen options={{ title: data.name }} />
      <Pad gap={4}>
        <T size="small" tone="soft">{myNet === 0 ? "Your balance" : myNet > 0 ? "You are owed" : "You owe"}</T>
        <T size="hero" tone={myNet === 0 ? "ink" : myNet > 0 ? "accent" : "owe"}>{myNet === 0 ? "Settled" : rupees(Math.abs(myNet))}</T>
        <T tone="soft">{rupees(data.total)} spent by {plural(data.members.length, "person", "people")}</T>
        <ErrorText text={problem} />
      </Pad>

      {data.settleUps.length > 0 && (
        <Section>
          <Pad><Button label="Settle up" kind="secondary" onPress={() => router.push(`/group/${id}/settle`)} /></Pad>
        </Section>
      )}

      <Section title="Expenses">
        {data.expenses.length === 0 && <Empty text="No expenses yet." />}
        {data.expenses.map((e, i) => {
          const share = e.shares.find((x) => x.memberId === me)?.amount;
          return (
            <Row
              key={e.id} title={e.description} detail={`${nameOf(e.paidBy)} paid, ${dayTitle(e.date)}`}
              value={rupees(e.amount)} valueDetail={share ? `your share ${rupees(share)}` : "not in your share"}
              last={i === data.expenses.length - 1}
              onPress={() => router.push(`/group/${id}/expense?expenseId=${e.id}`)}
            />
          );
        })}
      </Section>

      {data.settlements.length > 0 && (
        <Section title="Payments">
          {data.settlements.map((p, i) => (
            <Row
              key={p.id} title={`${nameOf(p.fromMember)} paid ${p.toMember === me ? "you" : nameOf(p.toMember)}`}
              detail={[p.method === "UPI" ? "UPI" : p.method === "CASH" ? "Cash" : "Other", dayTitle(p.date), p.reference].filter(Boolean).join(", ")}
              value={rupees(p.amount)} last={i === data.settlements.length - 1}
              onPress={p.fromMember === me || p.toMember === me ? () => undo(p) : undefined}
            />
          ))}
        </Section>
      )}

      <Section title="Members" action={<TextButton label="Edit" onPress={() => router.push(`/group/${id}/people`)} />}>
        {data.balances.map((b, i) => (
          <Row
            key={b.memberId} title={nameOf(b.memberId)} last={i === data.balances.length - 1}
            value={b.net === 0 ? "Settled" : rupees(Math.abs(b.net))}
            valueDetail={b.net === 0 ? undefined : b.memberId === me ? (b.net > 0 ? "are owed" : "owe") : b.net > 0 ? "is owed" : "owes"}
          />
        ))}
      </Section>
      {data.createdBy === me && (
        <Section>
          <Pad><TextButton label="Delete group" tone="owe" onPress={removeGroup} /></Pad>
        </Section>
      )}
    </Screen>
  );
}
