import { defineConfig } from "drizzle-kit";

export default defineConfig({
  // Repo schema lives in `shared/schema.ts`
  schema: "./shared/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
