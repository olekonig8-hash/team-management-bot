import {
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from "discord.js";

const weekdayChoices = [
  ["Montag", 1],
  ["Dienstag", 2],
  ["Mittwoch", 3],
  ["Donnerstag", 4],
  ["Freitag", 5],
  ["Samstag", 6],
  ["Sonntag", 7],
];

export const commandDefinitions = [
  new SlashCommandBuilder()
    .setName("team")
    .setDescription("Teammitglieder verwalten")
    .addSubcommand((sub) => sub.setName("liste").setDescription("Team anzeigen"))
    .addSubcommand((sub) => sub.setName("hinzufuegen").setDescription("Mitglied ins Team aufnehmen")
      .addUserOption((option) => option.setName("mitglied").setDescription("Discord-Mitglied").setRequired(true))
      .addRoleOption((option) => option.setName("rolle").setDescription("Optionale Teamrolle")))
    .addSubcommand((sub) => sub.setName("entfernen").setDescription("Mitglied aus dem Team entfernen")
      .addUserOption((option) => option.setName("mitglied").setDescription("Discord-Mitglied").setRequired(true))),
  new SlashCommandBuilder()
    .setName("verfuegbarkeit")
    .setDescription("Wöchentliche Verfügbarkeit verwalten")
    .addSubcommand((sub) => sub.setName("setzen").setDescription("Verfügbarkeit eintragen")
      .addIntegerOption((option) => option.setName("wochentag").setDescription("Wochentag").setRequired(true)
        .addChoices(...weekdayChoices.map(([name, value]) => ({ name, value }))))
      .addStringOption((option) => option.setName("von").setDescription("Startzeit, HH:MM (UTC)").setRequired(true))
      .addStringOption((option) => option.setName("bis").setDescription("Endzeit, HH:MM (UTC)").setRequired(true)))
    .addSubcommand((sub) => sub.setName("liste").setDescription("Verfügbarkeiten anzeigen")
      .addUserOption((option) => option.setName("mitglied").setDescription("Optionales Teammitglied"))),
  new SlashCommandBuilder()
    .setName("schicht")
    .setDescription("Team-Schichten planen")
    .addSubcommand((sub) => sub.setName("erstellen").setDescription("Neue Schicht erstellen")
      .addStringOption((option) => option.setName("titel").setDescription("Schichtname").setRequired(true).setMaxLength(100))
      .addStringOption((option) => option.setName("start").setDescription("Startzeit als ISO-8601 UTC, z. B. 2026-12-20T09:00:00Z").setRequired(true))
      .addStringOption((option) => option.setName("ende").setDescription("Endzeit als ISO-8601 UTC").setRequired(true))
      .addIntegerOption((option) => option.setName("plaetze").setDescription("Anzahl benötigter Teammitglieder").setRequired(true).setMinValue(1).setMaxValue(100)))
    .addSubcommand((sub) => sub.setName("liste").setDescription("Kommende Schichten anzeigen"))
    .addSubcommand((sub) => sub.setName("uebernehmen").setDescription("Freien Schichtplatz übernehmen")
      .addIntegerOption((option) => option.setName("id").setDescription("Schicht-ID").setRequired(true).setMinValue(1)))
    .addSubcommand((sub) => sub.setName("absagen").setDescription("Schicht löschen (Teamleitung)")
      .addIntegerOption((option) => option.setName("id").setDescription("Schicht-ID").setRequired(true).setMinValue(1))),
  new SlashCommandBuilder()
    .setName("aufgabe")
    .setDescription("Teamaufgaben verwalten")
    .addSubcommand((sub) => sub.setName("erstellen").setDescription("Neue Aufgabe erstellen")
      .addStringOption((option) => option.setName("titel").setDescription("Aufgabenbeschreibung").setRequired(true).setMaxLength(100))
      .addStringOption((option) => option.setName("faellig").setDescription("Optional: ISO-8601 UTC"))
      .addUserOption((option) => option.setName("mitglied").setDescription("Optionales zuständiges Teammitglied")))
    .addSubcommand((sub) => sub.setName("liste").setDescription("Offene Aufgaben anzeigen"))
    .addSubcommand((sub) => sub.setName("zuweisen").setDescription("Aufgabe zuweisen (Teamleitung)")
      .addIntegerOption((option) => option.setName("id").setDescription("Aufgaben-ID").setRequired(true).setMinValue(1))
      .addUserOption((option) => option.setName("mitglied").setDescription("Zuständiges Teammitglied").setRequired(true)))
    .addSubcommand((sub) => sub.setName("erledigt").setDescription("Eigene Aufgabe abschließen")
      .addIntegerOption((option) => option.setName("id").setDescription("Aufgaben-ID").setRequired(true).setMinValue(1))),
].map((command) => command.toJSON());

export async function registerCommands({ token, clientId, guildId }) {
  if (!token || !clientId) {
    throw new Error("DISCORD_TOKEN und DISCORD_CLIENT_ID müssen gesetzt sein.");
  }
  const rest = new REST({ version: "10" }).setToken(token);
  const route = guildId
    ? Routes.applicationGuildCommands(clientId, guildId)
    : Routes.applicationCommands(clientId);
  await rest.put(route, { body: commandDefinitions });
}

export function isTeamManager(interaction) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
}
