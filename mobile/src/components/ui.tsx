import Feather from "@expo/vector-icons/Feather";
import { type ComponentProps, type ReactNode, useState } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, type TextInputProps, type TextProps, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "../lib/theme";

export const GUTTER = 20;
type IconName = ComponentProps<typeof Feather>["name"];

/* Text */

type Tone = "ink" | "soft" | "accent" | "owe";
const SIZES = {
  hero: { fontSize: 44, lineHeight: 52, fontWeight: "600", letterSpacing: -1 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: "600", letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 24, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 22 },
  small: { fontSize: 14, lineHeight: 20 },
} as const;

export function T({
  size = "body", tone = "ink", strong, right, style, ...rest
}: TextProps & { size?: keyof typeof SIZES; tone?: Tone; strong?: boolean; right?: boolean }) {
  const c = useColors();
  return (
    <Text
      {...rest}
      style={[
        SIZES[size],
        { color: c[tone] },
        strong && { fontWeight: "600" },
        right && { textAlign: "right", fontVariant: ["tabular-nums"] },
        style,
      ]}
    />
  );
}

export const Icon = ({ name, tone = "soft", size = 20 }: { name: IconName; tone?: Tone | "onAccent"; size?: number }) => (
  <Feather name={name} size={size} color={useColors()[tone]} />
);

/* Layout */

export function Screen({
  children, onRefresh, top, footer,
}: { children: ReactNode; onRefresh?: () => Promise<unknown>; top?: boolean; footer?: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={top ? 0 : 96}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: top ? insets.top + 12 : 12, paddingBottom: footer ? 24 : insets.bottom + 40 }}
        refreshControl={
          onRefresh && (
            <RefreshControl
              refreshing={refreshing}
              tintColor={c.soft}
              onRefresh={async () => {
                setRefreshing(true);
                await onRefresh();
                setRefreshing(false);
              }}
            />
          )
        }
      >
        {children}
      </ScrollView>
      {footer && (
        <View
          style={{
            paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: insets.bottom + 12,
            borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, gap: 8,
          }}
        >
          {footer}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

export const Pad = ({ children, gap = 0 }: { children: ReactNode; gap?: number }) => (
  <View style={{ paddingHorizontal: GUTTER, gap }}>{children}</View>
);

export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ marginTop: 32 }}>
      {title && (
        <View style={[s.between, { paddingHorizontal: GUTTER, marginBottom: 4, minHeight: 28 }]}>
          <T size="heading" accessibilityRole="header">{title}</T>
          {action}
        </View>
      )}
      {children}
    </View>
  );
}

/** A plain list row: label on the left, value on the right, hairline below. */
export function Row({
  title, detail, value, valueDetail, valueTone, onPress, last, children,
}: {
  title: string; detail?: string; value?: string; valueDetail?: string; valueTone?: Tone;
  onPress?: () => void; last?: boolean; children?: ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => ({ paddingHorizontal: GUTTER, backgroundColor: pressed ? c.sunken : undefined })}
    >
      <View style={{ paddingVertical: 13, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: c.line }}>
        <View style={[s.between, { gap: 16 }]}>
          <View style={{ flexShrink: 1 }}>
            <T numberOfLines={2}>{title}</T>
            {detail ? <T size="small" tone="soft">{detail}</T> : null}
          </View>
          {value ? (
            <View>
              <T right tone={valueTone} strong={!!valueTone}>{value}</T>
              {valueDetail ? <T size="small" tone="soft" right>{valueDetail}</T> : null}
            </View>
          ) : null}
        </View>
        {children}
      </View>
    </Pressable>
  );
}

/* Controls */

