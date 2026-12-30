import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Platform, Pressable, View } from "react-native";
import { api, messageOf } from "../lib/api";
import { rupees, today, toAmount } from "../lib/format";
import { useMyId } from "../lib/me";
import { parseQuickText } from "../lib/quickText";
import { useColors } from "../lib/theme";
import type { Category, CheckResult, PaymentMethod, Spend, SpendInput } from "../lib/types";
import { forgetSlip, keepSlip, pickSlip, readSlip, savedSlip } from "../slip/slipImage";
import { CategorySheet, DateField } from "./pickers";
import {
  Button, Choices, ErrorText, Field, IconButton, Input, Notice, Pad, s, Screen, Section, Sheet, T, TextButton,
} from "./ui";

type Line = {
  key: number; name: string; amount: string;
  category: Category;
  /** Picked by the person, so suggestions must not replace it. */
  chosen: boolean;
};

let nextKey = 0;
const line = (name = "", amount: number | string = "", category: Category = "Other", chosen = false): Line => ({
  key: nextKey++, name, amount: String(amount), category, chosen,
});
const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "UPI", label: "UPI" }, { value: "CARD", label: "Card" }, { value: "CASH", label: "Cash" }, { value: "OTHER", label: "Other" },
];

export function SpendForm({ spend, startWithScan }: { spend?: Spend; startWithScan?: boolean }) {
  const me = useMyId();
  const c = useColors();
  const [lines, setLines] = useState<Line[]>(() =>
    spend ? spend.items.map((i) => line(i.name, i.amount, i.category, true)) : [line()],
  );
  const [merchant, setMerchant] = useState(spend?.merchant ?? "");
  const [date, setDate] = useState(spend?.date ?? today());
  const [method, setMethod] = useState<PaymentMethod>(spend?.method ?? "UPI");
  const [note, setNote] = useState(spend?.note ?? "");
  const [slip, setSlip] = useState<{ uri: string; isNew: boolean } | null>(() => {
    const uri = spend && savedSlip(spend.id);
    return uri ? { uri, isNew: false } : null;
  });
  const [slipTotal, setSlipTotal] = useState<number | null>(null);
  const [quick, setQuick] = useState("");
  const [checks, setChecks] = useState<CheckResult["checks"]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"reading" | "saving" | "deleting" | null>(null);
  const [sheet, setSheet] = useState<"scan" | "slip" | null>(null);
  const [categoryFor, setCategoryFor] = useState<number | null>(null);

  const edit = (key: number, change: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));
  const filled = lines.filter((l) => l.name.trim() || l.amount.trim());
  const total = Math.round(filled.reduce((t, l) => t + (toAmount(l.amount) ?? 0), 0) * 100) / 100;
  const gap = slipTotal === null ? 0 : Math.round((slipTotal - total) * 100) / 100;

  /* Categories and checks, refreshed shortly after typing stops */

  const usable = filled.filter((l) => l.name.trim() && toAmount(l.amount));
  const draft = JSON.stringify({
    id: spend?.id, merchant, date,
    items: usable.map((l) => ({ name: l.name.trim(), amount: toAmount(l.amount), category: l.chosen ? l.category : undefined })),
  });
  const checkedDraft = useRef("");
  const keys = useRef<number[]>([]);
  keys.current = usable.map((l) => l.key);

  const runCheck = useCallback(async () => {
    const order = keys.current;
    if (order.length === 0) {
      setChecks([]);
      return [];
    }
    const result = await api<CheckResult>("POST", `/members/${me}/spends/check`, JSON.parse(draft));
    checkedDraft.current = draft;
    setChecks(result.checks);
    setLines((all) =>
      all.map((l) => {
        const suggestion = result.suggestions[order.indexOf(l.key)];
        return suggestion && !l.chosen ? { ...l, category: suggestion.category } : l;
      }),
    );
    return result.checks;
  }, [draft, me]);

  useEffect(() => {
    if (draft === checkedDraft.current) return;
    // A failed check must not block typing. Saving checks again and reports it.
    const timer = setTimeout(() => void runCheck().catch(() => {}), 600);
    return () => clearTimeout(timer);
  }, [draft, runCheck]);

  /* Filling the form from a slip or a sentence */

  const filledFromSlip = useRef(false);
  const scan = useCallback(async (from: "camera" | "library") => {
    setSheet(null);
    setError(null);
    // iOS can't open the camera while the sheet is still sliding away.
    if (Platform.OS === "ios") await new Promise((done) => setTimeout(done, 500));
    try {
      const uri = await pickSlip(from);
      if (!uri) return;
      setSlip({ uri, isNew: true });
      setBusy("reading");
      // Nothing from an earlier photo may stay behind if this one can't be read.
      if (filledFromSlip.current) {
        filledFromSlip.current = false;
        setLines([line()]);
        setMerchant("");
        setDate(today());
        setSlipTotal(null);
      }
      const read = await readSlip(uri);
      filledFromSlip.current = true;
      if (read.items.length) setLines(read.items.map((i) => line(i.name, i.amount)));
      if (read.merchant) setMerchant(read.merchant);
      if (read.date) setDate(read.date);
      if (read.method) setMethod(read.method);
      setSlipTotal(read.total);
      if (!read.items.length) {
        setError("No prices could be read from this image. Try a flatter, brighter photo, or type the items in.");
      }
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }, []);

  const [opened, setOpened] = useState(false);
  if (startWithScan && !opened) {
    setOpened(true);
    setSheet("scan");
  }

  const addQuick = () => {
    const { items, skipped } = parseQuickText(quick);
    if (items.length) setLines([...filled, ...items.map((i) => line(i.name, i.amount))]);
    setQuick(skipped.join(", "));
    setError(skipped.length ? `Couldn't find a name and a price in: ${skipped.join(", ")}` : null);
  };

  /* Saving */

  const save = async () => {
    setError(null);
    if (filled.length === 0) return setError("Add at least one item.");
    const bad = filled.find((l) => !l.name.trim() || !toAmount(l.amount));
    if (bad) return setError(bad.name.trim() ? `Enter a price for ${bad.name.trim()}.` : "Give every item a name.");
    setBusy("saving");
    try {
      // Never save past a warning that hasn't been on screen yet.
      if (draft !== checkedDraft.current && (await runCheck()).length > 0) {
        setBusy(null);
        return;
      }
      const input: SpendInput = {
        merchant: merchant.trim(), date, method, note: note.trim(), source: slip ? "SLIP" : "MANUAL",
        items: filled.map((l) => ({
          name: l.name.trim(), amount: toAmount(l.amount)!,
          // Left out when nothing was found, so the server decides with its latest history.
          category: l.chosen || l.category !== "Other" ? l.category : undefined,
        })),
      };
      const saved = await (spend ? api<Spend>("PUT", `/spends/${spend.id}`, input) : api<Spend>("POST", `/members/${me}/spends`, input));
      if (slip?.isNew) {
        await keepSlip(slip.uri, saved.id).catch(() => {
          Alert.alert("Expense saved", "The slip photo couldn't be kept on this phone.");
        });
      }
      router.back();
    } catch (e) {
      setError(messageOf(e));
      setBusy(null);
    }
  };

  const remove = () =>
    Alert.alert("Delete this expense?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          setBusy("deleting");
          try {
            await api("DELETE", `/spends/${spend!.id}`);
            forgetSlip(spend!.id);
            router.back();
          } catch (e) {
            setError(messageOf(e));
            setBusy(null);
          }
        },
      },
    ]);

  return (
    <Screen
      footer={
        <>
          <ErrorText text={error} />
          <View style={[s.between, { gap: 16 }]}>
            <View>
              <T size="small" tone="soft">Total</T>
              <T size="title">{rupees(total)}</T>
            </View>
            <Button label={checks.length ? "Save anyway" : "Save"} onPress={save} busy={busy === "saving"} disabled={!!busy || total <= 0} />
          </View>
        </>
      }
    >
      <Pad gap={14}>
        {slip ? (
          <View style={[s.row, { gap: 14 }]}>
            <Pressable onPress={() => setSheet("slip")} accessibilityRole="imagebutton" accessibilityLabel="Open slip">
              <Image source={{ uri: slip.uri }} style={{ width: 56, height: 72, borderRadius: 6, backgroundColor: c.sunken }} />
            </Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              {busy === "reading" ? (
                <View style={s.row}><ActivityIndicator color={c.soft} /><T>Reading the slip</T></View>
              ) : (
                <T>{slip.isNew ? "Check the items against your slip" : "Slip"}</T>
              )}
              <TextButton label="Use another photo" onPress={() => setSheet("scan")} />
            </View>
          </View>
        ) : (
          !spend && (
            <>
              <Button label="Scan or upload a slip" kind="secondary" icon="camera" onPress={() => setSheet("scan")} />
              <View style={s.row}>
                <Input
                  style={{ flex: 1 }} placeholder="Or type: chai 40, petrol 1200" accessibilityLabel="Type several items at once"
                  value={quick} onChangeText={setQuick} onSubmitEditing={addQuick} returnKeyType="done"
                />
                {quick.trim() ? <Button label="Add" kind="secondary" onPress={addQuick} /> : null}
              </View>
            </>
          )
        )}
      </Pad>

      <Section title="Items" action={<TextButton label="Add item" onPress={() => setLines([...lines, line()])} />}>
        <Pad gap={16}>
          {lines.map((l) => (
            <View key={l.key} style={{ gap: 6 }}>
              <View style={s.row}>
                <Input
                  style={{ flex: 1 }} placeholder="Item" accessibilityLabel="Item name"
                  value={l.name} onChangeText={(name) => edit(l.key, { name })}
                />
                <Input
                  style={{ width: 104, textAlign: "right" }} placeholder="₹0" accessibilityLabel={`Price of ${l.name || "item"}`}
                  keyboardType="numbers-and-punctuation" value={l.amount} onChangeText={(amount) => edit(l.key, { amount })}
                />
              </View>
              <View style={[s.between, { paddingLeft: 14 }]}>
                <TextButton label={l.category === "Other" && !l.chosen ? "Choose category" : l.category} onPress={() => setCategoryFor(l.key)} />
                {lines.length > 1 && (
                  <IconButton name="x" label={`Remove ${l.name || "item"}`} onPress={() => setLines(lines.filter((x) => x.key !== l.key))} />
                )}
              </View>
            </View>
          ))}
          {gap !== 0 && filled.length > 0 && (
            <Notice
              text={`The slip total is ${rupees(slipTotal!)}, but these items add up to ${rupees(total)}.`}
              action={
                <TextButton
                  label={gap > 0 ? `Add the missing ${rupees(gap)}` : `Take off ${rupees(-gap)}`}
                  onPress={() => setLines([...filled, line(gap > 0 ? "Not itemised" : "Discount", gap)])}
                />
              }
            />
          )}
          {checks.map((check) => <Notice key={check.text} text={check.text} />)}
        </Pad>
      </Section>

      <Section title="Details">
        <Pad gap={16}>
          <Field label="Shop (optional)" value={merchant} onChangeText={setMerchant} />
          <DateField value={date} onChange={setDate} />
          <Choices label="Paid with" options={METHODS} value={method} onChange={setMethod} />
          <Field label="Note (optional)" value={note} onChangeText={setNote} />
          {spend && <Button label="Delete expense" kind="danger" onPress={remove} busy={busy === "deleting"} disabled={!!busy} />}
        </Pad>
      </Section>

      <CategorySheet
        open={categoryFor !== null} onClose={() => setCategoryFor(null)}
        onPick={(category) => edit(categoryFor!, { category, chosen: true })}
      />
      <Sheet title="Add a slip" open={sheet === "scan"} onClose={() => setSheet(null)}>
        <Pad gap={10}>
          <T tone="soft">The text is read on this phone. The photo is not uploaded.</T>
          <Button label="Take a photo" icon="camera" onPress={() => void scan("camera")} />
          <Button label="Choose from gallery" icon="image" kind="secondary" onPress={() => void scan("library")} />
        </Pad>
      </Sheet>
      <Sheet title="Slip" open={sheet === "slip"} onClose={() => setSheet(null)}>
        {slip && <Image source={{ uri: slip.uri }} resizeMode="contain" style={{ width: "100%", height: 520 }} />}
      </Sheet>
    </Screen>
  );
}
