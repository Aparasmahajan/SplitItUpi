import { type Href, router, useLocalSearchParams } from "expo-router";
import { Empty, Loading, Pad, Row, Screen, Section, T } from "../components/ui";
import { dayTitle, monthTitle, rupees, thisMonth } from "../lib/format";
import { useMyId } from "../lib/me";
import type { GroupShare, Spend } from "../lib/types";
import { useLoad } from "../lib/useLoad";

type Entry = { key: string; date: string; title: string; detail?: string; amount: number; href: Href };
const round = (n: number) => Math.round(n * 100) / 100;

/** Personal bills and shares of group expenses together, so the total matches the dashboard. */
export default function Spends() {
  const me = useMyId();
  const { month = thisMonth(), category } = useLocalSearchParams<{ month?: string; category?: string }>();
  const spends = useLoad<Spend[]>(`/members/${me}/spends?month=${month}`);
  const shares = useLoad<GroupShare[]>(`/members/${me}/group-shares?month=${month}`);
  const reload = () => Promise.all([spends.reload(), shares.reload()]);
  if (!spends.data || !shares.data) {
    return <Screen><Loading error={spends.error ?? shares.error} onRetry={reload} /></Screen>;
  }

  const entries: Entry[] = [
    ...spends.data.flatMap((spend): Entry[] => {
      const items = spend.items.filter((i) => !category || i.category === category);
      if (items.length === 0) return [];
      const names = items.map((i) => i.name).join(", ");
      return [{
        key: spend.id, date: spend.date, title: spend.merchant || names,
        detail: spend.merchant && spend.merchant !== names ? names : undefined,
        amount: round(items.reduce((t, i) => t + i.amount, 0)), href: `/spend/${spend.id}`,
      }];
    }),
    ...shares.data.filter((x) => !category || x.category === category).map((x): Entry => ({
      key: x.expenseId, date: x.date, title: x.description, detail: `Your share in ${x.groupName}`,
      amount: x.amount, href: `/group/${x.groupId}/expense?expenseId=${x.expenseId}`,
    })),
  ];
  const days = [...new Set(entries.map((e) => e.date))].sort().reverse();

  return (
    <Screen onRefresh={reload}>
      <Pad>
        <T size="title">{category ?? "All expenses"}</T>
        <T tone="soft">{monthTitle(month)}, {rupees(round(entries.reduce((t, e) => t + e.amount, 0)))}</T>
      </Pad>
      {entries.length === 0 && <Section><Empty text="Nothing here this month." /></Section>}
      {days.map((day) => (
        <Section key={day} title={dayTitle(day)}>
          {entries.filter((e) => e.date === day).map((e, i, all) => (
            <Row
              key={e.key} title={e.title} detail={e.detail} value={rupees(e.amount)}
              last={i === all.length - 1} onPress={() => router.push(e.href)}
            />
          ))}
        </Section>
      ))}
    </Screen>
  );
}
