import { useState } from "react";
import { Alert } from "react-native";
import { Button, ErrorText, Field, Pad, Screen, Section, T } from "../../components/ui";
import { api, messageOf } from "../../lib/api";
import { type Session, useSession } from "../../lib/me";
import type { Profile } from "../../lib/types";

export default function Account() {
  const { session, logIn, logOut, setUser } = useSession();
  const user = session!.user;
  const [form, setForm] = useState({ name: user.name, upiId: user.upiId, phone: user.phone, email: user.email });
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });
  const [closing, setClosing] = useState("");
  const [message, setMessage] = useState<{ at: "profile" | "password" | "close"; error?: string; done?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChangeText: (value: string) => setForm((f) => ({ ...f, [key]: value })),
  });
  const changed = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k].trim() !== user[k]);

  const run = async (at: "profile" | "password" | "close", work: () => Promise<string | undefined>) => {
    setBusy(at);
    setMessage(null);
    try {
      const done = await work();
      if (done) setMessage({ at, done });
    } catch (e) {
      setMessage({ at, error: messageOf(e) });
    }
    setBusy(null);
  };
  const Result = ({ at }: { at: string }) =>
    message?.at !== at ? null : message.error ? <ErrorText text={message.error} /> : <T size="small" tone="accent">{message.done}</T>;

  return (
    <Screen top>
      <Pad gap={18}>
        <T size="title" accessibilityRole="header">Account</T>
        <T tone="soft">Your username is @{user.username}. Friends use it to add you to a split.</T>
        <Field label="Name" autoCapitalize="words" {...bind("name")} />
        <Field
          label="UPI ID" placeholder="name@okaxis" autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
          hint="People you share a group with see it, so they can pay you." {...bind("upiId")}
        />
        <Field label="Phone (only you see this)" keyboardType="phone-pad" {...bind("phone")} />
        <Field label="Email (only you see this)" keyboardType="email-address" autoCapitalize="none" {...bind("email")} />
        <Result at="profile" />
        <Button
          label="Save" busy={busy === "profile"} disabled={!changed || !form.name.trim()}
          onPress={() => void run("profile", async () => {
            setUser(await api<Profile>("PATCH", "/me", form));
            return "Saved.";
          })}
        />
      </Pad>
      <Section title="Change password">
        <Pad gap={16}>
          <Field label="Current password" secureTextEntry autoCapitalize="none" value={passwords.currentPassword} onChangeText={(v) => setPasswords((p) => ({ ...p, currentPassword: v }))} />
          <Field label="New password" secureTextEntry autoCapitalize="none" hint="Other phones are logged out." value={passwords.newPassword} onChangeText={(v) => setPasswords((p) => ({ ...p, newPassword: v }))} />
          <Result at="password" />
          <Button
            label="Change password" kind="secondary" busy={busy === "password"} disabled={!passwords.currentPassword || !passwords.newPassword}
            onPress={() => void run("password", async () => {
              const { token } = await api<Pick<Session, "token">>("PUT", "/me/password", passwords);
              logIn({ token, user });
              setPasswords({ currentPassword: "", newPassword: "" });
              return "Password changed.";
            })}
          />
        </Pad>
      </Section>
      <Section>
        <Pad><Button label="Log out" kind="secondary" onPress={logOut} /></Pad>
      </Section>
      <Section title="Close account">
        <Pad gap={16}>
          <T tone="soft">Deletes your expenses and budgets. Settle up in your groups first.</T>
          <Field label="Your password" secureTextEntry autoCapitalize="none" value={closing} onChangeText={setClosing} />
          <Result at="close" />
          <Button
            label="Close account" kind="danger" busy={busy === "close"} disabled={!closing}
            onPress={() =>
              Alert.alert("Close your account?", "This can't be undone.", [
                { text: "Keep it", style: "cancel" },
                {
                  text: "Close account", style: "destructive",
                  onPress: () => void run("close", async () => {
                    await api("POST", "/me/close", { password: closing });
                    logOut();
                    return undefined;
                  }),
                },
              ])
            }
          />
        </Pad>
      </Section>
    </Screen>
  );
}
