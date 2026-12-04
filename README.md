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
npm run release:check
npm run build
npm run lint
npm run test:coverage
npm audit --audit-level=high
cd src-tauri
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo audit
```

### Sécurité & CI GitHub (`main` + auto-merge)

- **[`.github/workflows/ci.yml`](.github/workflows/ci.yml)** : `checks` (build TS/Vite, ESLint, Vitest + couverture avec seuils, `npm audit`, `cargo fmt/clippy/test/audit`), `gitleaks` (anti-secrets), `workflows` (Zizmor) et `dependency-review`.
- **[`.github/workflows/codeql.yml`](.github/workflows/codeql.yml)** : analyse SAST CodeQL (`javascript-typescript`, `rust`, `actions`).
- **[`.github/dependabot.yml`](.github/dependabot.yml)** : mises à jour hebdomadaires groupées avec cooldown de 7 jours (`github-actions`, `npm`, `cargo`, `docker-compose`).
- **GitHub Security** : *Secret Scanning*, *Push Protection*, *Vulnerability Alerts* et *Dependabot Security Updates* activés.

Pour activer le flux **PR → CI verte → auto-merge** sur `main` :
1. **Settings → General → Pull Requests** : cocher **Allow auto-merge** et **Automatically delete head branches**.
2. **Settings → Branches** sur `main` : activer **Require status checks to pass before merging** (`checks`, `gitleaks`, `workflows`, `dependency-review`, `analyze (javascript-typescript, ubuntu-latest)`, `analyze (rust, windows-latest)`, `analyze (actions, ubuntu-latest)`) ainsi que **Do not allow bypassing the above settings** (`enforce_admins: true`).
3. Sur une Pull Request : activer l'auto-merge via l'interface GitHub ou `gh pr merge --auto --squash`.

### Publication d'une release Windows (`.exe` / `.msi`) & mises à jour signées

Le workflow [`.github/workflows/release.yml`](.github/workflows/release.yml) se déclenche sur tout tag `vX.Y.Z` :
- il relance d'abord toute la CI (`ci.yml`) ;
- il compile le frontend et Rust **sans** la clé de signature, puis empaquette et signe les installeurs Windows (**NSIS `.exe`** et **MSI `.msi`**) avec la clé Minisign stockée exclusivement dans l'environnement GitHub **`release`** (restreint aux tags `v*.*.*`) ;
- il génère `latest.json` (manifeste pour `tauri-plugin-updater`) et `SHA256SUMS.txt`, puis publie la **GitHub Release**.

Aether vérifie automatiquement les mises à jour signées au démarrage (et sur demande dans **Paramètres → Mises à jour**) et rejette toute mise à jour non signée ou altérée grâce à la clé publique embarquée dans `src-tauri/tauri.conf.json`.

Procédure pour publier une nouvelle version :

```powershell
# 1. Synchroniser la version dans package.json, src-tauri/Cargo.toml et src-tauri/tauri.conf.json
npm run release:bump -- 0.2.0

# 2. Mettre à jour Cargo.lock et vérifier la cohérence
cargo check --manifest-path src-tauri/Cargo.toml
npm run release:check

# 3. Commiter (via PR sur main) puis créer et pousser le tag une fois fusionné sur main
git tag v0.2.0
git push origin v0.2.0
```

Pour vérifier l'intégrité d'un installeur téléchargé sous Windows :

```powershell
Get-FileHash .\Aether_0.2.0_x64-setup.exe -Algorithm SHA256
```

Chaque release joint également un **SBOM CycloneDX** (`Aether_x.y.z_sbom.cdx.json`) recensant les paquets npm, crates Rust et actions GitHub utilisés avec leurs versions exactes (généré par la CI via Syft, sans clé de signature).
