import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { CategorySheet, DateField } from "../../../components/pickers";
import { UserSearch } from "../../../components/UserSearch";
import {
  Button, CheckRow, Choices, ErrorText, Field, Input, Loading, Pad, Picker, Row, s, Screen, Section, Sheet, T, TextButton,
} from "../../../components/ui";
import { api, messageOf } from "../../../lib/api";
import { rupees, today, toAmount } from "../../../lib/format";
import { useMyId } from "../../../lib/me";
import type { Category, GroupBundle, GroupExpense, Person, SplitType } from "../../../lib/types";
import { useLoad } from "../../../lib/useLoad";

const SPLITS: { value: SplitType; label: string }[] = [
  { value: "EQUAL", label: "Equally" }, { value: "EXACT", label: "Amount" },
  { value: "PERCENT", label: "Percent" }, { value: "SHARES", label: "Shares" },
];

export default function ExpenseScreen() {
  const { id, expenseId } = useLocalSearchParams<{ id: string; expenseId?: string }>();
  const { data, error, reload } = useLoad<GroupBundle>(`/groups/${id}/bundle`);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;
  const expense = data.expenses.find((e) => e.id === expenseId);
  if (expenseId && !expense) return <Screen><Pad><T>This expense was deleted.</T></Pad></Screen>;
  return <ExpenseForm group={data} expense={expense} />;
}

