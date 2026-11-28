import { ConfigBackupSection } from "../components/ConfigBackupSection";
import { HaConnectionCard } from "../components/HaConnectionCard";

export function SettingsPage() {
  return (
    <>
      <HaConnectionCard />
      <ConfigBackupSection />
    </>
  );
}
