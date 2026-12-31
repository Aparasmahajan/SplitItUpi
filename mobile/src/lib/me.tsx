import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import { setToken } from "./api";
import type { Profile } from "./types";

const KEY = "splitit.session";
export type Session = { token: string; user: Profile };

// The phone's encrypted storage. It doesn't exist in a browser, which is only used for development.
const storage =
  Platform.OS === "web"
    ? { get: () => AsyncStorage.getItem(KEY), set: (v: string) => AsyncStorage.setItem(KEY, v), clear: () => AsyncStorage.removeItem(KEY) }
    : { get: () => SecureStore.getItemAsync(KEY), set: (v: string) => SecureStore.setItemAsync(KEY, v), clear: () => SecureStore.deleteItemAsync(KEY) };

type Value = { session: Session | null; logIn: (s: Session) => void; logOut: () => void; setUser: (u: Profile) => void };
const Context = createContext<Value | null>(null);

/** Keeps the login on this phone. Renders nothing until it has been read. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>();

  const logOut = () => {
    setToken(null, () => {});
    setSession(null);
    void storage.clear();
  };
  const logIn = (next: Session) => {
    setToken(next.token, logOut);
    setSession(next);
    void storage.set(JSON.stringify(next));
  };
  useEffect(() => {
    storage
      .get()
      .then((saved) => (saved ? logIn(JSON.parse(saved) as Session) : setSession(null)))
      .catch(() => setSession(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at start
  }, []);

  if (session === undefined) return null;
  return (
    <Context.Provider value={{ session, logIn, logOut, setUser: (user) => session && logIn({ ...session, user }) }}>
      {children}
    </Context.Provider>
  );
}

export function useSession(): Value {
  const value = useContext(Context);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
/** For screens that only exist when someone is logged in. */
export const useMyId = () => useSession().session?.user.id ?? "";
