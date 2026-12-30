import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Bar, MonthColumns } from "../../components/charts";
import { MonthSwitch } from "../../components/pickers";
import { Button, Empty, Loading, Notice, Pad, Row, Screen, Section, T, TextButton } from "../../components/ui";
import { addMonths, monthName, plural, roundRupees, thisMonth } from "../../lib/format";
import { useMyId } from "../../lib/me";
import type { Dashboard } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

function comparison(d: Dashboard): string {
  if (d.previousTotal === 0) return "";
  const before = monthName(addMonths(d.month, -1));
  const diff = d.total - d.previousTotal;
  const when = d.previousIsPartial ? `by this day in ${before}` : `in ${before}`;
  if (Math.abs(diff) < 1) return `The same as ${when}`;
  return `${roundRupees(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than ${when}`;
}

const budgetText = (amount: number, limit: number) =>
  amount > limit ? `${roundRupees(amount - limit)} over budget` : `${roundRupees(limit - amount)} left of ${roundRupees(limit)}`;

export default function Spending() {
  const me = useMyId();
  const [month, setMonth] = useState(thisMonth);
  const { data, error, reload } = useLoad<Dashboard>(`/members/${me}/dashboard?month=${month}`);

  const scale = data ? Math.max(...data.categories.flatMap((c) => [c.amount, c.limit ?? 0]), 1) : 1;
  return (
    <Screen top onRefresh={reload}>
      <Pad gap={16}>
        <MonthSwitch month={month} onChange={setMonth} />
        {data && (
          <View>
            <T size="hero">{roundRupees(data.total)}</T>
            {comparison(data) ? <T tone="soft">{comparison(data)}</T> : null}
            {data.groupShare > 0 && <T tone="soft">Includes {roundRupees(data.groupShare)}, your share of group expenses</T>}
          </View>
        )}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button grow label="Add expense" onPress={() => router.push("/spend/new")} />
          <Button grow label="Scan slip" kind="secondary" icon="camera" onPress={() => router.push("/spend/new?scan=1")} />
        </View>
      </Pad>

      {!data ? (
        <Loading error={error} onRetry={reload} />
      ) : (
        <>
          {data.checks.length > 0 && (
            <Section title="Worth checking">
              <Pad gap={10}>
                {data.checks.slice(0, 3).map((check) => (
                  <Notice
                    key={check.text} text={check.text}
                    action={<TextButton label="Open" onPress={() => router.push(`/spend/${check.spendIds.at(-1)}`)} />}
                  />
                ))}
              </Pad>
            </Section>
          )}

          {data.insights.length > 0 && (
            <Section title="Summary">
              <Pad gap={8}>{data.insights.map((line) => <T key={line}>{line}</T>)}</Pad>
            </Section>
          )}

          <Section title="By category" action={<TextButton label="Budgets" onPress={() => router.push("/budgets")} />}>
            {data.categories.length === 0 && <Empty text="Nothing spent this month yet." />}
            {data.categories.map((c, i) => (
              <Row
                key={c.category} title={c.category} value={roundRupees(c.amount)}
                last={i === data.categories.length - 1}
                onPress={() => router.push(`/spends?month=${month}&category=${encodeURIComponent(c.category)}`)}
              >
                <Bar
                  share={c.amount / scale} limitShare={c.limit === null ? undefined : c.limit / scale}
                  over={c.limit !== null && c.amount > c.limit}
                />
                {c.limit !== null && (
                  <T size="small" tone={c.amount > c.limit ? "owe" : "soft"} style={{ marginTop: 8 }}>{budgetText(c.amount, c.limit)}</T>
                )}
              </Row>
            ))}
          </Section>

          {data.items.length > 0 && (
            <Section title="Top items">
              {data.items.map((item, i) => (
                <Row
                  key={`${item.name}${i}`} title={item.name} value={roundRupees(item.amount)}
                  detail={item.times > 1 ? `${item.category}, ${plural(item.times, "time")}` : item.category}
                  last={i === data.items.length - 1}
                />
              ))}
            </Section>
          )}

          <Section title="Last 6 months">
            <MonthColumns trend={data.trend} month={month} />
          </Section>

          <Section>
            <Row
              title={`Everything in ${monthName(month)}`} last
              onPress={() => router.push(`/spends?month=${month}`)}
            />
          </Section>
        </>
      )}
    </Screen>
  );
}
