# Discord Team Management Bot

Ein Discord-Bot für Teammitglieder und Rollen, wöchentliche Verfügbarkeit, Schichtplanung und Aufgaben. Daten werden lokal in SQLite gespeichert und pro Discord-Server getrennt.

## Voraussetzungen

- Node.js 20.12 oder neuer
- Eine Discord-Anwendung und ein Bot-Token im [Discord Developer Portal](https://discord.com/developers/applications)
- Bot-Einladung mit den Berechtigungen **Manage Roles** (nur falls der Bot Teamrollen zuweisen soll) und **Send Messages**. Benötigte OAuth2-Scopes: `bot` und `applications.commands`.

## Einrichtung

1. `npm install`
2. `.env.example` nach `.env` kopieren und `DISCORD_TOKEN` sowie `DISCORD_CLIENT_ID` setzen.
3. Optional `DISCORD_GUILD_ID` für sofortige Slash-Command-Updates in einem Testserver setzen. Ohne diese Variable werden globale Befehle registriert; deren Verteilung kann länger dauern.
4. `npm run register`
5. `npm start`

`DATABASE_PATH` kann optional auf einen anderen Speicherort zeigen. Der Standard ist `./data/team-management.sqlite`. `.env` und die Datenbankdateien werden nicht in Git aufgenommen.

## Befehle

- `/team liste`, `/team hinzufuegen mitglied [rolle]`, `/team entfernen mitglied`
- `/verfuegbarkeit setzen wochentag von bis`, `/verfuegbarkeit liste [mitglied]`
- `/schicht erstellen titel start ende plaetze`, `/schicht liste`, `/schicht uebernehmen id`, `/schicht absagen id`
- `/aufgabe erstellen titel [faellig] [mitglied]`, `/aufgabe liste`, `/aufgabe zuweisen id mitglied`, `/aufgabe erledigt id`

Teamänderungen, Schichten erstellen/löschen sowie Aufgaben erstellen/zuweisen erfordern die Discord-Berechtigung **Server verwalten**. Verfügbarkeiten werden von jedem Teammitglied selbst eingetragen. Nur Teammitglieder können Schichten übernehmen; zugewiesene Aufgaben können von der zuständigen Person erledigt werden. IDs findest du in den Listen. Zeiten werden für die Verfügbarkeit als UTC (`HH:MM`) und für Schichten/Aufgaben als ISO-8601 mit Zeitzone (zum Beispiel `2026-12-20T09:00:00Z`) angegeben. Discord zeigt Zeitstempel anschließend lokal an.

## Entwicklung

```sh
npm run check
npm test
```
