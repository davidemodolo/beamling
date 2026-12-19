import { readFileSync } from "node:fs";

/** The `pg` SSL options from the DATABASE_SSL* variables, shared by the scripts in this folder. */
export function databaseSsl() {
  if (process.env.DATABASE_SSL !== "true") return undefined;
  return {
    rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false",
    ca: process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n") || (process.env.DATABASE_SSL_CA_FILE ? readFileSync(process.env.DATABASE_SSL_CA_FILE, "utf8") : undefined),
  };
}
