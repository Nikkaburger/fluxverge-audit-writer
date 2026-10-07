/** Creates (or resets the password of) the admin user from ADMIN_EMAIL / ADMIN_PASSWORD. */
import bcrypt from "bcryptjs";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { users } from "../src/db/schema";

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in .env");
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const db = drizzle(pool);
  const passwordHash = await bcrypt.hash(password, 12);
  await db
    .insert(users)
    .values({ email, passwordHash, role: "ADMIN", name: "Admin" })
    .onConflictDoUpdate({ target: users.email, set: { passwordHash, role: "ADMIN" } });
  await pool.end();
  console.log(`✔ Admin user ready: ${email}`);
}

main().catch((e) => {
  console.error("✖ Seed failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
