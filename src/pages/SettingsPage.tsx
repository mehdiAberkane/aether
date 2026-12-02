import { AppearanceCard } from "../components/AppearanceCard";
import { ConfigBackupSection } from "../components/ConfigBackupSection";
import { HaConnectionCard } from "../components/HaConnectionCard";
import { SystemPreferencesCard } from "../components/SystemPreferencesCard";
import { UpdatesCard } from "../components/UpdatesCard";

export function SettingsPage() {
  return (
    <>
      <HaConnectionCard />
      <AppearanceCard />
      <SystemPreferencesCard />
      <UpdatesCard />
      <ConfigBackupSection />
    </>
  );
}
