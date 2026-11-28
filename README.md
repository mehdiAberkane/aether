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
```

### Configuration GitHub recommandée (`main` + auto-merge)

Le workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) valide automatiquement chaque Pull Request (`checks`, `workflows`, `dependency-review`).

Pour activer le flux **PR → CI verte → auto-merge** sur `main` :
1. **Settings → General → Pull Requests** : cocher **Allow auto-merge** et **Automatically delete head branches**.
2. **Settings → Branches** (ou **Rulesets**) sur `main` :
   - Activer **Require status checks to pass before merging** et ajouter les checks requis : `checks`, `workflows`, `dependency-review`.
   - Optionnel : activer **Require branches to be up to date before merging**.
3. Sur une Pull Request : activer l'auto-merge via l'interface GitHub ou `gh pr merge --auto --squash`.
