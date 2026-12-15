import { asc, eq } from "drizzle-orm";
import { getRuntimeDb } from "@/lib/runtime";
import { classes, subjects } from "@/db/schema";
import { listOperatorExams } from "@/services/operator";
import { compareGradeLevels, getJakartaDateKey } from "@/lib/scheduling";
import {
  CalendarClient,
  type CalendarExamItem,
} from "@/components/operator/CalendarClient";

export const dynamic = "force-dynamic";

export default async function OperatorCalendarPage() {
  const db = await getRuntimeDb();
  const [{ items }, classRows, subjectRows] = await Promise.all([
    listOperatorExams(db, { page: 1, pageSize: 1000, maxPageSize: 1000 }),
    db
      .select({
        id: classes.id,
        name: classes.name,
        gradeLevel: classes.gradeLevel,
      })
      .from(classes)
      .where(eq(classes.isActive, true))
      .orderBy(asc(classes.name)),
    db
      .select({ id: subjects.id, name: subjects.name })
      .from(subjects)
      .where(eq(subjects.isActive, true))
      .orderBy(asc(subjects.name)),
  ]);

  const sortedClasses = [...classRows].sort((a, b) => {
    const g = compareGradeLevels(a.gradeLevel, b.gradeLevel);
    return g !== 0 ? g : a.name.localeCompare(b.name, "id");
  });

  const todayWibKey = getJakartaDateKey(new Date(), "Asia/Jakarta");

  const calendarExams: CalendarExamItem[] = items.map((ex) => ({
    id: ex.id,
    publicId: ex.publicId,
    name: ex.name,
    subjectId: ex.subjectId,
    subjectName: ex.subjectName,
    startAt: ex.startAt,
    endAt: ex.endAt,
    timezone: ex.timezone,
    wibDateKey: getJakartaDateKey(new Date(ex.startAt), ex.timezone || "Asia/Jakarta"),
    effectiveStatus: ex.effectiveStatus,
    reasonCode: ex.reasonCode,
    accessMode: ex.accessMode,
    publicationStatus: ex.publicationStatus,
    description: ex.description,
    targetUrl: ex.targetUrl,
    classes: ex.classes,
  }));

  return (
    <CalendarClient
      exams={calendarExams}
      classes={sortedClasses.map((c) => ({ id: c.id, name: c.name }))}
      subjects={subjectRows}
      todayWibKey={todayWibKey}
    />
  );
}
