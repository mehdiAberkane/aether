import { AppShell } from "./components/layout/AppShell";
import { AutomationsPage } from "./pages/AutomationsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GroupsPage } from "./pages/GroupsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShortcutsPage } from "./pages/ShortcutsPage";
import { AppProvider, useAppStore } from "./stores/appStore";
import "./App.css";

function PageRouter() {
  const { activePage } = useAppStore();

  switch (activePage) {
    case "dashboard":
      return <DashboardPage />;
    case "groups":
      return <GroupsPage />;
    case "automations":
      return <AutomationsPage />;
    case "shortcuts":
      return <ShortcutsPage />;
    case "settings":
      return <SettingsPage />;
  }
}

function App() {
  return (
    <AppProvider>
      <AppShell>
        <PageRouter />
      </AppShell>
    </AppProvider>
  );
}

export default App;
