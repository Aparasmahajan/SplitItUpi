import { useLocalSearchParams } from "expo-router";
import { SpendForm } from "../../components/SpendForm";
import { Loading, Screen } from "../../components/ui";
import type { Spend } from "../../lib/types";
import { useLoad } from "../../lib/useLoad";

export default function EditSpend() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useLoad<Spend>(`/spends/${id}`);
  if (!data) return <Screen><Loading error={error} onRetry={reload} /></Screen>;
  return <SpendForm key={data.id} spend={data} />;
}
