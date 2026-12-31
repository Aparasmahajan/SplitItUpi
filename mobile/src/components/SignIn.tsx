import { useState } from "react";
import { View } from "react-native";
import { api, messageOf } from "../lib/api";
import { type Session, useSession } from "../lib/me";
import { Button, ErrorText, Field, Pad, Screen, T, TextButton } from "./ui";

export function SignIn() {
  const { logIn } = useSession();
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState({ username: "", password: "", name: "", upiId: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    onChangeText: (value: string) => setForm((f) => ({ ...f, [key]: value })),
  });
  const ready = form.username.trim() && form.password && (!isNew || form.name.trim());

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { username, password } = form;
      logIn(await api<Session>("POST", isNew ? "/auth/signup" : "/auth/login", isNew ? form : { username, password }));
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen top>
      <Pad gap={18}>
        <View style={{ marginTop: 32, gap: 6 }}>
          <T size="title" accessibilityRole="header">{isNew ? "Create your account" : "Log in to SplitIt"}</T>
          <T tone="soft">
            {isNew ? "Friends find you by your username when they split a bill." : "Track your spending and split bills with friends."}
          </T>
        </View>
        {isNew && <Field label="Your name" autoComplete="name" autoCapitalize="words" {...bind("name")} />}
        <Field
          label="Username" autoCapitalize="none" autoCorrect={false} autoComplete={isNew ? "username-new" : "username"}
          hint={isNew ? "3 to 20 letters, numbers, dots or underscores." : undefined} {...bind("username")}
        />
        <Field
          label="Password" secureTextEntry autoCapitalize="none" autoComplete={isNew ? "new-password" : "current-password"}
          hint={isNew ? "At least 8 characters. It can't be recovered by email, so keep it safe." : undefined} {...bind("password")}
        />
        {isNew && (
          <Field
            label="UPI ID (optional)" placeholder="name@okaxis" autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
            hint="People you share a group with see it, so they can pay you." {...bind("upiId")}
          />
        )}
        <ErrorText text={error} />
        <Button label={isNew ? "Create account" : "Log in"} onPress={() => void submit()} busy={busy} disabled={!ready} />
        <View style={{ alignItems: "center", paddingTop: 4 }}>
          <TextButton
            label={isNew ? "I already have an account" : "Create a new account"}
            onPress={() => {
              setIsNew(!isNew);
              setError(null);
            }}
          />
        </View>
      </Pad>
    </Screen>
  );
}
