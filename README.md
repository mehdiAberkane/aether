# Aether

Application de bureau native Windows (Tauri + React + TypeScript) pour piloter, regrouper et automatiser tous vos appareils connectés via **Home Assistant**.

## Architecture

- **`docker/`** : Stack Docker locale (**Home Assistant** + **Mosquitto MQTT** + **Govee2MQTT** en profil optionnel).
- **Application Tauri** *(à la racine)* : Interface Windows native avec tableau de bord complet, groupes personnalisés, automatisations/logiques, raccourcis clavier globaux et icône dans la barre système.

## Sécurité (dépôt public)

Aucune donnée personnelle, clé API ou configuration Home Assistant n'est versionnée :
- Tous les fichiers `.env` et les volumes `docker/homeassistant/`, `docker/mosquitto/data/` et `docker/govee2mqtt/` sont ignorés par Git.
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
