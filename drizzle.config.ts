import { defineConfig } from "drizzle-kit";
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL fehlt");
export default defineConfig({schema:"./shared/schema.ts",out:"./drizzle",dialect:"postgresql",schemaFilter:["public"],dbCredentials:{url:process.env.DATABASE_URL}});
