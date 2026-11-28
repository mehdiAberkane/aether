import { ConfigBackupSection } from "./components/ConfigBackupSection";
import "./App.css";

function App() {
  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>Aether</h1>
        <p className="app-tagline">
          Centre de contrôle domotique Windows — Paramètres &amp; sauvegarde portable
        </p>
      </header>

      <ConfigBackupSection />
    </main>
  );
}

export default App;
