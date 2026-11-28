import { ConfigBackupSection } from "../components/ConfigBackupSection";
import { HaConnectionCard } from "../components/HaConnectionCard";
import { SystemPreferencesCard } from "../components/SystemPreferencesCard";

export function SettingsPage() {
  return (
    <>
      <HaConnectionCard />
      <SystemPreferencesCard />
      <ConfigBackupSection />
    </>
  );
}
