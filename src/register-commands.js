import "dotenv/config";
import { registerCommands } from "./commands.js";

try {
  await registerCommands({
    token: process.env.DISCORD_TOKEN,
    clientId: process.env.DISCORD_CLIENT_ID,
    guildId: process.env.DISCORD_GUILD_ID,
  });
  console.log("Discord-Slash-Befehle wurden registriert.");
} catch (error) {
  console.error("Slash-Befehle konnten nicht registriert werden:", error);
  process.exitCode = 1;
}