export function Button({
  label, onPress, kind = "primary", icon, busy, disabled, grow,
}: {
  label: string; onPress: () => void; kind?: "primary" | "secondary" | "danger"; icon?: IconName;
  busy?: boolean; disabled?: boolean; grow?: boolean;
}) {
  const c = useColors();
  const primary = kind === "primary";
  const tone = primary ? "onAccent" : kind === "danger" ? "owe" : "ink";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [
        s.button,
        primary ? { backgroundColor: c.accent } : { borderWidth: 1, borderColor: c.line },
        grow && { flex: 1 },
        { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={c[tone]} />
      ) : (
        <>
          {icon && <Icon name={icon} tone={tone} size={18} />}
          <Text style={{ fontSize: 16, fontWeight: "600", color: c[tone] }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function TextButton({ label, onPress, tone = "accent" }: { label: string; onPress: () => void; tone?: Tone }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={12} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <T tone={tone} strong style={{ fontSize: 15 }}>{label}</T>
    </Pressable>
  );
}

export function IconButton({ name, label, onPress, disabled }: { name: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={10}
      style={({ pressed }) => ({ padding: 4, opacity: disabled ? 0.25 : pressed ? 0.5 : 1 })}
    >
      <Icon name={name} />
    </Pressable>
  );
}

export function Input({ style, ...props }: TextInputProps) {
  const c = useColors();
  return (
    <TextInput
      placeholderTextColor={c.soft}
      {...props}
      style={[s.input, { backgroundColor: c.sunken, color: c.ink }, style]}
    />
  );
}

export function Field({ label, hint, ...input }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <T size="small" tone="soft">{label}</T>
      <Input accessibilityLabel={label} {...input} />
      {hint ? <T size="small" tone="soft">{hint}</T> : null}
    </View>
  );
}

/** Looks like an input and opens something when pressed. */
export function Picker({ label, value, onPress }: { label?: string; value: string; onPress: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {label && <T size="small" tone="soft">{label}</T>}
      <Pressable
        onPress={onPress} accessibilityRole="button" accessibilityLabel={label ? `${label}: ${value}` : value}
        style={({ pressed }) => [s.input, s.between, { backgroundColor: c.sunken, opacity: pressed ? 0.7 : 1 }]}
      >
        <T>{value}</T>
        <Icon name="chevron-down" size={18} />
      </Pressable>
    </View>
  );
}

export function Choices<V extends string>({
  label, options, value, onChange,
}: { label?: string; options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {label && <T size="small" tone="soft">{label}</T>}
      <View style={{ flexDirection: "row", backgroundColor: c.sunken, borderRadius: 8, padding: 3 }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value} onPress={() => onChange(o.value)}
              accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={{
                flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center", borderRadius: 6,
                backgroundColor: on ? c.bg : "transparent",
              }}
            >
              <T size="small" tone={on ? "ink" : "soft"} strong={on}>{o.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function CheckRow({ label, detail, on, onPress }: { label: string; detail?: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={{
        flexDirection: "row", alignItems: "center", gap: 14, minHeight: 50,
        borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line,
      }}
    >
      <Icon name={on ? "check-square" : "square"} tone={on ? "accent" : "soft"} />
      <T style={{ flex: 1 }}>{label}</T>
      {detail ? <T tone="soft" right>{detail}</T> : null}
    </Pressable>
  );
}

/** A list that slides up from the bottom. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: c.scrim }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: c.bg, paddingBottom: insets.bottom + 8, maxHeight: "75%" }}>
        <View style={[s.between, { paddingHorizontal: GUTTER, paddingVertical: 16 }]}>
          <T size="heading">{title}</T>
          <IconButton name="x" label="Close" onPress={onClose} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </Modal>
  );
}

/* States */

export function Notice({ text, action }: { text: string; action?: ReactNode }) {
  const c = useColors();
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: c.notice, borderRadius: 8, padding: 14, gap: 8 }}>
      <T style={{ fontSize: 15 }}>{text}</T>
      {action}
    </View>
  );
}

export const ErrorText = ({ text }: { text: string | null }) =>
  text ? <T tone="owe" size="small" accessibilityRole="alert">{text}</T> : null;

export function Loading({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  const c = useColors();
  return (
    <View style={{ padding: GUTTER, paddingTop: 64, alignItems: error ? "flex-start" : "center", gap: 16 }}>
      {error ? (
        <>
          <T>{error}</T>
          <Button label="Try again" kind="secondary" onPress={onRetry} />
        </>
      ) : (
        <ActivityIndicator color={c.soft} />
      )}
    </View>
  );
}

export const Empty = ({ text }: { text: string }) => (
  <Pad><T tone="soft" style={{ paddingVertical: 12 }}>{text}</T></Pad>
);

export const s = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  button: {
    minHeight: 48, borderRadius: 8, paddingHorizontal: 18, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: 8,
  },
  input: { minHeight: 48, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16 },
});
