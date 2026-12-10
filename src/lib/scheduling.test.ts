import { describe, it, expect } from "vitest";
import {
  evaluateExamAccess,
  sortExamsForStudent,
  formatJakartaTimeRange,
  compareGradeLevels,
  toClassSlug,
  findGradeByParam,
  findClassByParam,
  type EvaluableExam,
} from "./scheduling";

function makeExam(overrides: Partial<EvaluableExam> = {}): EvaluableExam {
  return {
    startAt: new Date("2026-12-09T01:00:00.000Z"), // 08:00 WIB
    endAt: new Date("2026-12-09T03:00:00.000Z"), // 10:00 WIB
    publicationStatus: "PUBLISHED",
    accessMode: "AUTO",
    overrideExpiresAt: null,
    isPostponed: false,
    archivedAt: null,
    ...overrides,
  };
}

describe("evaluateExamAccess (server-authoritative priority rules)", () => {
  it("denies DRAFT exam even when current time is inside schedule and FORCE_OPEN is set", () => {
    const res = evaluateExamAccess(
      makeExam({ publicationStatus: "DRAFT", accessMode: "FORCE_OPEN" }),
      new Date("2026-12-09T02:00:00.000Z")
    );
    expect(res).toEqual({
      effectiveStatus: "DRAFT",
      accessible: false,
      reasonCode: "NOT_PUBLISHED",
    });
  });

  it("denies CANCELLED exam regardless of schedule or manual override", () => {
    const res = evaluateExamAccess(
      makeExam({ publicationStatus: "CANCELLED", accessMode: "FORCE_OPEN" }),
      new Date("2026-12-09T02:00:00.000Z")
    );
    expect(res).toEqual({
      effectiveStatus: "CANCELLED",
      accessible: false,
      reasonCode: "CANCELLED",
    });
  });

  it("denies ARCHIVED exam (via publicationStatus or archivedAt) even inside window", () => {
    const byStatus = evaluateExamAccess(
      makeExam({ publicationStatus: "ARCHIVED" }),
      new Date("2026-12-09T02:00:00.000Z")
    );
    const byTimestamp = evaluateExamAccess(
      makeExam({ archivedAt: new Date("2026-12-09T01:30:00.000Z") }),
      new Date("2026-12-09T02:00:00.000Z")
    );
    expect(byStatus.accessible).toBe(false);
    expect(byStatus.effectiveStatus).toBe("ARCHIVED");
    expect(byTimestamp.accessible).toBe(false);
    expect(byTimestamp.effectiveStatus).toBe("ARCHIVED");
  });

  it("denies access under FORCE_CLOSE even while inside active schedule window", () => {
    const res = evaluateExamAccess(
      makeExam({ accessMode: "FORCE_CLOSE" }),
      new Date("2026-12-09T02:00:00.000Z")
    );
    expect(res).toEqual({
      effectiveStatus: "CLOSED",
      accessible: false,
      reasonCode: "FORCE_CLOSED",
    });
  });

  it("marks postponed exam as POSTPONED and non-accessible when FORCE_CLOSE and isPostponed is true", () => {
    const res = evaluateExamAccess(
      makeExam({ accessMode: "FORCE_CLOSE", isPostponed: true }),
      new Date("2026-12-09T02:00:00.000Z")
    );
    expect(res).toEqual({
      effectiveStatus: "POSTPONED",
      accessible: false,
      reasonCode: "POSTPONED",
    });
  });

  it("allows access under FORCE_OPEN before startAt when override has not expired", () => {
    const res = evaluateExamAccess(
      makeExam({
        accessMode: "FORCE_OPEN",
        overrideExpiresAt: new Date("2026-12-09T04:00:00.000Z"),
      }),
      new Date("2026-12-09T00:15:00.000Z")
    );
    expect(res).toEqual({
      effectiveStatus: "OPEN",
      accessible: true,
      reasonCode: "FORCE_OPEN",
    });
  });

  it("falls back to AUTO evaluation once FORCE_OPEN overrideExpiresAt is reached", () => {
    const res = evaluateExamAccess(
      makeExam({
        accessMode: "FORCE_OPEN",
        overrideExpiresAt: new Date("2026-12-09T00:30:00.000Z"),
      }),
      new Date("2026-12-09T00:30:00.000Z")
    );
    expect(res).toEqual({
      effectiveStatus: "SCHEDULED",
      accessible: false,
      reasonCode: "NOT_STARTED",
    });
  });

  it("handles AUTO boundary timestamps: 1ms before start, exact start, and exact end", () => {
    const exam = makeExam();
    expect(
      evaluateExamAccess(exam, new Date("2026-12-09T00:59:59.999Z"))
    ).toEqual({
      effectiveStatus: "SCHEDULED",
      accessible: false,
      reasonCode: "NOT_STARTED",
    });

    expect(
      evaluateExamAccess(exam, new Date("2026-12-09T01:00:00.000Z"))
    ).toEqual({
      effectiveStatus: "OPEN",
      accessible: true,
      reasonCode: "IN_SCHEDULE",
    });

    expect(
      evaluateExamAccess(exam, new Date("2026-12-09T03:00:00.000Z"))
    ).toEqual({
      effectiveStatus: "CLOSED",
      accessible: false,
      reasonCode: "ENDED",
    });
  });

  it("supports schedules crossing midnight UTC/WIB accurately", () => {
    // 22:30 WIB (15:30 UTC Dec 9) to 01:30 WIB (18:30 UTC Dec 9) or 23:00 UTC to 02:00 UTC
    const overnight = makeExam({
      startAt: new Date("2026-12-09T23:00:00.000Z"),
      endAt: new Date("2026-12-10T02:00:00.000Z"),
    });
    expect(
      evaluateExamAccess(overnight, new Date("2026-12-10T00:30:00.000Z"))
    ).toEqual({
      effectiveStatus: "OPEN",
      accessible: true,
      reasonCode: "IN_SCHEDULE",
    });
  });
});

