import { useState } from "react";
import { Pressable, View } from "react-native";
import { addMonths, dayTitle, isoDate, monthTitle, parseDate, today } from "../lib/format";
import { useColors } from "../lib/theme";
import { CATEGORIES, type Category } from "../lib/types";
import { GUTTER, IconButton, Picker, Row, s, Sheet, T } from "./ui";

export function DateField({ value, onChange }: { value: string; onChange: (date: string) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));

  const first = parseDate(month);
  const blanks = (first.getDay() + 6) % 7; // weeks start on Monday
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = [...Array<null>(blanks).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];

  return (
    <>
      <Picker
        label="Date"
        value={dayTitle(value)}
        onPress={() => {
          setMonth(value.slice(0, 7));
          setOpen(true);
        }}
      />
      <Sheet title="Date" open={open} onClose={() => setOpen(false)}>
        <View style={{ paddingHorizontal: GUTTER, paddingBottom: 12 }}>
          <View style={[s.between, { marginBottom: 8 }]}>
            <IconButton name="chevron-left" label="Previous month" onPress={() => setMonth(addMonths(month, -1))} />
            <T strong>{monthTitle(month)}</T>
            <IconButton name="chevron-right" label="Next month" onPress={() => setMonth(addMonths(month, 1))} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <T key={i} size="small" tone="soft" style={{ width: `${100 / 7}%`, textAlign: "center" }}>{d}</T>
            ))}
            {cells.map((day, i) => {
              const date = day && isoDate(new Date(first.getFullYear(), first.getMonth(), day, 12));
              const on = date === value;
              return (
                <View key={i} style={{ width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center" }}>
                  {date && (
                    <Pressable
                      accessibilityRole="button" accessibilityLabel={dayTitle(date)} accessibilityState={{ selected: on }}
                      onPress={() => {
                        onChange(date);
                        setOpen(false);
                      }}
                      style={{
                        width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center",
                        backgroundColor: on ? c.accent : undefined,
                      }}
                    >
                      <T strong={on || date === today()} style={on && { color: c.onAccent }}>{day}</T>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      </Sheet>
    </>
  );
}

export function CategorySheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (c: Category) => void }) {
  return (
    <Sheet title="Category" open={open} onClose={onClose}>
      {CATEGORIES.map((category) => (
        <Row
          key={category} title={category}
          onPress={() => {
            onPick(category);
            onClose();
          }}
        />
      ))}
    </Sheet>
  );
}

export function MonthSwitch({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <View style={s.between}>
      <T size="title" accessibilityRole="header">{monthTitle(month)}</T>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <IconButton name="chevron-left" label="Previous month" onPress={() => onChange(addMonths(month, -1))} />
        <IconButton
          name="chevron-right" label="Next month" disabled={month >= today().slice(0, 7)}
          onPress={() => onChange(addMonths(month, 1))}
        />
      </View>
    </View>
  );
}
