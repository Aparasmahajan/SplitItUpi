import { useLocalSearchParams } from "expo-router";
import { SpendForm } from "../../components/SpendForm";

export default function NewSpend() {
  const { scan } = useLocalSearchParams<{ scan?: string }>();
  return <SpendForm startWithScan={scan === "1"} />;
}
