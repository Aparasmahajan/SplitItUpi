import { useState } from "react";
import { Pressable, View } from "react-native";
import { roundRupees, shortMonth } from "../lib/format";
import { useColors } from "../lib/theme";
import type { Dashboard } from "../lib/types";
import { GUTTER, T } from "./ui";

/** `share` is 0 to 1. A budget shows as a tick on the same scale. */
export function Bar({ share, limitShare, over }: { share: number; limitShare?: number; over?: boolean }) {
  const c = useColors();
  return (
    <View style={{ height: 8, marginTop: 8, justifyContent: "center" }}>
      <View
        style={{
          width: `${Math.max(share * 100, share > 0 ? 1 : 0)}%`, height: 8,
          borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: over ? c.owe : c.bar,
        }}
      />
      {limitShare !== undefined && (
        <View
          style={{
            position: "absolute", left: `${Math.min(limitShare, 1) * 100}%`, marginLeft: -2,
            width: 2, height: 16, backgroundColor: c.ink,
          }}
        />
      )}
    </View>
  );
}

const HEIGHT = 120;

export function MonthColumns({ trend, month }: { trend: Dashboard["trend"]; month: string }) {
  const c = useColors();
  const [picked, setPicked] = useState<string | null>(null);
  const shown = trend.some((t) => t.month === picked) ? picked : month;
  const max = Math.max(...trend.map((t) => t.total), 1);
  return (
    <View style={{ paddingHorizontal: GUTTER, flexDirection: "row", marginTop: 8 }}>
      {trend.map((t) => (
        <Pressable
          key={t.month} onPress={() => setPicked(t.month)}
          accessibilityRole="button" accessibilityLabel={`${shortMonth(t.month)}, ${roundRupees(t.total)}`}
          style={{ flex: 1 }}
        >
          <View style={{ height: HEIGHT + 24, justifyContent: "flex-end", alignItems: "center", borderBottomWidth: 1, borderColor: c.line }}>
            {t.month === shown && (
              <T size="small" strong numberOfLines={1} style={{ width: 90, textAlign: "center" }}>{roundRupees(t.total)}</T>
            )}
            <View
              style={{
                width: 24, height: Math.max((t.total / max) * HEIGHT, t.total > 0 ? 2 : 0),
                borderTopLeftRadius: 4, borderTopRightRadius: 4,
                backgroundColor: t.month === shown ? c.bar : c.barRest,
              }}
            />
          </View>
          <T size="small" tone={t.month === shown ? "ink" : "soft"} style={{ textAlign: "center", marginTop: 6 }}>
            {shortMonth(t.month)}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
