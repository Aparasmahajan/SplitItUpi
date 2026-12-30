import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

const KEY = "splitit.me";
type Me = { id: string | null; setId: (id: string | null) => void };
const Context = createContext<Me | null>(null);

/** Remembers which person is using this phone. Renders nothing until that is known. */
export function MeProvider({ children }: { children: ReactNode }) {
  const [id, setState] = useState<string | null>();
  useEffect(() => {
    AsyncStorage.getItem(KEY).then(setState, () => setState(null));
  }, []);
  if (id === undefined) return null;
  const setId = (next: string | null) => {
    setState(next);
    void (next ? AsyncStorage.setItem(KEY, next) : AsyncStorage.removeItem(KEY));
  };
  return <Context.Provider value={{ id, setId }}>{children}</Context.Provider>;
}

export function useMe(): Me {
  const me = useContext(Context);
  if (!me) throw new Error("useMe must be used inside MeProvider");
  return me;
}

/** For screens that only exist once someone is chosen. */
export const useMyId = () => useMe().id ?? "";
