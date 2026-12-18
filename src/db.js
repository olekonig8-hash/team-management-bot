import Database from "better-sqlite3";

export function openDatabase(path) {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS team_members (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role_id TEXT,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (guild_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS availability (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      PRIMARY KEY (guild_id, user_id, weekday, start_time, end_time)
    );

    CREATE TABLE IF NOT EXISTS shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      title TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      slots INTEGER NOT NULL CHECK (slots > 0),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shift_assignments (
      shift_id INTEGER NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (shift_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      title TEXT NOT NULL,
      due_at TEXT,
      assignee_id TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS shifts_by_guild_start
      ON shifts (guild_id, starts_at);
    CREATE INDEX IF NOT EXISTS tasks_by_guild_status
      ON tasks (guild_id, completed_at, due_at);
  `);

  const statements = {
    listTeam: db.prepare(`
      SELECT user_id, role_id, added_at
      FROM team_members WHERE guild_id = ? ORDER BY added_at, user_id
    `),
    getTeamMember: db.prepare(`
      SELECT user_id, role_id FROM team_members
      WHERE guild_id = ? AND user_id = ?
    `),
    addTeamMember: db.prepare(`
      INSERT INTO team_members (guild_id, user_id, role_id)
      VALUES (?, ?, ?)
      ON CONFLICT (guild_id, user_id) DO UPDATE SET
        role_id = COALESCE(excluded.role_id, team_members.role_id)
    `),
    removeTeamMember: db.prepare(`
      DELETE FROM team_members WHERE guild_id = ? AND user_id = ?
    `),
    setAvailability: db.prepare(`
      INSERT OR IGNORE INTO availability
        (guild_id, user_id, weekday, start_time, end_time)
      VALUES (?, ?, ?, ?, ?)
    `),
    listAvailability: db.prepare(`
      SELECT user_id, weekday, start_time, end_time
      FROM availability WHERE guild_id = ? AND (? IS NULL OR user_id = ?)
      ORDER BY weekday, start_time, user_id
    `),
    createShift: db.prepare(`
      INSERT INTO shifts (guild_id, title, starts_at, ends_at, slots, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `),
    listShifts: db.prepare(`
      SELECT s.id, s.title, s.starts_at, s.ends_at, s.slots,
        COUNT(a.user_id) AS assigned_count,
        GROUP_CONCAT(a.user_id) AS assignees
      FROM shifts s
      LEFT JOIN shift_assignments a ON a.shift_id = s.id
      WHERE s.guild_id = ? AND s.starts_at >= ?
      GROUP BY s.id
      ORDER BY s.starts_at
      LIMIT 15
    `),
    getShift: db.prepare(`
      SELECT id, guild_id, title, starts_at, ends_at, slots
      FROM shifts WHERE guild_id = ? AND id = ?
    `),
    deleteShift: db.prepare(`
      DELETE FROM shifts WHERE guild_id = ? AND id = ?
    `),
    createTask: db.prepare(`
      INSERT INTO tasks (guild_id, title, due_at, assignee_id, created_by)
      VALUES (?, ?, ?, ?, ?)
    `),
    listTasks: db.prepare(`
      SELECT id, title, due_at, assignee_id, created_by, completed_at
      FROM tasks WHERE guild_id = ? AND (? = 1 OR completed_at IS NULL)
      ORDER BY completed_at IS NOT NULL, due_at IS NULL, due_at, id
      LIMIT 25
    `),
    getTask: db.prepare(`
      SELECT id, title, assignee_id, completed_at
      FROM tasks WHERE guild_id = ? AND id = ?
    `),
    assignTask: db.prepare(`
      UPDATE tasks SET assignee_id = ?
      WHERE guild_id = ? AND id = ? AND completed_at IS NULL
    `),
    completeTask: db.prepare(`
      UPDATE tasks SET completed_at = datetime('now')
      WHERE guild_id = ? AND id = ? AND completed_at IS NULL
    `),
  };

  const claimShift = db.transaction((guildId, shiftId, userId, now) => {
    const shift = statements.getShift.get(guildId, shiftId);
    if (!shift) return { status: "missing" };
    if (Date.parse(shift.starts_at) <= now) return { status: "started" };
    const alreadyAssigned = db.prepare(`
      SELECT 1 FROM shift_assignments WHERE shift_id = ? AND user_id = ?
    `).get(shiftId, userId);
    if (alreadyAssigned) return { status: "duplicate" };
    const count = db.prepare(`
      SELECT COUNT(*) AS count FROM shift_assignments WHERE shift_id = ?
    `).get(shiftId).count;
    if (count >= shift.slots) return { status: "full" };
    db.prepare(`
      INSERT INTO shift_assignments (shift_id, user_id) VALUES (?, ?)
    `).run(shiftId, userId);
    return { status: "claimed" };
  });

  return {
    close: () => db.close(),
    listTeam: (guildId) => statements.listTeam.all(guildId),
    getTeamMember: (guildId, userId) => statements.getTeamMember.get(guildId, userId),
    addTeamMember: (guildId, userId, roleId = null) =>
      statements.addTeamMember.run(guildId, userId, roleId),
    removeTeamMember: (guildId, userId) => statements.removeTeamMember.run(guildId, userId),
    setAvailability: (guildId, userId, weekday, start, end) =>
      statements.setAvailability.run(guildId, userId, weekday, start, end),
    listAvailability: (guildId, userId = null) =>
      statements.listAvailability.all(guildId, userId, userId),
    createShift: (guildId, title, startsAt, endsAt, slots, createdBy) =>
      Number(statements.createShift.run(guildId, title, startsAt, endsAt, slots, createdBy).lastInsertRowid),
    listShifts: (guildId, nowIso) => statements.listShifts.all(guildId, nowIso),
    deleteShift: (guildId, shiftId) => statements.deleteShift.run(guildId, shiftId),
    claimShift: (guildId, shiftId, userId, now = Date.now()) =>
      claimShift(guildId, shiftId, userId, now),
    createTask: (guildId, title, dueAt, assigneeId, createdBy) =>
      Number(statements.createTask.run(guildId, title, dueAt, assigneeId, createdBy).lastInsertRowid),
    listTasks: (guildId, includeCompleted = false) =>
      statements.listTasks.all(guildId, includeCompleted ? 1 : 0),
    getTask: (guildId, taskId) => statements.getTask.get(guildId, taskId),
    assignTask: (assigneeId, guildId, taskId) =>
      statements.assignTask.run(assigneeId, guildId, taskId),
    completeTask: (guildId, taskId) => statements.completeTask.run(guildId, taskId),
  };
}
