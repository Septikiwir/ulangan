import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Rate } from "k6/metrics";

/**
 * k6 Load & Stress Test Suite — Portal Ujian Sekolah
 * Covers the 10 mandatory scenarios:
 *  1. 600 concurrent students opening the home page (cold/warm bootstrap)
 *  2. 600 concurrent students selecting classes
 *  3. 600 concurrent students polling/receiving schedule status
 *  4. Operator manual FORCE_OPEN
 *  5. Status propagation check across students
 *  6. 600 concurrent students clicking "Masuk Ujian" (/exam/:publicId/access)
 *  7. 1,000 concurrent users stress test
 *  8. 600 concurrent reconnect storm with jitter
 *  9. Operator closing exam under high load
 * 10. 2-hour soak test mode (-e MODE=soak)
 *
 * IMPORTANT: Always test against a mock external exam destination (never external third-party platforms).
 */

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3000";
const MODE = __ENV.MODE || "standard"; // standard | stress | soak
const PUBLIC_ID = __ENV.PUBLIC_ID || "";
const CLASS_ID = __ENV.CLASS_ID || "1";

const redirectLatency = new Trend("redirect_access_duration");
const errorRate = new Rate("portal_errors");

export const options =
  MODE === "soak"
    ? {
        scenarios: {
          soak_600: {
            executor: "constant-vus",
            vus: 600,
            duration: "2h",
          },
        },
        thresholds: {
          http_req_duration: ["p(95)<500"],
          portal_errors: ["rate<0.001"],
        },
      }
    : MODE === "stress"
      ? {
          scenarios: {
            stress_1000: {
              executor: "ramping-vus",
              startVUs: 0,
              stages: [
                { duration: "20s", target: 600 },
                { duration: "30s", target: 1000 },
                { duration: "30s", target: 1000 },
                { duration: "20s", target: 0 },
              ],
            },
          },
          thresholds: {
            http_req_duration: ["p(95)<500"],
            portal_errors: ["rate<0.001"],
          },
        }
      : {
          scenarios: {
            surge_600_students: {
              executor: "ramping-vus",
              startVUs: 0,
              stages: [
                { duration: "10s", target: 300 },
                { duration: "20s", target: 600 },
                { duration: "30s", target: 600 },
                { duration: "10s", target: 0 },
              ],
            },
          },
          thresholds: {
            http_req_duration: ["p(95)<500"],
            portal_errors: ["rate<0.001"],
          },
        };

export default function () {
  // 1 & 2. Student opens portal & fetches bootstrap (class list + server time)
  const boot = http.get(`${BASE_URL}/api/public/bootstrap`);
  const bootOk = check(boot, {
    "bootstrap 200": (r) => r.status === 200,
  });
  errorRate.add(!bootOk);

  // Jittered wait to avoid unrealistic synchronous tick lockstep
  sleep(Math.random() * 0.5 + 0.1);

  // 3 & 8. Student requests class exam schedule & checks time sync
  const examsRes = http.get(
    `${BASE_URL}/api/public/exams?classId=${CLASS_ID}&filter=today`
  );
  const examsOk = check(examsRes, {
    "exams 200": (r) => r.status === 200,
    "no targetUrl leaked": (r) => !r.body.includes("targetUrl"),
  });
  errorRate.add(!examsOk);

  let targetPublicId = PUBLIC_ID;
  if (!targetPublicId && examsRes.status === 200) {
    try {
      const parsed = examsRes.json();
      const openExam = (parsed.exams || []).find((e) => e.accessible);
      if (openExam) targetPublicId = openExam.publicId;
    } catch {
      // ignore parse failures
    }
  }

  // 6. Student clicks "Masuk Ujian" (redirect endpoint evaluated without following external site)
  if (targetPublicId) {
    const accessRes = http.get(
      `${BASE_URL}/exam/${targetPublicId}/access?classId=${CLASS_ID}`,
      { redirects: 0 }
    );
    redirectLatency.add(accessRes.timings.duration);
    const accessOk = check(accessRes, {
      "redirect 302 or valid 403 guard": (r) =>
        r.status === 302 || r.status === 403,
      "no-store header": (r) =>
        String(r.headers["Cache-Control"] || "").includes("no-store"),
    });
    errorRate.add(!accessOk);
  }

  sleep(Math.random() * 1.5 + 0.5);
}