describe("sortExamsForStudent", () => {
  it("orders OPEN first, then SCHEDULED/POSTPONED, then CLOSED/CANCELLED", () => {
    const items = [
      { id: 1, effectiveStatus: "CLOSED" as const, startAt: new Date("2026-12-09T00:00:00Z") },
      { id: 2, effectiveStatus: "SCHEDULED" as const, startAt: new Date("2026-12-09T05:00:00Z") },
      { id: 3, effectiveStatus: "OPEN" as const, startAt: new Date("2026-12-09T01:00:00Z") },
      { id: 4, effectiveStatus: "CANCELLED" as const, startAt: new Date("2026-12-09T02:00:00Z") },
      { id: 5, effectiveStatus: "SCHEDULED" as const, startAt: new Date("2026-12-09T03:00:00Z") },
    ];
    const sorted = sortExamsForStudent(items);
    expect(sorted.map((x) => x.id)).toEqual([3, 5, 2, 1, 4]);
  });
});

describe("formatJakartaTimeRange", () => {
  it("formats UTC instants into Asia/Jakarta WIB time window", () => {
    const formatted = formatJakartaTimeRange(
      new Date("2026-12-09T00:30:00.000Z"),
      new Date("2026-12-09T02:00:00.000Z")
    );
    expect(formatted).toBe("07:30 – 09:00 WIB");
  });
});

describe("compareGradeLevels", () => {
  it("orders Roman and numeric school grade levels semantically (VII < VIII < IX < X)", () => {
    const unsorted = ["IX", "VII", "XII", "VIII", "X"];
    const sorted = [...unsorted].sort(compareGradeLevels);
    expect(sorted).toEqual(["VII", "VIII", "IX", "X", "XII"]);
  });
});

describe("URL slug & class resolution helpers", () => {
  const sampleClasses = [
    { id: 1, name: "VII A", gradeLevel: "VII" },
    { id: 4, name: "VIII A", gradeLevel: "VIII" },
    { id: 9, name: "IX C", gradeLevel: "IX" },
  ];

  it("converts class names to lowercase slugs", () => {
    expect(toClassSlug("VII A")).toBe("vii-a");
    expect(toClassSlug("IX C")).toBe("ix-c");
  });

  it("resolves grade param case-insensitively and returns null for unknown grades", () => {
    expect(findGradeByParam(sampleClasses, "vii")).toBe("VII");
    expect(findGradeByParam(sampleClasses, "VIII")).toBe("VIII");
    expect(findGradeByParam(sampleClasses, "XII")).toBeNull();
  });

  it("resolves class param by slug, exact name, or numeric id", () => {
    expect(findClassByParam(sampleClasses, "vii-a")?.id).toBe(1);
    expect(findClassByParam(sampleClasses, "VIII%20A")?.id).toBe(4);
    expect(findClassByParam(sampleClasses, "9")?.name).toBe("IX C");
    expect(findClassByParam(sampleClasses, "tidak-ada")).toBeNull();
  });
});
