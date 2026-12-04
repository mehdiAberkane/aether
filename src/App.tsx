import { AppShell } from "./components/layout/AppShell";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { AutomationsPage } from "./pages/AutomationsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GroupsPage } from "./pages/GroupsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShortcutsPage } from "./pages/ShortcutsPage";
import { WatchtowerPage } from "./pages/WatchtowerPage";
import { AppProvider } from "./stores/appStore";
import { useUiStore } from "./stores/uiStore";
import "./App.css";

function PageRouter() {
  const { activePage } = useUiStore();

  switch (activePage) {
    case "dashboard":
      return <DashboardPage />;
    case "groups":
      return <GroupsPage />;
    case "automations":
      return <AutomationsPage />;
    case "shortcuts":
      return <ShortcutsPage />;
    case "watchtower":
      return <WatchtowerPage />;
    case "settings":
      return <SettingsPage />;
  }
}

function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell>
          <PageRouter />
        </AppShell>
      </AppProvider>
    </ErrorBoundary>
  );
}

export default App;
