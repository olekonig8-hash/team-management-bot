import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Client, GatewayIntentBits, MessageFlags } from "discord.js";
import { openDatabase } from "./db.js";
import { isTeamManager } from "./commands.js";

if (existsSync(".env")) process.loadEnvFile();

const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN muss gesetzt sein.");

const databasePath = process.env.DATABASE_PATH || "./data/team-management.sqlite";
await mkdir(path.dirname(path.resolve(databasePath)), { recursive: true });
const db = openDatabase(databasePath);
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const weekdays = ["", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

function assertGuild(interaction) {
  if (!interaction.inGuild()) throw new Error("Dieser Befehl funktioniert nur auf einem Discord-Server.");
}

function requireManager(interaction) {
  if (!isTeamManager(interaction)) {
    throw new Error("Dafür brauchst du die Berechtigung **Server verwalten**.");
  }
}

function parseIsoDate(value, label) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime()) || !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    throw new Error(`„${label}“ muss ein gültiger ISO-8601-Zeitpunkt mit Zeitzone sein, zum Beispiel 2026-12-20T09:00:00Z.`);
  }
  return date.toISOString();
}

function displayTime(value) {
  const timestamp = Math.floor(new Date(value).getTime() / 1000);
  return `<t:${timestamp}:f>`;
}

function memberLabel(id) {
  return `<@${id}>`;
}

async function handleTeam(interaction, subcommand) {
  const guildId = interaction.guildId;
  if (subcommand === "liste") {
    const members = db.listTeam(guildId);
    return members.length
      ? members.map(({ user_id, role_id }) => `${memberLabel(user_id)}${role_id ? ` — <@&${role_id}>` : ""}`).join("\n")
      : "Noch keine Teammitglieder eingetragen.";
  }

  requireManager(interaction);
  const member = interaction.options.getUser("mitglied", true);
  if (subcommand === "hinzufuegen") {
    const role = interaction.options.getRole("rolle");
    if (role) {
      const guildMember = await interaction.guild.members.fetch(member.id);
      await guildMember.roles.add(role);
    }
    db.addTeamMember(guildId, member.id, role?.id ?? null);
    return `${memberLabel(member.id)} wurde dem Team hinzugefügt${role ? ` und ${role} zugewiesen` : ""}.`;
  }

  const saved = db.getTeamMember(guildId, member.id);
  if (!saved) return `${memberLabel(member.id)} ist nicht im Team eingetragen.`;
  if (saved.role_id) {
    const guildMember = await interaction.guild.members.fetch(member.id).catch((error) => {
      if (error.code === 10007) return null;
      throw error;
    });
    if (guildMember) {
      const role = interaction.guild.roles.cache.get(saved.role_id);
      if (role) await guildMember.roles.remove(role);
    }
  }
  db.removeTeamMember(guildId, member.id);
  return `${memberLabel(member.id)} wurde aus dem Team entfernt.`;
}

function handleAvailability(interaction, subcommand) {
  const guildId = interaction.guildId;
  if (subcommand === "setzen") {
    const weekday = interaction.options.getInteger("wochentag", true);
    const start = interaction.options.getString("von", true);
    const end = interaction.options.getString("bis", true);
    const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (!timePattern.test(start) || !timePattern.test(end) || start >= end) {
      throw new Error("Zeiten müssen im Format HH:MM liegen; „von“ muss vor „bis“ liegen (UTC).");
    }
    db.setAvailability(guildId, interaction.user.id, weekday, start, end);
    return `Verfügbarkeit am ${weekdays[weekday]} von ${start} bis ${end} UTC gespeichert.`;
  }

  const member = interaction.options.getUser("mitglied");
  const rows = db.listAvailability(guildId, member?.id ?? null);
  return rows.length
    ? rows.map((row) => `${memberLabel(row.user_id)} — ${weekdays[row.weekday]} ${row.start_time}–${row.end_time} UTC`).join("\n")
    : "Keine Verfügbarkeiten eingetragen.";
}

