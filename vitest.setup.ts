import "@testing-library/jest-dom/vitest";

// Refuse to run against anything but the throwaway test database: the suite
// deletes all rows in most tables before each test.
if (!process.env.DATABASE_URL?.endsWith("test.db")) {
  throw new Error(
    `Tests must run against prisma/test.db, not ${process.env.DATABASE_URL}`,
  );
}
