import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import {
  users,
  academicYears,
  semesters,
  classes,
  subjects,
  exams,
  examClasses,
  announcements,
  announcementTargets,
  allowedDomains,
  systemSettings,
} from "@/db/schema";
import { hashPassword } from "@/lib/auth";

export async function ensureSeedData(db: AppDatabase): Promise<void> {
  // 1. System Settings
  const existingSettings = await db.select().from(systemSettings).limit(1);
  if (existingSettings.length === 0) {
    await db.insert(systemSettings).values({
      schoolName: "SMP Negeri 1 Nusantara",
      schoolLogoUrl: "/school-crest.svg",
      defaultTimezone: "Asia/Jakarta",
      defaultOverrideExpiryMinutes: 180,
      studentAuthEnabled: false,
    });
  }

  // 2. Allowed Domains
  const defaultDomains = [
    { domain: "docs.google.com", label: "Google Forms / Docs" },
    { domain: "forms.gle", label: "Google Forms Shortlink" },
    { domain: "forms.office.com", label: "Microsoft Forms" },
    { domain: "quizizz.com", label: "Quizizz" },
    { domain: "example.org", label: "Mock Exam Platform (Testing)" },
  ];
  for (const item of defaultDomains) {
    await db
      .insert(allowedDomains)
      .values(item)
      .onConflictDoNothing({ target: allowedDomains.domain });
  }

  // 3. Initial Operator Account (synthetic non-prod default only if not set)
  const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
  let operatorId: number;
  if (existingUsers.length === 0) {
    const username = process.env.SEED_ADMIN_USERNAME || "operator";
    const email = process.env.SEED_ADMIN_EMAIL || "operator@sekolah.sch.id";
    const password = process.env.SEED_ADMIN_PASSWORD || (
      process.env.NODE_ENV === "production"
        ? (() => {
            throw new Error(
              "SEED_ADMIN_PASSWORD must be configured when seeding in production."
            );
          })()
        : "OperatorUjian#2026"
    );

    const passwordHash = await hashPassword(password);
    const [createdOp] = await db
      .insert(users)
      .values({
        username,
        email,
        fullName: "Operator Ujian Sekolah",
        passwordHash,
        role: "ADMIN",
        isActive: true,
      })
      .returning({ id: users.id });
    operatorId = createdOp.id;
  } else {
    operatorId = existingUsers[0].id;
  }

  // 4. Academic Year & Semesters
  let yearId: number;
  const existingYear = await db
    .select()
    .from(academicYears)
    .where(eq(academicYears.name, "2026/2027"))
    .limit(1);

  if (existingYear.length === 0) {
    const [createdYear] = await db
      .insert(academicYears)
      .values({
        name: "2026/2027",
        startDate: "2026-07-13",
        endDate: "2027-06-20",
        isActive: true,
      })
      .returning();
    yearId = createdYear.id;
  } else {
    yearId = existingYear[0].id;
  }

  const existingSemesters = await db
    .select()
    .from(semesters)
    .where(eq(semesters.academicYearId, yearId));

  let activeSemesterId: number;
  if (existingSemesters.length === 0) {
    const [ganjil] = await db
      .insert(semesters)
      .values({ academicYearId: yearId, name: "Ganjil", isActive: true })
      .returning();
    await db
      .insert(semesters)
      .values({ academicYearId: yearId, name: "Genap", isActive: false });
    activeSemesterId = ganjil.id;
  } else {
    activeSemesterId =
      existingSemesters.find((s) => s.isActive)?.id ?? existingSemesters[0].id;
  }

  // 5. Classes (VII A-C, VIII A-C, IX A-C)
  const classNames = [
    { name: "VII A", gradeLevel: "VII" },
    { name: "VII B", gradeLevel: "VII" },
    { name: "VII C", gradeLevel: "VII" },
    { name: "VIII A", gradeLevel: "VIII" },
    { name: "VIII B", gradeLevel: "VIII" },
    { name: "VIII C", gradeLevel: "VIII" },
    { name: "IX A", gradeLevel: "IX" },
    { name: "IX B", gradeLevel: "IX" },
    { name: "IX C", gradeLevel: "IX" },
  ];
  for (const c of classNames) {
    await db
      .insert(classes)
      .values({
        academicYearId: yearId,
        name: c.name,
        gradeLevel: c.gradeLevel,
        isActive: true,
      })
      .onConflictDoNothing();
  }

  // 6. Dynamic Subjects
  const subjectSeeds = [
    { name: "Matematika", code: "MTK", icon: "calculator" },
    { name: "Bahasa Indonesia", code: "BIN", icon: "book-open" },
    { name: "Bahasa Inggris", code: "BIG", icon: "languages" },
    { name: "IPA Terpadu", code: "IPA", icon: "flask-conical" },
    { name: "IPS Terpadu", code: "IPS", icon: "globe" },
    { name: "Pendidikan Pancasila", code: "PPKN", icon: "shield-check" },
  ];
  for (const s of subjectSeeds) {
    await db
      .insert(subjects)
      .values({ ...s, isActive: true })
      .onConflictDoNothing({ target: subjects.code });
  }

  // 7. Synthetic Exams (only if table empty)
  const [{ count: examCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(exams);

  if (examCount === 0) {
    const allClasses = await db.select().from(classes);
    const allSubjects = await db.select().from(subjects);

    const byClass = (name: string) =>
      allClasses.find((c) => c.name === name)?.id ?? allClasses[0].id;
    const bySubj = (code: string) =>
      allSubjects.find((s) => s.code === code)?.id ?? allSubjects[0].id;

    const now = Date.now();
    const min = 60 * 1000;
    const hr = 60 * min;

    const examSeeds = [
      {
        publicId: "mtk-vii-" + crypto.randomBytes(4).toString("hex"),
        name: "Asesmen Sumatif Tengah Semester — Matematika",
        subjectId: bySubj("MTK"),
        description: "Kerjakan secara mandiri. Siapkan alat tulis dan kertas coretan.",
        platformName: "Google Forms",
        targetUrl: "https://docs.google.com/forms/d/e/synthetic-mtk-vii/viewform",
        startAt: new Date(now - 30 * min),
        endAt: new Date(now + 90 * min),
        publicationStatus: "PUBLISHED",
        accessMode: "AUTO",
        classIds: [byClass("VII A"), byClass("VII B"), byClass("VII C")],
      },
      {
        publicId: "bin-vii-" + crypto.randomBytes(4).toString("hex"),
        name: "Asesmen Sumatif — Bahasa Indonesia",
        subjectId: bySubj("BIN"),
        description: "Bacalah teks bacaan dengan saksama sebelum memilih jawaban.",
        platformName: "Microsoft Forms",
        targetUrl: "https://forms.office.com/r/synthetic-bin-vii",
        startAt: new Date(now + 2 * hr),
        endAt: new Date(now + 4 * hr),
        publicationStatus: "PUBLISHED",
        accessMode: "AUTO",
        classIds: [byClass("VII A"), byClass("VII B"), byClass("VII C")],
      },
      {
        publicId: "ppkn-vii-" + crypto.randomBytes(4).toString("hex"),
        name: "Ulangan Harian — Pendidikan Pancasila",
        subjectId: bySubj("PPKN"),
        description: "Sesi pagi telah selesai.",
        platformName: "Quizizz",
        targetUrl: "https://quizizz.com/join?gc=synthetic-ppkn",
        startAt: new Date(now - 4 * hr),
        endAt: new Date(now - 2 * hr),
        publicationStatus: "PUBLISHED",
        accessMode: "AUTO",
        classIds: [byClass("VII A"), byClass("VII B")],
      },
      {
        publicId: "mtk-8a-" + crypto.randomBytes(4).toString("hex"),
        name: "Asesmen Matematika — Paket Kelas VIII A",
        subjectId: bySubj("MTK"),
        description: "Paket soal khusus rombel VIII A.",
        platformName: "Google Forms",
        targetUrl: "https://docs.google.com/forms/d/e/synthetic-mtk-8a/viewform",
        startAt: new Date(now - 20 * min),
        endAt: new Date(now + 100 * min),
        publicationStatus: "PUBLISHED",
        accessMode: "AUTO",
        classIds: [byClass("VIII A")],
      },
      {
        publicId: "mtk-8b-" + crypto.randomBytes(4).toString("hex"),
        name: "Asesmen Matematika — Paket Kelas VIII B & C",
        subjectId: bySubj("MTK"),
        description: "Paket soal khusus rombel VIII B dan VIII C.",
        platformName: "Google Forms",
        targetUrl: "https://docs.google.com/forms/d/e/synthetic-mtk-8bc/viewform",
        startAt: new Date(now - 20 * min),
        endAt: new Date(now + 100 * min),
        publicationStatus: "PUBLISHED",
        accessMode: "AUTO",
        classIds: [byClass("VIII B"), byClass("VIII C")],
      },
      {
        publicId: "ipa-tomorrow-" + crypto.randomBytes(4).toString("hex"),
        name: "Asesmen IPA Terpadu (Besok)",
        subjectId: bySubj("IPA"),
        description: "Jadwal ujian hari berikutnya.",
        platformName: "Google Forms",
        targetUrl: "https://forms.gle/synthetic-ipa-tomorrow",
        startAt: new Date(now + 24 * hr),
        endAt: new Date(now + 26 * hr),
        publicationStatus: "PUBLISHED",
        accessMode: "AUTO",
        classIds: [byClass("VII A"), byClass("VIII A"), byClass("IX A")],
      },
      {
        publicId: "big-ix-" + crypto.randomBytes(4).toString("hex"),
        name: "Asesmen Sumatif Tengah Semester — Bahasa Inggris (Kelas IX)",
        subjectId: bySubj("BIG"),
        description: "Kerjakan secara mandiri. Periksa koneksi sebelum membuka soal.",
        platformName: "Google Forms",
        targetUrl: "https://docs.google.com/forms/d/e/synthetic-big-ix/viewform",
        startAt: new Date(now - 20 * min),
        endAt: new Date(now + 100 * min),
        publicationStatus: "PUBLISHED",
        accessMode: "AUTO",
        classIds: [byClass("IX A"), byClass("IX B"), byClass("IX C")],
      },
      {
        publicId: "big-draft-" + crypto.randomBytes(4).toString("hex"),
        name: "Draf Bahasa Inggris — Kelas IX",
        subjectId: bySubj("BIG"),
        description: "Menunggu verifikasi link oleh operator.",
        platformName: "Google Forms",
        targetUrl: "https://forms.gle/synthetic-big-draft",
        startAt: new Date(now + 28 * hr),
        endAt: new Date(now + 30 * hr),
        publicationStatus: "DRAFT",
        accessMode: "AUTO",
        classIds: [byClass("IX A"), byClass("IX B"), byClass("IX C")],
      },
    ];

    for (const seed of examSeeds) {
      const { classIds, ...examRow } = seed;
      const [inserted] = await db
        .insert(exams)
        .values({
          ...examRow,
          semesterId: activeSemesterId,
          timezone: "Asia/Jakarta",
          createdBy: operatorId,
          updatedBy: operatorId,
        })
        .returning({ id: exams.id });

      await db.insert(examClasses).values(
        classIds.map((classId) => ({
          examId: inserted.id,
          classId,
        }))
      );
    }
  }

  // 8. Synthetic Announcements
  const [{ count: annCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(announcements);

  if (annCount === 0) {
    await db.insert(announcements).values({
      title: "Tata Tertib Akses Portal Ujian",
      content:
        "Pastikan kelas yang Anda pilih sudah sesuai sebelum menekan tombol Masuk Ujian. Jangan menutup aplikasi Exam Browser selama pengerjaan berlangsung.",
      priority: "INFO",
      audienceType: "ALL",
      isActive: true,
      createdBy: operatorId,
    });

    const [gradeWarning] = await db
      .insert(announcements)
      .values({
        title: "Informasi Paket Soal Kelas VIII",
        content:
          "Kelas VIII A dan VIII B/C menggunakan tautan paket soal berbeda. Pastikan Anda memilih kelas Anda masing-masing.",
        priority: "WARNING",
        audienceType: "GRADE",
        isActive: true,
        createdBy: operatorId,
      })
      .returning({ id: announcements.id });

    await db.insert(announcementTargets).values({
      announcementId: gradeWarning.id,
      gradeLevel: "VIII",
    });
  }
}
