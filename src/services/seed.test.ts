import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb } from "@/test-utils/db";
import type { AppDatabase } from "@/db";
import { ensureSeedData } from "./seed";
import {
  users,
  classes,
  subjects,
  exams,
  allowedDomains,
  announcements,
} from "@/db/schema";

describe("ensureSeedData (idempotent synthetic seed)", () => {
  let db: AppDatabase;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it("populates initial school settings, operator, classes, subjects, domains, exams, and announcements idempotently", async () => {
    await ensureSeedData(db);
    await ensureSeedData(db); // Second call must not duplicate rows

    const userRows = await db.select().from(users);
    const classRows = await db.select().from(classes);
    const subjectRows = await db.select().from(subjects);
    const examRows = await db.select().from(exams);
    const domainRows = await db.select().from(allowedDomains);
    const annRows = await db.select().from(announcements);

    expect(userRows).toHaveLength(1);
    expect(classRows.length).toBeGreaterThanOrEqual(9);
    expect(subjectRows.length).toBeGreaterThanOrEqual(6);
    expect(examRows.length).toBeGreaterThanOrEqual(5);
    expect(domainRows.length).toBeGreaterThanOrEqual(4);
    expect(annRows.length).toBeGreaterThanOrEqual(2);
  });
});
