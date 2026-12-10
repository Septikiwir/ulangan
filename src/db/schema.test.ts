import { describe, it, expect, beforeEach } from "vitest";
import { type AppDatabase } from "./index";
import { createTestDb } from "@/test-utils/db";
import {
  users,
  academicYears,
  semesters,
  classes,
  subjects,
  exams,
  examClasses,
  allowedDomains,
} from "./schema";
import { eq } from "drizzle-orm";

describe("PostgreSQL schema, constraints, and transactions", () => {
  let db: AppDatabase;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it("enforces unique constraint on exam_classes (exam_id, class_id)", async () => {
    const [year] = await db
      .insert(academicYears)
      .values({
        name: "2026/2027",
        startDate: "2026-07-13",
        endDate: "2027-06-20",
        isActive: true,
      })
      .returning();

    const [sem] = await db
      .insert(semesters)
      .values({ academicYearId: year.id, name: "Ganjil", isActive: true })
      .returning();

    const [cls] = await db
      .insert(classes)
      .values({ academicYearId: year.id, name: "VII A", gradeLevel: "VII" })
      .returning();

    const [subj] = await db
      .insert(subjects)
      .values({ name: "Matematika", code: "MTK-7" })
      .returning();

    const [exam] = await db
      .insert(exams)
      .values({
        publicId: "exam-pub-001",
        name: "PTS Matematika",
        subjectId: subj.id,
        semesterId: sem.id,
        targetUrl: "https://docs.google.com/forms/d/e/test/viewform",
        startAt: new Date("2026-12-09T01:00:00Z"),
        endAt: new Date("2026-12-09T03:00:00Z"),
      })
      .returning();

    await db.insert(examClasses).values({ examId: exam.id, classId: cls.id });

    await expect(
      db.insert(examClasses).values({ examId: exam.id, classId: cls.id })
    ).rejects.toThrow();
  });

  it("prevents deleting a class directly when referenced by exam_classes (FK restrict)", async () => {
    const [year] = await db
      .insert(academicYears)
      .values({
        name: "2026/2027",
        startDate: "2026-07-13",
        endDate: "2027-06-20",
        isActive: true,
      })
      .returning();

    const [sem] = await db
      .insert(semesters)
      .values({ academicYearId: year.id, name: "Ganjil", isActive: true })
      .returning();

    const [cls] = await db
      .insert(classes)
      .values({ academicYearId: year.id, name: "VIII B", gradeLevel: "VIII" })
      .returning();

    const [subj] = await db
      .insert(subjects)
      .values({ name: "IPA", code: "IPA-8" })
      .returning();

    const [exam] = await db
      .insert(exams)
      .values({
        publicId: "exam-pub-002",
        name: "PTS IPA",
        subjectId: subj.id,
        semesterId: sem.id,
        targetUrl: "https://forms.gle/test123",
        startAt: new Date("2026-12-09T01:00:00Z"),
        endAt: new Date("2026-12-09T03:00:00Z"),
      })
      .returning();

    await db.insert(examClasses).values({ examId: exam.id, classId: cls.id });

    await expect(db.delete(classes).where(eq(classes.id, cls.id))).rejects.toThrow();
  });

  it("rolls back entire transaction when an inner insert fails", async () => {
    await db
      .insert(allowedDomains)
      .values({ domain: "docs.google.com", label: "Google Forms" });

    await expect(
      db.transaction(async (tx) => {
        await tx.insert(users).values({
          username: "op1",
          email: "op1@sekolah.sch.id",
          fullName: "Operator Satu",
          passwordHash: "hash",
        });
        // Duplicate domain triggers unique violation -> must roll back op1 too
        await tx
          .insert(allowedDomains)
          .values({ domain: "docs.google.com", label: "Duplicate" });
      })
    ).rejects.toThrow();

    const remainingUsers = await db.select().from(users);
    expect(remainingUsers).toHaveLength(0);
  });
});
