import pg from "pg";
import {drizzle} from "drizzle-orm/node-postgres";
import * as schema from "../shared/schema";
if(!process.env.DATABASE_URL) throw new Error("DATABASE_URL fehlt: eigene Kerngas-Supabase-Datenbank konfigurieren");
export const pool=new pg.Pool({
 connectionString:process.env.DATABASE_URL,
 max:8,
 connectionTimeoutMillis:10000,
 idleTimeoutMillis:30000,
 ssl:process.env.DB_SSL==="true" ? {rejectUnauthorized:process.env.DB_SSL_ALLOW_SELF_SIGNED!=="true"} : undefined
});
pool.on("error",e=>console.error("PostgreSQL-Verbindungsfehler:",e.message));
export const db=drizzle(pool,{schema});