async function handleShift(interaction, subcommand) {
  const guildId = interaction.guildId;
  if (subcommand === "erstellen") {
    requireManager(interaction);
    const title = interaction.options.getString("titel", true).trim();
    const start = parseIsoDate(interaction.options.getString("start", true), "start");
    const end = parseIsoDate(interaction.options.getString("ende", true), "ende");
    const slots = interaction.options.getInteger("plaetze", true);
    if (!title) throw new Error("Der Schichttitel darf nicht leer sein.");
    if (Date.parse(start) <= Date.now() || Date.parse(end) <= Date.parse(start)) {
      throw new Error("Die Schicht muss in der Zukunft liegen und ein Endzeitpunkt nach dem Start haben.");
    }
    const id = db.createShift(guildId, title, start, end, slots, interaction.user.id);
    return `Schicht **#${id} ${title}** erstellt: ${displayTime(start)} bis ${displayTime(end)} (${slots} Plätze).`;
  }

  if (subcommand === "liste") {
    const shifts = db.listShifts(guildId, new Date().toISOString());
    return shifts.length
      ? shifts.map((shift) => {
        const users = shift.assignees ? shift.assignees.split(",").map(memberLabel).join(", ") : "noch niemand";
        return `**#${shift.id} ${shift.title}** — ${displayTime(shift.starts_at)}–${displayTime(shift.ends_at)} · ${shift.assigned_count}/${shift.slots} Plätze · ${users}`;
      }).join("\n")
      : "Keine kommenden Schichten geplant.";
  }

  const shiftId = interaction.options.getInteger("id", true);
  if (subcommand === "absagen") {
    requireManager(interaction);
    const result = db.deleteShift(guildId, shiftId);
    return result.changes ? `Schicht **#${shiftId}** wurde gelöscht.` : `Schicht **#${shiftId}** wurde nicht gefunden.`;
  }
  if (!db.getTeamMember(guildId, interaction.user.id)) {
    throw new Error("Nur eingetragene Teammitglieder können Schichten übernehmen.");
  }
  const result = db.claimShift(guildId, shiftId, interaction.user.id);
  const messages = {
    missing: "Diese Schicht wurde nicht gefunden.",
    started: "Diese Schicht hat bereits begonnen.",
    duplicate: "Du hast diesen Schichtplatz bereits übernommen.",
    full: "Für diese Schicht sind bereits alle Plätze belegt.",
    claimed: `Du hast Schicht **#${shiftId}** übernommen.`,
  };
  return messages[result.status];
}

function handleTask(interaction, subcommand) {
  const guildId = interaction.guildId;
  if (subcommand === "erstellen") {
    requireManager(interaction);
    const title = interaction.options.getString("titel", true).trim();
    const dueValue = interaction.options.getString("faellig");
    const assignee = interaction.options.getUser("mitglied");
    if (!title) throw new Error("Der Aufgabentitel darf nicht leer sein.");
    if (assignee && !db.getTeamMember(guildId, assignee.id)) {
      throw new Error("Aufgaben können nur Teammitgliedern zugewiesen werden.");
    }
    const dueAt = dueValue ? parseIsoDate(dueValue, "faellig") : null;
    const id = db.createTask(guildId, title, dueAt, assignee?.id ?? null, interaction.user.id);
    return `Aufgabe **#${id} ${title}** erstellt${dueAt ? `, fällig ${displayTime(dueAt)}` : ""}${assignee ? `, zuständig ${memberLabel(assignee.id)}` : ""}.`;
  }

  if (subcommand === "liste") {
    const tasks = db.listTasks(guildId);
    return tasks.length
      ? tasks.map((task) => `**#${task.id} ${task.title}**${task.due_at ? ` — fällig ${displayTime(task.due_at)}` : ""}${task.assignee_id ? ` — ${memberLabel(task.assignee_id)}` : " — nicht zugewiesen"}`).join("\n")
      : "Keine offenen Aufgaben.";
  }

  const taskId = interaction.options.getInteger("id", true);
  const task = db.getTask(guildId, taskId);
  if (!task) return `Aufgabe **#${taskId}** wurde nicht gefunden.`;
  if (subcommand === "zuweisen") {
    requireManager(interaction);
    const member = interaction.options.getUser("mitglied", true);
    if (!db.getTeamMember(guildId, member.id)) {
      throw new Error("Aufgaben können nur Teammitgliedern zugewiesen werden.");
    }
    const result = db.assignTask(member.id, guildId, taskId);
    return result.changes
      ? `Aufgabe **#${taskId}** wurde ${memberLabel(member.id)} zugewiesen.`
      : `Aufgabe **#${taskId}** ist bereits erledigt.`;
  }

  if (!isTeamManager(interaction) && task.assignee_id !== interaction.user.id) {
    throw new Error("Nur die zuständige Person oder die Teamleitung kann diese Aufgabe abschließen.");
  }
  const result = db.completeTask(guildId, taskId);
  return result.changes ? `Aufgabe **#${taskId}** erledigt.` : `Aufgabe **#${taskId}** war bereits erledigt.`;
}

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  try {
    assertGuild(interaction);
    const subcommand = interaction.options.getSubcommand();
    let response;
    if (interaction.commandName === "team") response = await handleTeam(interaction, subcommand);
    else if (interaction.commandName === "verfuegbarkeit") response = handleAvailability(interaction, subcommand);
    else if (interaction.commandName === "schicht") response = await handleShift(interaction, subcommand);
    else if (interaction.commandName === "aufgabe") response = handleTask(interaction, subcommand);
    else return;

    await interaction.reply({
      content: response,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [], users: [], roles: [] },
    });
  } catch (error) {
    console.error(`Fehler bei /${interaction.commandName}:`, error);
    const content = error instanceof Error ? error.message : "Ein unerwarteter Fehler ist aufgetreten.";
    const payload = {
      content,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [], users: [], roles: [] },
    };
    if (interaction.replied || interaction.deferred) await interaction.followUp(payload);
    else await interaction.reply(payload);
  }
});

client.once("ready", (readyClient) => {
  console.log(`Angemeldet als ${readyClient.user.tag}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    db.close();
    client.destroy();
    process.exit(0);
  });
}

await client.login(token);
