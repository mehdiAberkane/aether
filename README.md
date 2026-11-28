# Aether

Application de bureau native Windows (Tauri v2 + React + TypeScript) pour piloter, regrouper et automatiser tous vos appareils connectés via **Home Assistant**.

## Architecture

- **`docker/`** : Stack Docker locale (**Home Assistant** + **Mosquitto MQTT** + **Govee2MQTT** en profil optionnel).
- **`src/`** : Interface frontend React 19 + TypeScript + Vite.
- **`src-tauri/`** : Backend natif Rust (Tauri v2).

## Sécurité (dépôt public)

Aucune donnée personnelle, clé API ou configuration Home Assistant n'est versionnée :
- Tous les fichiers `.env` et les volumes `docker/homeassistant/`, `docker/mosquitto/data/`, `docker/mosquitto/log/` et `docker/govee2mqtt/` sont ignorés par Git.
- Les identifiants de connexion à Home Assistant (URL + Long-Lived Access Token) sont stockés localement sur la machine de l'utilisateur.

## Démarrage rapide

### 1. Lancer la stack Home Assistant

```powershell
cd docker
Copy-Item .env.example .env
docker compose up -d
```

Home Assistant est ensuite accessible sur `http://localhost:8123`.

### 2. Lancer Aether en développement

```powershell
npm install
npm run tauri dev
```

## Vérifications locales & CI GitHub

```powershell
npm run build
npm run lint
npm audit --audit-level=high
cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo audit
```

### Sécurité & CI GitHub (`main` + auto-merge)

- **[`.github/workflows/ci.yml`](.github/workflows/ci.yml)** : `checks` (build TS/Vite, ESLint, `npm audit`, `cargo fmt/clippy/test/audit`), `gitleaks` (anti-secrets), `workflows` (Zizmor) et `dependency-review`.
- **[`.github/workflows/codeql.yml`](.github/workflows/codeql.yml)** : analyse SAST CodeQL (`javascript-typescript`, `rust`, `actions`).
- **[`.github/dependabot.yml`](.github/dependabot.yml)** : mises à jour hebdomadaires groupées avec cooldown de 7 jours (`github-actions`, `npm`, `cargo`, `docker-compose`).
- **GitHub Security** : *Secret Scanning*, *Push Protection*, *Vulnerability Alerts* et *Dependabot Security Updates* activés.

Pour activer le flux **PR → CI verte → auto-merge** sur `main` :
1. **Settings → General → Pull Requests** : cocher **Allow auto-merge** et **Automatically delete head branches**.
2. **Settings → Branches** sur `main` : activer **Require status checks to pass before merging** (`checks`, `gitleaks`, `workflows`, `dependency-review`).
3. Sur une Pull Request : activer l'auto-merge via l'interface GitHub ou `gh pr merge --auto --squash`.
