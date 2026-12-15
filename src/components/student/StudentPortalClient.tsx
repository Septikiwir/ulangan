"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
} from "lucide-react";
import { clsx } from "clsx";
import {
  Button,
  EmptyState,
  ErrorBanner,
  LoadingOverlay,
  LoadingSpinner,
  SkeletonList,
  StatusBadge,
} from "@/components/ui/Primitives";
import { SubjectIcon } from "@/components/student/SubjectIcon";
import { ExamCardEffect } from "@/components/student/ExamCardEffect";
import { MascotHeroCard } from "@/components/student/MascotHeroCard";
import {
  formatCountdown,
  formatWibClock,
  formatWibDateFull,
  formatWibDateShort,
  formatWibTimeWindow,
} from "@/lib/client-format";
import {
  compareGradeLevels,
  findClassByParam,
  findGradeByParam,
  toClassSlug,
} from "@/lib/scheduling";

export interface BootstrapPayload {
  serverTime: string;
  school: {
    name: string;
    logoUrl: string;
    defaultTimezone: string;
  };
  activeAcademicYear: { id: number; name: string } | null;
  activeSemester: { id: number; name: string } | null;
  classes: Array<{ id: number; name: string; gradeLevel: string }>;
}

interface PublicExam {
  publicId: string;
  name: string;
  subjectName: string;
  subjectCode: string;
  subjectIcon: string | null;
  description: string | null;
  startAt: string;
  endAt: string;
  timezone: string;
  accessMode: string;
  overrideExpiresAt: string | null;
  effectiveStatus: string;
  accessible: boolean;
  reasonCode: string;
}

const STORAGE_CLASS_KEY = "portal_selected_class_id";
const STORAGE_SCHEDULE_PREFIX = "portal_cached_schedule_";

function safeReadLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteLocal(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function getCircleBadgeColors(status: string, idx: number): string {
  if (status === "OPEN") return "bg-[#C2E14A] text-[#1F1618]";
  const palette = [
    "bg-[#CEB6EC] text-[#24181C]",
    "bg-[#1E4343] text-[#FAF9F6]",
    "bg-[#F19B43] text-[#24181C]",
  ];
  return status === "SCHEDULED"
    ? "bg-[#CEB6EC] text-[#24181C]"
    : palette[idx % palette.length];
}

type PortalViewMode = "pick-level" | "pick-class" | "schedule";

export interface StudentPortalClientProps {
  initialBootstrap: BootstrapPayload;
  initialStep?: PortalViewMode;
  initialGrade?: string | null;
  initialClassId?: number | null;
}

export function StudentPortalClient({
  initialBootstrap,
  initialStep,
  initialGrade = null,
  initialClassId = null,
}: StudentPortalClientProps) {
  const [bootstrap, setBootstrap] = useState<BootstrapPayload>(initialBootstrap);
  const [savedClassId, setSavedClassId] = useState<number | null>(initialClassId);
  const [viewMode, setViewMode] = useState<PortalViewMode>(
    initialStep ?? (initialClassId ? "schedule" : "pick-level")
  );
  const [draftGrade, setDraftGrade] = useState<string | null>(initialGrade);
  const [classSearch, setClassSearch] = useState<string>("");
  const [filter, setFilter] = useState<"today" | "tomorrow" | "all">("today");
  const didHydrateRef = useRef<boolean>(false);

  const [exams, setExams] = useState<PublicExam[]>([]);
  const [loadingExams, setLoadingExams] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [classGoneNotice, setClassGoneNotice] = useState<string | null>(null);
  const [showingStaleCache, setShowingStaleCache] = useState<boolean>(false);

  // Server time authority offset (serverTimeMs - clientDateNowMs)
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(
    () => new Date(initialBootstrap.serverTime).getTime() - Date.now()
  );
  const [tickNow, setTickNow] = useState<number>(() => Date.now());

  // Connection state
  const [browserOnline, setBrowserOnline] = useState<boolean>(true);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [serverReachable, setServerReachable] = useState<boolean>(true);

  const savedClass = useMemo(
    () => bootstrap.classes.find((c) => c.id === savedClassId) ?? null,
    [bootstrap.classes, savedClassId]
  );

  // Bila kelas tersimpan hilang dari bootstrap (dinonaktifkan operator),
  // kembali ke pilih tingkat dengan pesan, bukan halaman kosong.
  useEffect(() => {
    if (
      viewMode === "schedule" &&
      savedClassId !== null &&
      bootstrap.classes.length > 0 &&
      !bootstrap.classes.some((c) => c.id === savedClassId)
    ) {
      setClassGoneNotice(
        "Kelas yang kamu pilih sudah tidak tersedia. Silakan pilih tingkat dan kelas lagi."
      );
      setSavedClassId(null);
      setExams([]);
      setViewMode("pick-level");
      try {
        window.localStorage.removeItem(STORAGE_CLASS_KEY);
        window.history.replaceState(
          { ...(window.history.state ?? {}), portalStep: "pick-level", grade: null, classId: null },
          "",
          "/pilih-tingkat"
        );
      } catch {
        // ignore
      }
    }
  }, [viewMode, savedClassId, bootstrap.classes]);

  // Tick every 1 second for live WIB server clock & countdowns
  useEffect(() => {
    const id = window.setInterval(() => {
      setTickNow(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const serverNowMs = tickNow + serverOffsetMs;

  // Hydrate class state once on mount without triggering auto-redirect during explicit class selection routes
  useEffect(() => {
    setBrowserOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    if (didHydrateRef.current) return;
    didHydrateRef.current = true;

    const saved = safeReadLocal(STORAGE_CLASS_KEY);
    let validSavedId: number | null = null;
    if (saved) {
      const parsed = Number(saved);
      if (
        Number.isInteger(parsed) &&
        bootstrap.classes.some((c) => c.id === parsed)
      ) {
        validSavedId = parsed;
      }
    }

    // Explicit route /jadwal/[kelas] sets active class directly
    if (initialStep === "schedule" && initialClassId !== null) {
      const targetClass = bootstrap.classes.find((c) => c.id === initialClassId);
      if (targetClass) {
        setSavedClassId(targetClass.id);
        safeWriteLocal(STORAGE_CLASS_KEY, String(targetClass.id));
        setViewMode("schedule");
        try {
          window.history.replaceState(
            { ...(window.history.state ?? {}), portalStep: "schedule", grade: null, classId: targetClass.id },
            "",
            `/jadwal/${toClassSlug(targetClass.name)}`
          );
        } catch {
          // ignore
        }
        return;
      }
    }

    // Explicit /pilih-tingkat or /pilih-kelas/[tingkat] MUST stay on selection flow (never auto-redirect!)
    if (initialStep === "pick-level") {
      if (validSavedId !== null) setSavedClassId(validSavedId);
      setDraftGrade(null);
      setViewMode("pick-level");
      try {
        window.history.replaceState(
          { ...(window.history.state ?? {}), portalStep: "pick-level", grade: null },
          "",
          "/pilih-tingkat"
        );
      } catch {
        // ignore
      }
      return;
    }

    if (initialStep === "pick-class" && initialGrade) {
      if (validSavedId !== null) setSavedClassId(validSavedId);
      setDraftGrade(initialGrade);
      setViewMode("pick-class");
      try {
        window.history.replaceState(
          { ...(window.history.state ?? {}), portalStep: "pick-class", grade: initialGrade },
          "",
          `/pilih-kelas/${encodeURIComponent(initialGrade)}`
        );
      } catch {
        // ignore
      }
      return;
    }

    if (validSavedId !== null) {
      setSavedClassId(validSavedId);
    }

    const initialHash =
      typeof window !== "undefined" ? window.location.hash : "";
    const initialPath =
      typeof window !== "undefined" ? window.location.pathname : "/";

    // Old hashes (#awal, #profil, #profile, #pilih-tingkat) normalize directly to /pilih-tingkat
    if (
      initialHash === "#awal" ||
      initialHash === "#profil" ||
      initialHash === "#profile" ||
      initialHash === "#pilih-tingkat" ||
      initialPath === "/pilih-tingkat"
    ) {
      setDraftGrade(null);
      setViewMode("pick-level");
      try {
        window.history.replaceState(
          { ...(window.history.state ?? {}), portalStep: "pick-level", grade: null },
          "",
          "/pilih-tingkat"
        );
      } catch {
        // ignore
      }
      return;
    }

    if (initialHash.startsWith("#pilih-kelas-")) {
      const matchedGrade = findGradeByParam(
        bootstrap.classes,
        initialHash.slice("#pilih-kelas-".length)
      );
      if (matchedGrade) {
        setDraftGrade(matchedGrade);
        setViewMode("pick-class");
        try {
          window.history.replaceState(
            { ...(window.history.state ?? {}), portalStep: "pick-class", grade: matchedGrade },
            "",
            `/pilih-kelas/${encodeURIComponent(matchedGrade)}`
          );
        } catch {
          // ignore
        }
        return;
      }
    }

    if (validSavedId !== null) {
      const savedCls = bootstrap.classes.find((c) => c.id === validSavedId);
      setViewMode("schedule");
      try {
        window.history.replaceState(
          { ...(window.history.state ?? {}), portalStep: "schedule", grade: null, classId: validSavedId },
          "",
          savedCls ? `/jadwal/${toClassSlug(savedCls.name)}` : "/"
        );
      } catch {
        // ignore
      }
      return;
    }

    setViewMode("pick-level");
    try {
      window.history.replaceState(
        { ...(window.history.state ?? {}), portalStep: "pick-level", grade: null },
        "",
        "/pilih-tingkat"
      );
    } catch {
      // ignore
    }
  }, [bootstrap.classes, initialClassId, initialGrade, initialStep]);

  // Handle browser Back/Forward cleanly using pathname + state (zero redirect loops)
  useEffect(() => {
    const syncFromHistory = () => {
      const path = window.location.pathname;
      const h = window.location.hash;
      const st = window.history.state as {
        portalStep?: string;
        grade?: string | null;
        classId?: number | null;
      } | null;

      // Normalize any legacy removed URL/hash directly to /pilih-tingkat
      if (
        h === "#awal" ||
        h === "#profil" ||
        h === "#profile" ||
        path === "/profil" ||
        path === "/profile" ||
        path === "/mulai"
      ) {
        setDraftGrade(null);
        setClassSearch("");
        setViewMode("pick-level");
        try {
          window.history.replaceState(
            { ...(window.history.state ?? {}), portalStep: "pick-level", grade: null },
            "",
            "/pilih-tingkat"
          );
        } catch {
          // ignore
        }
        return;
      }

      if (path.startsWith("/pilih-kelas/")) {
        const matchedGrade = findGradeByParam(
          bootstrap.classes,
          path.slice("/pilih-kelas/".length)
        );
        setDraftGrade(matchedGrade);
        setViewMode(matchedGrade ? "pick-class" : "pick-level");
        return;
      }

      if (path === "/pilih-tingkat" || h === "#pilih-tingkat" || st?.portalStep === "pick-level") {
        setDraftGrade(null);
        setClassSearch("");
        setViewMode("pick-level");
        return;
      }

      if (path.startsWith("/jadwal/")) {
        const matchedClass = findClassByParam(
          bootstrap.classes,
          path.slice("/jadwal/".length)
        );
        if (matchedClass) {
          setSavedClassId(matchedClass.id);
          safeWriteLocal(STORAGE_CLASS_KEY, String(matchedClass.id));
          setDraftGrade(null);
          setClassSearch("");
          setViewMode("schedule");
          return;
        }
        setDraftGrade(null);
        setViewMode("pick-level");
        return;
      }

      if (st?.portalStep === "schedule" && savedClassId) {
        setDraftGrade(null);
        setClassSearch("");
        setViewMode((prev) =>
          prev === "pick-class" ? "pick-level" : "schedule"
        );
      }
    };
    window.addEventListener("popstate", syncFromHistory);
    window.addEventListener("hashchange", syncFromHistory);
    return () => {
      window.removeEventListener("popstate", syncFromHistory);
      window.removeEventListener("hashchange", syncFromHistory);
    };
  }, [bootstrap.classes, savedClassId]);

  // Fetch class exams with timeout + abort. Hanya fetch terakhir yang boleh
  // mengubah state; abort karena ter-supersede bukan error koneksi.
  const activeFetchRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef(0);
  const fetchClassSchedule = useCallback(
    async (classId: number, currentFilter: "today" | "tomorrow" | "all") => {
      activeFetchRef.current?.abort();
      const controller = new AbortController();
      activeFetchRef.current = controller;
      const seq = ++fetchSeqRef.current;
      const isLatest = () => seq === fetchSeqRef.current;
      let timedOut = false;
      const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 8000);

      setFetchError(null);
      try {
        const res = await fetch(
          `/api/public/exams?classId=${classId}&filter=${currentFilter}`,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        if (!isLatest()) return;
        setExams(data.exams ?? []);
        if (data.serverTime) {
          setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());
        }
        setServerReachable(true);
        setShowingStaleCache(false);

        safeWriteLocal(
          `${STORAGE_SCHEDULE_PREFIX}${classId}`,
          JSON.stringify({
            filter: currentFilter,
            exams: data.exams ?? [],
            cachedAt: new Date().toISOString(),
          })
        );
      } catch (err) {
        if (!isLatest()) return;
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        if (isAbort && !timedOut) return;
        setFetchError(
          isAbort
            ? "Permintaan ke server melebihi batas waktu. Periksa koneksi Anda."
            : "Tidak dapat terhubung ke server portal ujian saat ini."
        );
        setServerReachable(false);

        const cachedRaw = safeReadLocal(`${STORAGE_SCHEDULE_PREFIX}${classId}`);
        if (cachedRaw) {
          try {
            const cached = JSON.parse(cachedRaw);
            // Cache hanya valid untuk filter yang sama agar daftar tidak
            // menyesatkan di bawah tab filter lain.
            if (cached.filter === currentFilter) {
              setExams(cached.exams ?? []);
              setShowingStaleCache(true);
            }
          } catch {
            // ignore corrupted cache
          }
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (isLatest()) setLoadingExams(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!savedClassId || viewMode !== "schedule") return;
    setLoadingExams(true);
    fetchClassSchedule(savedClassId, filter);
  }, [savedClassId, viewMode, filter, fetchClassSchedule]);

  const refreshBootstrap = useCallback(async () => {
    try {
      const res = await fetch("/api/public/bootstrap", { cache: "no-store" });
      if (!res.ok) return;
      const data: BootstrapPayload = await res.json();
      setBootstrap(data);
      if (data.serverTime) {
        setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());
      }
    } catch {
      // ignore transient error
    }
  }, []);

  // SSE subscription with exponential backoff + jitter & fallback polling
  useEffect(() => {
    if (!savedClassId || viewMode !== "schedule" || !browserOnline) {
      setSseConnected(false);
      return;
    }

    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let fallbackPollTimer: number | null = null;
    let jitterRefreshTimer: number | null = null;
    let closed = false;
    let attempt = 0;

    const scheduleRefreshWithJitter = () => {
      if (jitterRefreshTimer) window.clearTimeout(jitterRefreshTimer);
      const jitterMs = 80 + Math.floor(Math.random() * 550);
      jitterRefreshTimer = window.setTimeout(() => {
        fetchClassSchedule(savedClassId, filter);
      }, jitterMs);
    };

    const startFallbackPolling = () => {
      if (fallbackPollTimer) return;
      const pollDelay = 4500 + Math.floor(Math.random() * 1500);
      fallbackPollTimer = window.setInterval(() => {
        if (!closed && browserOnline) {
          fetchClassSchedule(savedClassId, filter);
        }
      }, pollDelay);
    };

    const stopFallbackPolling = () => {
      if (fallbackPollTimer) {
        window.clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
    };

    const connect = () => {
      if (closed) return;
      es = new EventSource(`/api/public/events?classId=${savedClassId}`);

      es.addEventListener("connected", (ev) => {
        attempt = 0;
        setSseConnected(true);
        setServerReachable(true);
        stopFallbackPolling();
        try {
          const payload = JSON.parse((ev as MessageEvent).data);
          if (payload?.serverTime) {
            setServerOffsetMs(
              new Date(payload.serverTime).getTime() - Date.now()
            );
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener("heartbeat", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data);
          if (payload?.serverTime) {
            setServerOffsetMs(
              new Date(payload.serverTime).getTime() - Date.now()
            );
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener("exam_updated", () => {
        scheduleRefreshWithJitter();
      });

      es.addEventListener("settings_updated", () => {
        refreshBootstrap();
        scheduleRefreshWithJitter();
      });

      es.onerror = () => {
        setSseConnected(false);
        es?.close();
        es = null;
        startFallbackPolling();

        if (!closed) {
          const base = Math.min(30000, 1000 * Math.pow(2, attempt));
          const jitter = Math.floor(Math.random() * 1200);
          attempt = Math.min(attempt + 1, 6);
          reconnectTimer = window.setTimeout(connect, base + jitter);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      setSseConnected(false);
      es?.close();
      stopFallbackPolling();
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (jitterRefreshTimer) window.clearTimeout(jitterRefreshTimer);
    };
  }, [
    savedClassId,
    viewMode,
    filter,
    browserOnline,
    fetchClassSchedule,
    refreshBootstrap,
  ]);

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      refreshBootstrap();
      if (savedClassId && viewMode === "schedule") {
        const jitter = 100 + Math.floor(Math.random() * 700);
        window.setTimeout(() => {
          fetchClassSchedule(savedClassId, filter);
        }, jitter);
      }
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setSseConnected(false);
      setServerReachable(false);
    };
    const handleVisible = () => {
      if (
        document.visibilityState === "visible" &&
        savedClassId &&
        viewMode === "schedule" &&
        navigator.onLine
      ) {
        fetchClassSchedule(savedClassId, filter);
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [savedClassId, viewMode, filter, fetchClassSchedule, refreshBootstrap]);

  const boundaryKey = useMemo(
    () =>
      exams
        .map((e) => `${e.publicId}:${e.startAt}:${e.endAt}:${e.overrideExpiresAt ?? ""}`)
        .join("|"),
    [exams]
  );
  useEffect(() => {
    if (!savedClassId || viewMode !== "schedule" || exams.length === 0 || !browserOnline) return;
    const now = Date.now() + serverOffsetMs;
    let soonestDelta: number | null = null;

    for (const exam of exams) {
      const candidates = [
        new Date(exam.startAt).getTime(),
        new Date(exam.endAt).getTime(),
        exam.overrideExpiresAt
          ? new Date(exam.overrideExpiresAt).getTime()
          : Infinity,
      ];
      for (const ts of candidates) {
        const delta = ts - now;
        if (delta > 0 && delta < 3_600_000) {
          if (soonestDelta === null || delta < soonestDelta) {
            soonestDelta = delta;
          }
        }
      }
    }

    if (soonestDelta === null) return;
    const jitter = 200 + Math.floor(Math.random() * 900);
    const timer = window.setTimeout(() => {
      fetchClassSchedule(savedClassId, filter);
    }, soonestDelta + jitter);
    return () => window.clearTimeout(timer);
  }, [
    boundaryKey,
    savedClassId,
    viewMode,
    filter,
    browserOnline,
    serverOffsetMs,
    exams,
    fetchClassSchedule,
  ]);

  const gradeEntries = useMemo(() => {
    const groups = new Map<string, Array<{ id: number; name: string; gradeLevel: string }>>();
    for (const cls of bootstrap.classes) {
      const list = groups.get(cls.gradeLevel) ?? [];
      list.push(cls);
      groups.set(cls.gradeLevel, list);
    }
    return Array.from(groups.entries()).sort(([gA], [gB]) =>
      compareGradeLevels(gA, gB)
    );
  }, [bootstrap.classes]);

  const activeGradeClasses = useMemo(() => {
    if (!draftGrade) return [];
    const found = gradeEntries.find(([grade]) => grade === draftGrade);
    return found ? found[1] : [];
  }, [gradeEntries, draftGrade]);

  const filteredGradeClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    if (!q) return activeGradeClasses;
    return activeGradeClasses.filter((c) => c.name.toLowerCase().includes(q));
  }, [activeGradeClasses, classSearch]);

  const pushPortalHistory = (
    step: PortalViewMode,
    grade: string | null = null,
    classSlug: string | null = null
  ) => {
    try {
      const targetUrl =
        step === "pick-level"
          ? "/pilih-tingkat"
          : step === "pick-class" && grade
            ? `/pilih-kelas/${encodeURIComponent(grade)}`
            : step === "schedule" && classSlug
              ? `/jadwal/${classSlug}`
              : "/";
      window.history.pushState(
        { ...(window.history.state ?? {}), portalStep: step, grade },
        "",
        targetUrl
      );
    } catch {
      // ignore history errors in constrained webviews
    }
  };

  const startClassSelection = () => {
    setDraftGrade(null);
    setClassSearch("");
    setViewMode("pick-level");
    pushPortalHistory("pick-level", null);
  };

  const handleSelectGrade = (grade: string) => {
    setDraftGrade(grade);
    setClassSearch("");
    setViewMode("pick-class");
    pushPortalHistory("pick-class", grade);
  };

  const handleBackToLevel = () => {
    setDraftGrade(null);
    setClassSearch("");
    setViewMode("pick-level");
    pushPortalHistory("pick-level", null);
  };

  const handleCancelSelection = () => {
    // Clear temporary state ONLY and return to Step 1 (Pilih Tingkat Kelas) — never redirect to previous schedule
    setDraftGrade(null);
    setClassSearch("");
    setViewMode("pick-level");
    pushPortalHistory("pick-level", null);
  };

  const handleSelectClass = (classId: number) => {
    const chosen = bootstrap.classes.find((c) => c.id === classId);
    if (classId !== savedClassId) {
      setExams([]);
      setLoadingExams(true);
    }
    setSavedClassId(classId);
    setDraftGrade(null);
    setClassSearch("");
    setFilter("today");
    setViewMode("schedule");
    safeWriteLocal(STORAGE_CLASS_KEY, String(classId));
    pushPortalHistory(
      "schedule",
      null,
      chosen ? toClassSlug(chosen.name) : String(classId)
    );
  };

  const isConnectionHealthy = browserOnline && serverReachable && !showingStaleCache;

  const openExams = exams.filter((e) => e.effectiveStatus === "OPEN");
  const featuredOpenExam = openExams[0] ?? null;
  const scheduledCount = exams.filter((e) => e.effectiveStatus === "SCHEDULED").length;
  const closedCount = exams.filter(
    (e) => e.effectiveStatus === "CLOSED" && e.reasonCode !== "ENDED"
  ).length;
  const finishedCount = exams.filter(
    (e) => e.effectiveStatus === "CLOSED" && e.reasonCode === "ENDED"
  ).length;

  return (
    <div className="min-h-screen bg-[#EFECE6] text-[#24181C] pb-10">
      {/* Mobile-First App Shell Container */}
      <div className="mx-auto max-w-md px-4 pt-5 sm:max-w-xl md:max-w-2xl">
        {/* Top Greeting & Status Pill Chips (Reference Image 1 & 3) */}
        <header className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={bootstrap.school.logoUrl || "/school-crest.svg"}
              alt={`Logo ${bootstrap.school.name}`}
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-2xl"
            />
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-tight text-[#24181C] sm:text-lg">
                Portal Ujian Sekolah
              </h1>
              <p className="truncate text-xs font-medium text-[#5B524B]">
                {bootstrap.school.name}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
            <div
              data-testid="server-clock"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FAF9F6] px-2.5 py-1 text-xs font-extrabold text-[#24181C] shadow-[0_1px_2px_rgba(36,24,28,0.05)] tabular-nums"
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#F19B43] text-[#24181C]">
                <Clock className="h-2.5 w-2.5" aria-hidden="true" />
              </span>
              <span>
                {formatWibClock(serverNowMs, bootstrap.school.defaultTimezone)}
              </span>
            </div>

            <div
              data-testid="connection-pill"
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-[0_1px_2px_rgba(36,24,28,0.05)]",
                !browserOnline || !serverReachable
                  ? "bg-[#FEE2E2] text-[#991B1B]"
                  : sseConnected
                    ? "bg-[#FAF9F6] text-[#1E4343]"
                    : "bg-[#FAF9F6] text-[#5B524B]"
              )}
            >
              {!browserOnline || !serverReachable ? (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  <span>Terputus</span>
                </>
              ) : sseConnected ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-[#65A30D]" />
                  <span>Real-time</span>
                </>
              ) : (
                <>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  <span>Terhubung</span>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Offline / Stale Data Guard Banner */}
        {(!browserOnline || !serverReachable || showingStaleCache) && (
          <div
            role="alert"
            data-testid="offline-banner"
            className="mb-4 flex flex-col gap-3 rounded-[24px] border border-[#FCA5A5] bg-[#FEE2E2] p-4 text-[#991B1B] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-extrabold">
                  Koneksi terputus atau server belum merespons
                </p>
                <p className="text-xs leading-relaxed text-[#7F1D1D]">
                  {showingStaleCache
                    ? "Menampilkan jadwal tersimpan terakhir (mungkin belum diperbarui). Tombol Masuk Ujian dinonaktifkan sampai koneksi pulih."
                    : fetchError ||
                      "Periksa koneksi Wi-Fi/seluler Anda. Portal akan menyambung ulang secara otomatis."}
                </p>
              </div>
            </div>
            {savedClassId && viewMode === "schedule" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => { setLoadingExams(true); fetchClassSchedule(savedClassId, filter); }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba Lagi
              </Button>
            ) : null}
          </div>
        )}

        {/* PORTAL SISWA MAIN CONTENT (3 Alur Utama: Pilih Tingkat -> Pilih Kelas -> Jadwal Ujian) */}
        <main className="space-y-5">
            {/* STEP 1 — PILIH TINGKAT KELAS */}
            {classGoneNotice && viewMode === "pick-level" && (
              <div
                role="alert"
                className="mb-4 rounded-[20px] bg-[#FEF0D6] px-4 py-3 text-sm font-semibold text-[#6B3806]"
              >
                {classGoneNotice}
              </div>
            )}
            {viewMode === "pick-level" && (
              <section aria-label="Pemilihan Tingkat Kelas" className="space-y-4">
                {/* Clean External Top Info Bar (Date only; Batal button removed) */}
                <div className="flex items-center">
                  <span className="rounded-full bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-bold text-[#5B524B]">
                    {formatWibDateFull(
                      serverNowMs,
                      bootstrap.school.defaultTimezone
                    )}
                  </span>
                </div>

                <MascotHeroCard
                  tone="level"
                  mascot="tidy"
                  eyebrow="LANGKAH 1 DARI 2"
                  title="Pilih tingkat kelas"
                  description="Yuk, pilih tingkatmu untuk melihat daftar kelas."
                  stepProgress={{
                    total: 2,
                    current: 1,
                    label: "Langkah 1 dari 2",
                  }}
                />

                {gradeEntries.length === 0 ? (
                  <EmptyState
                    title="Belum ada tingkat kelas tersedia"
                    description="Hubungi operator sekolah untuk menambahkan daftar kelas."
                  />
                ) : (
                  <div className="rounded-[28px] bg-[#FAF9F6] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-[#24181C]">
                        Daftar Tingkatan
                      </h3>
                      <span className="rounded-full bg-[#EAE6DD] px-2.5 py-0.5 text-[11px] font-bold text-[#5B524B]">
                        {gradeEntries.length} tingkat
                      </span>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-3">
                      {gradeEntries.map(([grade, items], idx) => {
                        const badgeTone =
                          idx % 3 === 0
                            ? "bg-[#CEB6EC] text-[#24181C]"
                            : idx % 3 === 1
                              ? "bg-[#C2E14A] text-[#1F1618]"
                              : "bg-[#1E4343] text-[#FAF9F6]";
                        return (
                          <button
                            key={grade}
                            type="button"
                            onClick={() => handleSelectGrade(grade)}
                            className="flex min-h-[68px] items-center justify-between rounded-[20px] bg-[#EFECE6] p-3.5 text-left transition-colors hover:bg-[#E4DFD5] active:scale-[0.98] cursor-pointer"
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={clsx(
                                  "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold",
                                  badgeTone
                                )}
                              >
                                {grade}
                              </span>
                              <div>
                                <p className="text-sm font-extrabold text-[#24181C]">
                                  Tingkat {grade}
                                </p>
                                <p className="text-xs font-medium text-[#5B524B]">
                                  {items.length} kelas
                                </p>
                              </div>
                            </div>
                            <ChevronRight
                              className="h-4 w-4 shrink-0 text-[#7A7068]"
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* VIEW C: STEP 2 — PILIH KELAS SESUAI TINGKAT */}
            {viewMode === "pick-class" && (
              <section aria-label="Pemilihan Kelas" className="space-y-4">
                {/* Clean External Top Navigation Bar (Kembali + Batal outside Hero Card!) */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleBackToLevel}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#FAF9F6] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#EAE6DD] cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Kembali</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelSelection}
                    className="inline-flex min-h-[38px] items-center rounded-full bg-[#FAF9F6] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#EAE6DD] cursor-pointer"
                  >
                    Batal
                  </button>
                </div>

                <MascotHeroCard
                  tone="class"
                  mascot="prep"
                  eyebrow={`LANGKAH 2 DARI 2 · ${draftGrade ?? ""}`}
                  title="Pilih kelas Anda"
                  description="Pilih kelasmu untuk membuka jadwal ulangan."
                  stepProgress={{
                    total: 2,
                    current: 2,
                    label: "Langkah 2 dari 2",
                  }}
                />

                <div className="rounded-[28px] bg-[#FAF9F6] p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-[#24181C]">
                      Daftar Kelas Tingkat {draftGrade}
                    </h3>
                    <span className="rounded-full bg-[#EAE6DD] px-2.5 py-0.5 text-[11px] font-bold text-[#5B524B]">
                      {filteredGradeClasses.length} kelas
                    </span>
                  </div>

                  {activeGradeClasses.length > 6 && (
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7068]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={classSearch}
                        onChange={(e) => setClassSearch(e.target.value)}
                        placeholder={`Cari kelas di Tingkat ${draftGrade}...`}
                        aria-label="Cari kelas"
                        className="min-h-[44px] w-full rounded-[16px] bg-[#EFECE6] pl-10 pr-4 text-sm font-medium text-[#24181C] placeholder:text-[#7A7068] focus:outline-none"
                      />
                    </div>
                  )}

                  {filteredGradeClasses.length === 0 ? (
                    <EmptyState
                      title="Kelas tidak ditemukan"
                      description={`Tidak ada kelas yang cocok pada Tingkat ${draftGrade}.`}
                    />
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {filteredGradeClasses.map((cls) => {
                        const isSavedHere = cls.id === savedClassId;
                        return (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() => handleSelectClass(cls.id)}
                            className={clsx(
                              "flex min-h-[52px] items-center justify-between rounded-[16px] px-4 py-2.5 text-left text-sm font-extrabold transition-colors active:scale-[0.98] cursor-pointer",
                              isSavedHere
                                ? "bg-[#C2E14A] text-[#1F1618]"
                                : "bg-[#EFECE6] text-[#24181C] hover:bg-[#E4DFD5]"
                            )}
                          >
                            <span>{cls.name}</span>
                            {isSavedHere ? (
                              <CheckCircle2
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronRight
                                className="h-4 w-4 shrink-0 text-[#7A7068]"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* VIEW D: SCHEDULE (JADWAL UJIAN) */}
            {viewMode === "schedule" && savedClass && (
              <>
                {/* Clean External Top Bar Above Hero Card */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-[#382429] px-3.5 py-1.5 text-xs font-extrabold text-[#FAF9F6]">
                      Kelas {savedClass.name}
                    </span>
                    <span className="hidden text-xs font-semibold text-[#5B524B] sm:inline">
                      Tingkat {savedClass.gradeLevel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => { setLoadingExams(true); fetchClassSchedule(savedClass.id, filter); }}
                      aria-label="Perbarui jadwal ujian"
                      aria-busy={loadingExams}
                      disabled={loadingExams}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#FAF9F6] px-3.5 text-xs font-extrabold text-[#24181C] hover:bg-[#EAE6DD] cursor-pointer"
                    >
                      {loadingExams ? (
                        <LoadingSpinner className="h-3.5 w-3.5" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">
                        {loadingExams ? "Memuat…" : "Perbarui"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={startClassSelection}
                      className="inline-flex min-h-[38px] items-center rounded-full bg-[#FAF9F6] px-4 text-xs font-extrabold text-[#24181C] hover:bg-[#EAE6DD] cursor-pointer"
                    >
                      Ganti Kelas
                    </button>
                  </div>
                </div>

                {/* Context-Aware Animated Beka Hero Card (Zero buttons inside!) */}
                {featuredOpenExam ? (
                  <MascotHeroCard
                    tone="exam"
                    mascot="exam"
                    eyebrow="UJIAN SEDANG DIBUKA"
                    title={featuredOpenExam.subjectName}
                    description={featuredOpenExam.name}
                    extraInfo={
                      <p className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-[#F3F8D6] tabular-nums">
                        <span>
                          {formatWibTimeWindow(
                            featuredOpenExam.startAt,
                            featuredOpenExam.endAt,
                            featuredOpenExam.timezone
                          )}
                        </span>
                        <span>•</span>
                        <span>
                          {featuredOpenExam.accessMode === "FORCE_OPEN"
                            ? "Dibuka manual"
                            : `Tutup dalam ${formatCountdown(
                                featuredOpenExam.endAt,
                                serverNowMs
                              )}`}
                        </span>
                      </p>
                    }
                  />
                ) : scheduledCount > 0 ? (
                  <MascotHeroCard
                    tone="waiting"
                    mascot="read"
                    eyebrow="MENUNGGU UJIAN DIBUKA"
                    title={`Kelas ${savedClass.name}`}
                    description="Belum ada sesi yang dibuka saat ini. Baca kembali persiapanmu sambil menunggu."
                    extraInfo={
                      <p className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-[#FFF4D9]">
                        {scheduledCount} belum mulai • {closedCount} ditutup • {finishedCount} selesai
                      </p>
                    }
                  />
                ) : (
                  <MascotHeroCard
                    tone="rest"
                    mascot="rest"
                    eyebrow="TIDAK ADA JADWAL UJIAN"
                    title={`Kelas ${savedClass.name}`}
                    description="Tidak ada ujian aktif atau terjadwal pada rentang ini. Istirahat sejenak dengan tenang."
                  />
                )}

                {/* Exam Schedule List (Includes prominent active exam CTA directly below Hero Card!) */}
                <section aria-label="Daftar Jadwal Ujian" className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-extrabold text-[#24181C]">
                        Jadwal Ujian
                      </h2>
                      <p className="text-xs font-medium text-[#5B524B]">
                        Kelas {savedClass.name} • {exams.length} jadwal
                      </p>
                    </div>
                  </div>

                  {/* Segmented Time Filter Pills */}
                  <div
                    role="tablist"
                    aria-label="Filter waktu ujian"
                    className="grid grid-cols-3 gap-1 rounded-full bg-[#FAF9F6] p-1"
                  >
                    {(
                      [
                        { id: "today", label: "Hari ini" },
                        { id: "tomorrow", label: "Besok" },
                        { id: "all", label: "Semua jadwal" },
                      ] as const
                    ).map((tab) => {
                      const active = filter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          role="tab"
                          aria-selected={active}
                          type="button"
                          onClick={() => setFilter(tab.id)}
                          className={clsx(
                            "min-h-[40px] rounded-full px-3 text-xs font-extrabold transition-colors cursor-pointer sm:text-sm",
                            active
                              ? "bg-[#382429] text-[#FAF9F6]"
                              : "text-[#5B524B] hover:text-[#24181C]"
                          )}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  {fetchError && !showingStaleCache && (
                    <ErrorBanner
                      title="Gagal Memuat Jadwal"
                      message={fetchError}
                      onRetry={() => { setLoadingExams(true); fetchClassSchedule(savedClass.id, filter); }}
                    />
                  )}

                  {loadingExams && exams.length === 0 ? (
                    <SkeletonList rows={3} />
                  ) : exams.length === 0 && !loadingExams ? (
                    <EmptyState
                      title={
                        filter === "today"
                          ? "Belum ada jadwal ujian hari ini"
                          : filter === "tomorrow"
                            ? "Belum ada jadwal ujian untuk besok"
                            : "Belum ada jadwal ujian untuk kelas ini"
                      }
                      description="Ganti filter waktu ke 'Semua jadwal' atau periksa pilihan kelas Anda."
                      action={
                        filter !== "all" ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setFilter("all")}
                          >
                            Lihat Semua Jadwal
                          </Button>
                        ) : undefined
                      }
                    />
                  ) : (
                    <div className="relative" aria-busy={loadingExams}>
                      {loadingExams ? (
                        <LoadingOverlay label="Memuat jadwal ujian…" />
                      ) : null}
                      <div
                        className={
                          loadingExams
                            ? "space-y-3 opacity-60 transition-opacity"
                            : "space-y-3 transition-opacity"
                        }
                      >
                      {exams.map((exam, idx) => {
                        const isOpen = exam.effectiveStatus === "OPEN";
                        const isScheduled = exam.effectiveStatus === "SCHEDULED";
                        const isEnded =
                          exam.effectiveStatus === "CLOSED" &&
                          exam.reasonCode === "ENDED";
                        const isFrozen = isScheduled;
                        const isEarth =
                          exam.effectiveStatus === "CLOSED" &&
                          exam.reasonCode === "FORCE_CLOSED";
                        const canEnter = exam.accessible && isConnectionHealthy;
                        const targetHref = `/exam/${encodeURIComponent(
                          exam.publicId
                        )}/access?classId=${savedClass.id}`;

                        return (
                          <article
                            key={exam.publicId}
                            data-testid={`exam-card-${exam.publicId}`}
                            className={clsx(
                              "rounded-[28px] p-4 sm:p-5 transition-colors",
                              isOpen
                                ? "bg-[#FAF9F6] ring-2 ring-[#C2E14A]"
                                : "bg-[#FAF9F6]",
                              isFrozen && "exam-card-frozen",
                              isEarth && "exam-card-earth",
                              isEnded && "exam-card-burned"
                            )}
                          >
                            {isFrozen && <ExamCardEffect variant="frozen" />}
                            {isEarth && <ExamCardEffect variant="earth" />}
                            {isEnded && <ExamCardEffect variant="burned" />}
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div
                                  className={clsx(
                                    "flex h-12 w-12 shrink-0 items-center justify-center rounded-full",
                                    getCircleBadgeColors(exam.effectiveStatus, idx)
                                  )}
                                >
                                  <SubjectIcon icon={exam.subjectIcon} />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-[#5B524B]">
                                    {exam.subjectName}
                                  </p>
                                  <h3 className="text-base font-extrabold leading-snug text-[#24181C]">
                                    {exam.name}
                                  </h3>
                                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5B524B] tabular-nums">
                                    <span className="inline-flex items-center gap-1">
                                      <Calendar
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      {formatWibDateShort(
                                        exam.startAt,
                                        exam.timezone
                                      )}
                                    </span>
                                    <span>•</span>
                                    <span className="font-extrabold text-[#24181C]">
                                      {formatWibTimeWindow(
                                        exam.startAt,
                                        exam.endAt,
                                        exam.timezone
                                      )}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <StatusBadge status={exam.effectiveStatus} reasonCode={exam.reasonCode} />
                            </div>

                            {(() => {
                              const note = isEnded
                                ? "Ujian telah selesai. Jika kamu belum sempat mengerjakan, hubungi gurumu untuk meminta kesempatan susulan."
                                : exam.effectiveStatus === "CLOSED"
                                  ? "Ujian sedang ditutup oleh guru. Hubungi gurumu jika kamu merasa seharusnya sudah bisa mengerjakan."
                                  : exam.description;
                              return note ? (
                                <p className="mt-3 rounded-[16px] bg-[#EFECE6] px-3.5 py-2.5 text-xs leading-relaxed text-[#5B524B]">
                                  {note}
                                </p>
                              ) : null;
                            })()}

                            {isScheduled && (
                              <p className="mt-2.5 text-xs font-bold text-[#8C4A08] tabular-nums">
                                Dibuka dalam{" "}
                                {formatCountdown(exam.startAt, serverNowMs)}
                              </p>
                            )}
                            {isOpen && (
                              <p className="mt-2.5 text-xs font-bold text-[#1E4343] tabular-nums">
                                {exam.accessMode === "FORCE_OPEN"
                                  ? exam.overrideExpiresAt
                                    ? `Dibuka manual • Batas ${formatCountdown(
                                        exam.overrideExpiresAt,
                                        serverNowMs
                                      )}`
                                    : "Dibuka manual oleh operator sekolah"
                                  : `Tutup dalam ${formatCountdown(
                                      exam.endAt,
                                      serverNowMs
                                    )}`}
                              </p>
                            )}

                            <div className="mt-3.5 flex items-center gap-2.5">
                              {canEnter ? (
                                <a
                                  href={targetHref}
                                  target="_self"
                                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#C2E14A] px-4 text-sm font-extrabold text-[#1F1618] hover:bg-[#B4D43A]"
                                >
                                  <span>Masuk Ujian</span>
                                  <ArrowRight
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  className="inline-flex min-h-[44px] flex-1 cursor-not-allowed items-center justify-center rounded-full bg-[#EAE6DD] px-4 text-xs font-bold text-[#6B615A]"
                                >
                                  {isEnded
                                    ? "Sudah Selesai"
                                    : exam.effectiveStatus === "CLOSED"
                                      ? "Ditutup"
                                      : !isConnectionHealthy
                                        ? "Menunggu Koneksi Tersambung..."
                                        : "Belum Mulai"}
                                </button>
                              )}
                              <Link
                                href={`/exam/${encodeURIComponent(
                                  exam.publicId
                                )}?classId=${savedClass.id}`}
                                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#EAE6DD] px-5 text-xs font-extrabold text-[#24181C] hover:bg-[#DDD6CB]"
                              >
                                Detail
                              </Link>
                            </div>
                          </article>
                        );
                      })}
                      </div>
                    </div>
                  )}
                </section>
              </>
            )}
          </main>
      </div>
    </div>
  );
}