function ExpenseForm({ group, expense }: { group: GroupBundle; expense?: GroupExpense }) {
  const me = useMyId();
  const [description, setDescription] = useState(expense?.description ?? "");
  const [amount, setAmount] = useState(expense ? String(expense.amount) : "");
  const [paidBy, setPaidBy] = useState(expense?.paidBy ?? me);
  const [date, setDate] = useState(expense?.date ?? today());
  const [category, setCategory] = useState<Category | undefined>(expense?.category);
  const [split, setSplit] = useState<SplitType>(expense?.splitType ?? "EQUAL");
  const [included, setIncluded] = useState<string[]>(
    expense?.participants.map((p) => p.memberId) ?? group.members.map((m) => m.id),
  );
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries((expense?.participants ?? []).map((p) => [p.memberId, String(p.value ?? "")])),
  );
  const [sheet, setSheet] = useState<"payer" | "category" | "add" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // People who left the group stay visible on expenses they were part of.
  const gone = [...new Set([...(expense?.participants.map((p) => p.memberId) ?? []), expense?.paidBy ?? me])]
    .filter((x) => !group.members.some((m) => m.id === x));
  const [added, setAdded] = useState<Person[]>([]);
  const joined = [...group.members, ...added.filter((p) => !group.members.some((m) => m.id === p.id))];
  const people = [...joined, ...gone.map((x) => ({ id: x, name: "Someone who left" }))];
  const nameOf = (x: string) => (x === me ? "You" : (people.find((p) => p.id === x)?.name ?? ""));

  const total = toAmount(amount) ?? 0;
  const entered = Math.round(people.reduce((t, p) => t + (toAmount(values[p.id] ?? "") ?? 0), 0) * 100) / 100;
  const left = Math.round(((split === "EXACT" ? total : 100) - entered) * 100) / 100;
  const splitHint =
    split === "EQUAL"
      ? included.length && total > 0 ? `About ${rupees(Math.round((total / included.length) * 100) / 100)} each` : ""
      : split === "SHARES"
        ? "For example, 2 for a couple and 1 for a single person."
        : left === 0
          ? "Adds up."
          : `${split === "EXACT" ? rupees(Math.abs(left)) : `${Math.abs(left)}%`} ${left > 0 ? "left to split" : "too much"}`;

  /** Anyone found by search joins the group, so they can see this expense and their balance. */
  const addPerson = async (p: Person) => {
    if (people.some((x) => x.id === p.id)) return setSheet(null);
    setSheet(null);
    setError(null);
    try {
      await api("POST", `/groups/${group.id}/members`, { memberIds: [p.id] });
      setAdded((all) => [...all, p]);
      setIncluded((all) => [...all, p.id]);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const save = async () => {
    const participants =
      split === "EQUAL"
        ? included.map((memberId) => ({ memberId }))
        : people
            .map((p) => ({ memberId: p.id, value: toAmount(values[p.id] ?? "") ?? 0 }))
            .filter((p) => p.value !== 0);
    if (participants.length === 0) return setError("Choose at least one person to split with.");
    setBusy(true);
    setError(null);
    const body = { description, amount: total, paidBy, splitType: split, participants, category, date };
    try {
      await (expense ? api("PUT", `/expenses/${expense.id}`, body) : api("POST", `/groups/${group.id}/expenses`, body));
      router.back();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };
  const remove = () =>
    Alert.alert("Delete this expense?", "Everyone's balance changes.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: () => api("DELETE", `/expenses/${expense!.id}`).then(() => router.back(), (e: unknown) => setError(messageOf(e))),
      },
    ]);

  return (
    <Screen
      footer={<><ErrorText text={error} /><Button label="Save" onPress={save} busy={busy} disabled={!description.trim() || total <= 0} /></>}
    >
      <Pad gap={16}>
        <Field label="What was it for?" placeholder="Electricity bill" value={description} onChangeText={setDescription} />
        <Field label="Amount" placeholder="₹0" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        <Picker label="Paid by" value={nameOf(paidBy)} onPress={() => setSheet("payer")} />
        <DateField value={date} onChange={setDate} />
        <Picker label="Category" value={category ?? "Automatic"} onPress={() => setSheet("category")} />
        <Choices label="Split" options={SPLITS} value={split} onChange={setSplit} />
        <View>
          {splitHint ? <T size="small" tone={split !== "EQUAL" && split !== "SHARES" && left < 0 ? "owe" : "soft"}>{splitHint}</T> : null}
          {people.map((p) =>
            split === "EQUAL" ? (
              <CheckRow
                key={p.id} label={nameOf(p.id)} on={included.includes(p.id)}
                onPress={() => setIncluded((x) => (x.includes(p.id) ? x.filter((y) => y !== p.id) : [...x, p.id]))}
              />
            ) : (
              <View key={p.id} style={[s.between, { marginTop: 10 }]}>
                <T>{nameOf(p.id)}</T>
                <Input
                  style={{ width: 120, textAlign: "right" }} keyboardType="decimal-pad" accessibilityLabel={`${nameOf(p.id)}, ${split.toLowerCase()}`}
                  placeholder={split === "EXACT" ? "₹0" : split === "PERCENT" ? "0%" : "0"}
                  value={values[p.id] ?? ""} onChangeText={(v) => setValues((all) => ({ ...all, [p.id]: v }))}
                />
              </View>
            ),
          )}
          <View style={{ alignItems: "flex-start", marginTop: 16 }}>
            <TextButton label="Add someone to this split" onPress={() => setSheet("add")} />
          </View>
        </View>
      </Pad>
      {expense && (
        <Section><Pad><Button label="Delete expense" kind="danger" onPress={remove} /></Pad></Section>
      )}
      <Sheet title="Paid by" open={sheet === "payer"} onClose={() => setSheet(null)}>
        {people.map((p) => <Row key={p.id} title={nameOf(p.id)} onPress={() => { setPaidBy(p.id); setSheet(null); }} />)}
      </Sheet>
      <Sheet title="Add someone" open={sheet === "add"} onClose={() => setSheet(null)}>
        <Pad gap={8}>
          <UserSearch label={`They also join ${group.name}`} chosen={people.map((p) => p.id)} onPick={(p) => void addPerson(p)} />
        </Pad>
      </Sheet>
      <CategorySheet open={sheet === "category"} onClose={() => setSheet(null)} onPick={setCategory} />
    </Screen>
  );
}
