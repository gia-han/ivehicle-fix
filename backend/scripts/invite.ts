// Creates a garage account and prints its one-time sign-in code. Bootstraps the first admin:
//   DATABASE_URL=… node scripts/invite.ts admin@garage.vn admin "Tên"
// With the default PGlite database, stop the server first (PGlite allows one process at a time).
import { inviteStaff } from "../src/auth.ts";
import type { GarageRole } from "../src/core.ts";
import { connect, migrate } from "../src/db.ts";

const [email, role, displayName = ""] = process.argv.slice(2);
if (!email || !["staff", "warehouse", "technician", "admin"].includes(role ?? "")) {
  console.error("Usage: node scripts/invite.ts <email> <staff|warehouse|technician|admin> [display name]");
  process.exit(1);
}
// PGlite has no cross-process lock: writing while the server runs can lose data or leave the server blind to the new code.
const url = process.env.DATABASE_URL ?? "pglite:./data/dev";
if (url.startsWith("pglite:") && await fetch(`http://127.0.0.1:${process.env.PORT ?? 8080}/health`).then(() => true, () => false)) {
  console.error("The server is running on this database. Stop it (Ctrl-C) first, or invite from /console → Tổng quan.");
  process.exit(1);
}
const db = await connect(url);
await migrate(db);
const invite = await inviteStaff(db, email, displayName, role as GarageRole, new Date());
await db.close();
if (!invite) { console.error(`${email} is a customer account; use another email for garage staff.`); process.exit(1); }
console.log(`Sign-in code for ${email} (${role}): ${invite.signInCode}  — valid until ${invite.expiresAt.toISOString()}, single use. Sign in at /console.`);
