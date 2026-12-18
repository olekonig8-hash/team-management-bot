import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { openDatabase } from "../src/db.js";

test("team, availability, tasks, and shifts are isolated per guild", (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "team-bot-"));
  const db = openDatabase(path.join(directory, "test.sqlite"));
  t.after(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  db.addTeamMember("guild-a", "user-1", "role-1");
  db.addTeamMember("guild-a", "user-1");
  assert.deepEqual(db.listTeam("guild-a").map(({ user_id, role_id }) => [user_id, role_id]), [["user-1", "role-1"]]);
  assert.deepEqual(db.listTeam("guild-b"), []);

  db.setAvailability("guild-a", "user-1", 1, "09:00", "12:00");
  assert.equal(db.listAvailability("guild-a")[0].end_time, "12:00");
  assert.deepEqual(db.listAvailability("guild-b"), []);

  const shiftId = db.createShift("guild-a", "Morgen", "2030-01-01T09:00:00.000Z", "2030-01-01T12:00:00.000Z", 1, "manager");
  assert.equal(db.claimShift("guild-a", shiftId, "user-1", Date.parse("2029-01-01T00:00:00Z")).status, "claimed");
  assert.equal(db.claimShift("guild-a", shiftId, "user-2", Date.parse("2029-01-01T00:00:00Z")).status, "full");
  assert.equal(db.claimShift("guild-a", shiftId, "user-1", Date.parse("2029-01-01T00:00:00Z")).status, "duplicate");
  assert.equal(db.claimShift("guild-b", shiftId, "user-1", Date.parse("2029-01-01T00:00:00Z")).status, "missing");

  const taskId = db.createTask("guild-a", "Bericht", null, "user-1", "manager");
  assert.equal(db.listTasks("guild-a").length, 1);
  assert.equal(db.completeTask("guild-a", taskId).changes, 1);
  assert.equal(db.listTasks("guild-a").length, 0);
});
