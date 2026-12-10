import os
import sys
import time
from playwright.sync_api import sync_playwright

BASE_URL = os.environ.get("PORTAL_BASE_URL", "http://localhost:3000")
SHOT_DIR = os.environ.get(
    "SHOT_DIR",
    r"C:\Users\wahyu\.gemini\antigravity\brain\31710cfc-b16f-4d91-8296-54cb0de411b9\scratch\screenshots",
)
os.makedirs(SHOT_DIR, exist_ok=True)


def assert_no_hero_buttons(page, label: str):
    hero = page.locator("[data-testid^='mascot-hero-']")
    assert hero.count() >= 1, f"Missing mascot hero card on {label}"
    inner_controls = hero.locator("button, a, input, select").count()
    assert inner_controls == 0, (
        f"Hero card on {label} must contain ZERO buttons/links/inputs, found {inner_controls}"
    )


def assert_mascot_animating(page, variant: str):
    host = page.locator(f"[data-testid='beka-mascot-{variant}']")
    host.wait_for(timeout=5000)
    page.wait_for_function(
        f"() => !!document.querySelector(\"[data-testid='beka-mascot-{variant}'] svg\")",
        timeout=5000,
    )
    info = page.evaluate(
        f"""() => {{
            const host = document.querySelector("[data-testid='beka-mascot-{variant}']");
            const svg = host?.querySelector("svg");
            if (!svg) return null;
            const animated = Array.from(svg.querySelectorAll(".head, .tail, .eye, .tidy-arm, .write, .prep-left, .prep-right, .book-hold, .chest, .steam"));
            const running = animated.filter((el) => {{
                const cs = getComputedStyle(el);
                return cs.animationName && cs.animationName !== "none" && cs.animationPlayState === "running";
            }});
            return {{ paused: host.getAttribute("data-paused"), animCount: animated.length, runningCount: running.length }};
        }}"""
    )
    assert info and info["runningCount"] >= 2, (
        f"Mascot '{variant}' must have live running CSS animations, got {info}"
    )


def assert_no_horizontal_overflow(page, label: str):
    dims = page.evaluate(
        "() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })"
    )
    assert dims["sw"] <= dims["iw"], (
        f"Horizontal overflow on {label}: scrollWidth={dims['sw']} > innerWidth={dims['iw']}"
    )


def main():
    console_errors = []
    page_errors = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # 1. Verify unauthenticated operator URLs redirect to /operator/login
        ctx_guard = browser.new_context(viewport={"width": 1440, "height": 900})
        guard_page = ctx_guard.new_page()
        for protected_url in ["/operator", "/operator/dashboard"]:
            guard_page.goto(f"{BASE_URL}{protected_url}", wait_until="networkidle")
            assert "/operator/login" in guard_page.url, (
                f"Expected redirect to /operator/login from {protected_url}, got {guard_page.url}"
            )
        ctx_guard.close()
        print("[PASS] Unauthenticated /operator and /operator/dashboard redirect to /operator/login")

        # 2. Student Portal on Mobile (390x844) + Cold Load + Class Picker
        ctx_student = browser.new_context(viewport={"width": 390, "height": 844})
        student_page = ctx_student.new_page()

        def on_console(msg):
            if msg.type == "error":
                # Ignore expected aborted/offline logs during deliberate offline simulation
                console_errors.append(msg.text)

        student_page.on("console", on_console)
        student_page.on("pageerror", lambda err: page_errors.append(str(err)))

        leaked_responses = []

        def on_response(res):
            if "/api/public/" in res.url and res.status == 200:
                try:
                    txt = res.text()
                    if "targetUrl" in txt or "docs.google.com" in txt or "forms.office.com" in txt:
                        leaked_responses.append(res.url)
                except Exception:
                    pass

        student_page.on("response", on_response)

        student_page.goto(BASE_URL, wait_until="networkidle")
        assert_no_horizontal_overflow(student_page, "Student Class Picker Step 1 (Mobile)")
        assert_no_hero_buttons(student_page, "Step 1 Pilih Tingkat (Mobile)")
        assert_mascot_animating(student_page, "tidy")
        # Verify 2-step flow: Step 1 shows grade levels first, NOT all classes directly!
        assert student_page.get_by_role("button", name="Batal").count() == 0, (
            "Step 1 Pilih Tingkat Kelas must NOT have a Batal button"
        )
        assert student_page.get_by_text("Mulai Akses Ujian").count() == 0, (
            "Mulai Akses Ujian landing page must be removed"
        )
        assert student_page.locator("nav[aria-label='Navigasi Portal Siswa']").count() == 0, (
            "Floating bottom nav must be removed"
        )
        assert student_page.locator("nav[aria-label='Tab Portal Siswa Desktop']").count() == 0, (
            "Desktop pill tab nav must be removed"
        )
        assert student_page.locator("a[href*='/operator']").count() == 0, (
            "Student portal must contain ZERO links to operator portal"
        )
        assert "/pilih-tingkat" in student_page.url, (
            f"Expected /pilih-tingkat URL on Step 1, got {student_page.url}"
        )
        assert student_page.get_by_text("Tingkat VII", exact=True).count() >= 1
        assert student_page.get_by_role("button", name="VII A").count() == 0, (
            "Individual classes must NOT be shown before picking a grade level"
        )
        assert student_page.get_by_role("button", name="VIII B").count() == 0
        student_page.screenshot(
            path=os.path.join(SHOT_DIR, "student_class_picker_mobile.png"),
            full_page=False,
        )

        # Step 1 -> Pick Tingkat VII -> Step 2 shows ONLY Tingkat VII classes + prep mascot
        student_page.locator("button").filter(
            has=student_page.get_by_text("Tingkat VII", exact=True)
        ).click()
        student_page.wait_for_selector("text=Daftar Kelas Tingkat VII")
        assert "/pilih-kelas/VII" in student_page.url, (
            f"Expected /pilih-kelas/VII URL, got {student_page.url}"
        )
        assert_no_hero_buttons(student_page, "Step 2 Pilih Kelas (Mobile)")
        assert_mascot_animating(student_page, "prep")
        assert student_page.get_by_role("button", name="VIII A").count() == 0, (
            "Classes from other grades must NOT appear after picking Tingkat VII"
        )
        student_page.screenshot(
            path=os.path.join(SHOT_DIR, "student_class_picker_step2_mobile.png"),
            full_page=False,
        )
        student_page.get_by_role("button", name="VII A").click()
        student_page.wait_for_selector("text=Asesmen Sumatif Tengah Semester — Matematika")
        student_page.wait_for_load_state("networkidle")
        assert "/jadwal/vii-a" in student_page.url, (
            f"Expected /jadwal/vii-a URL, got {student_page.url}"
        )
        assert student_page.locator("nav[aria-label='Navigasi Portal Siswa']").count() == 0
        assert student_page.locator("a[href*='/operator']").count() == 0
        assert_no_horizontal_overflow(student_page, "Student Exam List (Mobile)")
        assert_no_hero_buttons(student_page, "Student Schedule OPEN (Mobile)")
        assert_mascot_animating(student_page, "exam")
        student_page.screenshot(
            path=os.path.join(SHOT_DIR, "student_portal_mobile.png"),
            full_page=False,
        )

        assert not leaked_responses, f"Public API leaked external URL: {leaked_responses}"
        html = student_page.content()
        assert "docs.google.com" not in html and "forms.office.com" not in html, (
            "External target URL leaked into HTML DOM!"
        )
        assert student_page.locator("button:has-text('Pengumuman')").count() == 0, (
            "Removed Pengumuman tab still rendered on Student Portal!"
        )
        print("[PASS] Mobile responsiveness, class picker, no announcements, and zero URL leak verified")

        # Verify localStorage persistence across reload
        student_page.reload(wait_until="networkidle")
        student_page.wait_for_selector("text=Kelas VII A")
        saved_id_before = student_page.evaluate(
            "() => window.localStorage.getItem('portal_selected_class_id')"
        )
        assert saved_id_before, "Saved class ID missing after reload"
        print("[PASS] Class choice persisted in localStorage across reload")

        # Verify Revised Flow: Step 1 has no Batal, Step 2 Kembali & Batal both return to Step 1, legacy #awal normalizes to Step 1
        student_page.get_by_role("button", name="Ganti Kelas").click()
        student_page.wait_for_selector("text=Pilih tingkat kelas")
        assert student_page.get_by_role("button", name="Batal").count() == 0, (
            "Step 1 must NOT show Batal button"
        )
        assert student_page.get_by_text("Jadwal Ujian", exact=True).count() == 0, (
            "Must NOT auto-redirect back to previous class schedule during selection!"
        )

        # Pick Tingkat VIII -> localStorage must remain VII A, then click Kembali -> returns to Step 1
        student_page.locator("button").filter(
            has=student_page.get_by_text("Tingkat VIII", exact=True)
        ).click()
        student_page.wait_for_selector("text=Daftar Kelas Tingkat VIII")
        assert student_page.evaluate(
            "() => window.localStorage.getItem('portal_selected_class_id')"
        ) == saved_id_before, "Picking grade must NOT modify saved class ID"
        student_page.get_by_role("button", name="Kembali").click()
        student_page.wait_for_selector("text=Pilih tingkat kelas")
        assert student_page.get_by_text("Mulai Akses Ujian").count() == 0

        # Pick Tingkat VIII -> click Batal on Step 2 -> returns directly to Step 1 (NOT landing, NOT VII A schedule)
        student_page.locator("button").filter(
            has=student_page.get_by_text("Tingkat VIII", exact=True)
        ).click()
        student_page.wait_for_selector("text=Daftar Kelas Tingkat VIII")
        student_page.get_by_role("button", name="Batal").click()
        student_page.wait_for_selector("text=Pilih tingkat kelas")
        assert student_page.get_by_text("Mulai Akses Ujian").count() == 0, (
            "Batal on Step 2 must return to Step 1, never removed landing page"
        )
        assert student_page.get_by_text("Jadwal Ujian", exact=True).count() == 0, (
            "Batal on Step 2 must NEVER auto-redirect to previous class schedule"
        )
        assert student_page.evaluate(
            "() => window.localStorage.getItem('portal_selected_class_id')"
        ) == saved_id_before, "Batal must preserve previously saved class ID"

        # Verify Browser Back from Step 2 returns to Step 1 cleanly without redirect loop
        student_page.locator("button").filter(
            has=student_page.get_by_text("Tingkat VIII", exact=True)
        ).click()
        student_page.wait_for_selector("text=Daftar Kelas Tingkat VIII")
        student_page.go_back()
        student_page.wait_for_selector("text=Pilih tingkat kelas")

        # Verify legacy removed URLs/hashes normalize cleanly to /pilih-tingkat without redirect loop
        for legacy_path in ["/#awal", "/#profil", "/profil", "/profile", "/mulai"]:
            student_page.goto(f"{BASE_URL}{legacy_path}", wait_until="networkidle")
            student_page.wait_for_selector("text=Pilih tingkat kelas")
            assert "/pilih-tingkat" in student_page.url, (
                f"Expected {legacy_path} to route to /pilih-tingkat, got {student_page.url}"
            )
            assert student_page.get_by_text("Mulai Akses Ujian").count() == 0
            assert student_page.get_by_text("Profil Kelas").count() == 0
            assert student_page.get_by_text("Jadwal Ujian", exact=True).count() == 0

        # Complete new explicit class selection: Tingkat VII -> VII A opens schedule immediately
        student_page.locator("button").filter(
            has=student_page.get_by_text("Tingkat VII", exact=True)
        ).click()
        student_page.wait_for_selector("text=Daftar Kelas Tingkat VII")
        student_page.get_by_role("button", name="VII A").click()
        student_page.wait_for_selector("text=Asesmen Sumatif Tengah Semester — Matematika")
        print("[PASS] Step 1 (no Batal), Step 2 (Kembali/Batal -> Step 1), Browser Back, #awal normalization, and state separation verified")

        # Verify "Besok" filter transitions Mascot Hero Card to Waiting/Reading context (beka-read)
        student_page.get_by_role("tab", name="Besok").click()
        assert_mascot_animating(student_page, "read")
        student_page.get_by_role("tab", name="Hari ini").click()
        assert_mascot_animating(student_page, "exam")
        print("[PASS] Context-aware Waiting (beka-read) mascot verified")

        # Verify Masuk Ujian link uses same-tab (_self) and redirect endpoint returns 302
        enter_link = student_page.locator("a:has-text('Masuk Ujian')").first
        assert enter_link.get_attribute("target") == "_self", "Redirect must use _self tab"
        href = enter_link.get_attribute("href")
        assert href and "/access" in href, f"Unexpected access href: {href}"

        redirect_check = ctx_student.request.get(f"{BASE_URL}{href}", max_redirects=0)
        assert redirect_check.status == 302, f"Expected 302 redirect, got {redirect_check.status}"
        assert "docs.google.com" in redirect_check.headers.get("location", ""), (
            "Missing expected Location header on 302"
        )
        assert "no-store" in redirect_check.headers.get("cache-control", ""), (
            "Redirect response missing Cache-Control: no-store"
        )
        print("[PASS] Same-tab redirect guard returns 302 + Location + Cache-Control: no-store")

        # 3. Real-Time SSE Propagation: Operator closes & re-opens exam -> student updates <= 5s WITHOUT reload
        ctx_op = browser.new_context(viewport={"width": 1440, "height": 900})
        op_page = ctx_op.new_page()
        op_page.on("pageerror", lambda err: page_errors.append(str(err)))

        op_page.goto(f"{BASE_URL}/operator/login", wait_until="networkidle")
        op_page.fill("#identifier", "operator")
        op_page.fill(
            "#password",
            os.environ.get("SEED_ADMIN_PASSWORD", "OperatorUjian#2026"),
        )
        op_page.click("button[type='submit']")
        op_page.wait_for_url("**/operator/dashboard")
        op_page.wait_for_load_state("networkidle")
        assert_no_horizontal_overflow(op_page, "Operator Dashboard (Desktop)")
        # Verify removed Operator menus, topbar Kontrol Ujian, and Aktivitas Terbaru
        assert op_page.locator("header").get_by_text("Kontrol Ujian").count() == 0, (
            "Topbar Kontrol Ujian button must be removed"
        )
        for removed_label in ["Pengumuman", "Activity Log", "Pengaturan", "Aktivitas Terbaru"]:
            assert op_page.get_by_text(removed_label, exact=True).count() == 0, (
                f"Removed UI item still visible: {removed_label}"
            )
        op_page.screenshot(
            path=os.path.join(SHOT_DIR, "operator_dashboard_desktop.png"),
            full_page=True,
        )

        # Navigate to Exams Manager
        op_page.goto(f"{BASE_URL}/operator/exams", wait_until="networkidle")
        assert_no_horizontal_overflow(op_page, "Operator Exams Table (Desktop)")
        assert op_page.locator("button[aria-label^='Duplikat ']").count() == 0, (
            "Duplikat action must be removed"
        )

        # Verify Create Exam form fields (no Nama Platform, no Mode Akses, side-by-side Jam Buka & Jam Tutup)
        op_page.get_by_role("button", name="Buat Jadwal Ujian").click()
        op_page.wait_for_selector("text=Buat Jadwal Ujian Baru")
        assert op_page.locator("#ex-plat").count() == 0, "Nama Platform field must be removed"
        assert op_page.locator("#ex-mode").count() == 0, "Mode Akses field must be removed"
        start_box = op_page.locator("#ex-start").bounding_box()
        end_box = op_page.locator("#ex-end").bounding_box()
        assert start_box and end_box, "Jam Buka / Jam Tutup inputs missing"
        assert abs(start_box["y"] - end_box["y"]) < 4, "Jam Buka and Jam Tutup must be on the same row"
        assert abs(start_box["width"] - end_box["width"]) < 6, "Jam Buka and Jam Tutup must have equal width"
        op_page.get_by_role("button", name="Batal").click()

        # Verify Create Exam modal inputs stay side-by-side on mobile 390px too
        op_page.set_viewport_size({"width": 390, "height": 844})
        op_page.get_by_role("button", name="Buat Jadwal Ujian").click()
        op_page.wait_for_selector("text=Buat Jadwal Ujian Baru")
        assert_no_horizontal_overflow(op_page, "Create Exam Modal (Mobile)")
        m_start = op_page.locator("#ex-start").bounding_box()
        m_end = op_page.locator("#ex-end").bounding_box()
        assert m_start and m_end and abs(m_start["y"] - m_end["y"]) < 4, (
            "Jam Buka and Jam Tutup must stay side-by-side on mobile"
        )
        op_page.get_by_role("button", name="Batal").click()
        op_page.set_viewport_size({"width": 1440, "height": 900})
        op_page.screenshot(
            path=os.path.join(SHOT_DIR, "operator_exams_desktop.png"),
            full_page=True,
        )

        # Find row for "Asesmen Sumatif Tengah Semester — Matematika" and click "Tutup Manual" -> Confirm Dialog
        math_row = op_page.locator("tr", has_text="Asesmen Sumatif Tengah Semester — Matematika")
        math_row.get_by_role("button", name="Tutup Manual", exact=True).click()
        op_page.wait_for_selector("text=Tutup Akses Ujian?")
        op_page.wait_for_selector("text=Siswa tidak dapat membuka link ujian melalui portal ini.")

        # Verify student page updates automatically within 5 seconds WITHOUT reload after confirming!
        t0 = time.monotonic()
        op_page.get_by_role("button", name="Tutup Ujian", exact=True).click()
        student_page.locator(
            "article:has-text('Asesmen Sumatif Tengah Semester — Matematika')"
        ).get_by_text("Ditutup", exact=True).wait_for(timeout=5000)
        elapsed_close = time.monotonic() - t0
        print(f"[PASS] Confirmed Tutup Manual + real-time SSE reflected on student portal in {elapsed_close:.2f}s (<= 5s)")

        # Verify server redirect endpoint now returns 403 when closed, AND Student Portal transitions to Waiting (beka-read since Bahasa Indonesia is still scheduled today)
        assert_mascot_animating(student_page, "read")
        closed_check = ctx_student.request.get(f"{BASE_URL}{href}", max_redirects=0)
        assert closed_check.status == 403, f"Expected 403 when closed, got {closed_check.status}"
        print("[PASS] Real-time transition to Waiting (beka-read) mascot verified while open exam closed")

        # Re-open back to Jadwal Otomatis via confirmation dialog
        math_row.get_by_role("button", name="Jadwal Otomatis", exact=True).click()
        op_page.wait_for_selector("text=Kembalikan ke Jadwal Otomatis?")
        t1 = time.monotonic()
        op_page.get_by_role("dialog").get_by_role("button", name="Jadwal Otomatis", exact=True).click()
        student_page.locator(
            "article:has-text('Asesmen Sumatif Tengah Semester — Matematika')"
        ).get_by_text("Dibuka", exact=True).wait_for(timeout=5000)
        elapsed_open = time.monotonic() - t1
        print(f"[PASS] Confirmed Jadwal Otomatis + SSE restore reflected on student portal in {elapsed_open:.2f}s (<= 5s)")

        # 4. Offline & Recovery Resilience on Student Portal
        ctx_student.set_offline(True)
        student_page.evaluate("window.dispatchEvent(new Event('offline'))")
        student_page.wait_for_selector("[data-testid='offline-banner']")
        disabled_btn = student_page.locator("button:has-text('Menunggu Koneksi Tersambung...')").first
        assert disabled_btn.is_disabled(), "Access button must be disabled while offline"
        print("[PASS] Offline state disables exam entry and preserves schedule")

        ctx_student.set_offline(False)
        student_page.evaluate("window.dispatchEvent(new Event('online'))")
        student_page.wait_for_selector("a:has-text('Masuk Ujian')", timeout=6000)
        print("[PASS] Online recovery restores live sync and re-enables exam entry")

        # 5. Verify all operator routes (no student Bento profile page anymore!)
        assert student_page.locator("button[aria-label='Ringkasan Kelas dan Operator']").count() == 0, (
            "Removed Profil Kelas floating nav button still rendered"
        )

        for route in [
            "/operator/calendar",
            "/operator/classes",
            "/operator/subjects",
            "/operator/analytics",
        ]:
            op_page.goto(f"{BASE_URL}{route}", wait_until="networkidle")
            assert_no_horizontal_overflow(op_page, f"Operator {route}")
            if route == "/operator/calendar":
                for dow in ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]:
                    assert op_page.get_by_text(dow, exact=True).count() >= 1, (
                        f"Missing weekday column: {dow}"
                    )
                assert op_page.get_by_role("button", name="Hari Ini").count() == 1
                # Click first exam chip/card to verify detail modal opens
                op_page.locator("button:has-text('Asesmen Sumatif Tengah Semester — Matematika')").first.click()
                op_page.wait_for_selector("text=Kelola di Jadwal Ujian")
                op_page.get_by_role("dialog").get_by_role("button", name="Tutup", exact=True).click()
                op_page.screenshot(
                    path=os.path.join(SHOT_DIR, "operator_calendar_desktop.png"),
                    full_page=True,
                )
                op_page.set_viewport_size({"width": 390, "height": 844})
                op_page.evaluate("window.scrollTo(0, 0)")
                op_page.wait_for_timeout(150)
                assert_no_horizontal_overflow(op_page, "Operator Calendar (Mobile)")
                op_page.screenshot(
                    path=os.path.join(SHOT_DIR, "operator_calendar_mobile.png"),
                    full_page=False,
                )
                op_page.set_viewport_size({"width": 1440, "height": 900})
                print("[PASS] Monthly Monday-Sunday Exam Calendar & Detail modal verified (Desktop & Mobile)")
            if route == "/operator/analytics":
                analytics_text = op_page.locator("main").inner_text()
                assert "Akses Berhasil" in analytics_text, "Missing simplified label Akses Berhasil"
                assert "Akses Ditolak" in analytics_text, "Missing simplified label Akses Ditolak"
                assert "(302)" not in analytics_text and "(403)" not in analytics_text, (
                    "HTTP codes 302/403 must not appear on Analytics UI"
                )
                assert "Data ini menunjukkan jumlah klik untuk membuka link ujian, bukan jumlah siswa yang mengikuti atau menyelesaikan ujian." in analytics_text
                op_page.set_viewport_size({"width": 390, "height": 844})
                op_page.evaluate("window.scrollTo(0, 0)")
                op_page.wait_for_timeout(150)
                assert_no_horizontal_overflow(op_page, "Operator Analytics (Mobile)")
                op_page.screenshot(
                    path=os.path.join(SHOT_DIR, "operator_analytics_mobile.png"),
                    full_page=False,
                )
                op_page.set_viewport_size({"width": 1440, "height": 900})
                print("[PASS] Simplified Analytics terminology & mobile responsiveness verified")

        # Verify removed routes redirect cleanly without 404
        for removed_route in ["/operator/announcements", "/operator/logs", "/operator/settings"]:
            op_page.goto(f"{BASE_URL}{removed_route}", wait_until="networkidle")
            assert op_page.url.rstrip("/").endswith("/operator/dashboard"), (
                f"Expected redirect to /operator/dashboard from {removed_route}, got {op_page.url}"
            )
        print("[PASS] Removed operator routes redirect cleanly to /operator/dashboard")

        # Mobile Operator Dashboard capture (390x844) + Logout verification -> /operator/login
        op_page.set_viewport_size({"width": 390, "height": 844})
        op_page.goto(f"{BASE_URL}/operator/dashboard", wait_until="networkidle")
        assert_no_horizontal_overflow(op_page, "Operator Dashboard (Mobile)")
        op_page.screenshot(
            path=os.path.join(SHOT_DIR, "operator_dashboard_mobile.png"),
            full_page=False,
        )
        op_page.set_viewport_size({"width": 1440, "height": 900})
        op_page.get_by_role("button", name="Keluar").click()
        op_page.wait_for_url("**/operator/login")
        op_page.goto(f"{BASE_URL}/operator/dashboard", wait_until="networkidle")
        assert "/operator/login" in op_page.url, (
            f"Expected post-logout protected route to redirect to /operator/login, got {op_page.url}"
        )
        print("[PASS] Operator logout redirects cleanly to /operator/login and revokes session")

        # Tablet (768x1024) + Desktop (1440x900) screenshot of student portal
        ctx_desktop = browser.new_context(viewport={"width": 768, "height": 1024})
        ds_page = ctx_desktop.new_page()
        ds_page.goto(BASE_URL, wait_until="networkidle")
        assert_no_horizontal_overflow(ds_page, "Student Class Picker (Tablet)")
        assert_no_hero_buttons(ds_page, "Step 1 Pilih Tingkat (Tablet)")
        ds_page.locator("button").filter(
            has=ds_page.get_by_text("Tingkat VII", exact=True)
        ).click()
        assert_no_horizontal_overflow(ds_page, "Student Step 2 (Tablet)")
        ds_page.get_by_role("button", name="VII A").click()
        ds_page.wait_for_selector("text=Asesmen Sumatif Tengah Semester — Matematika")
        assert_no_horizontal_overflow(ds_page, "Student Portal (Tablet)")
        ds_page.screenshot(
            path=os.path.join(SHOT_DIR, "student_portal_tablet.png"),
            full_page=True,
        )

        ds_page.set_viewport_size({"width": 1440, "height": 900})
        ds_page.wait_for_timeout(150)
        assert_no_horizontal_overflow(ds_page, "Student Portal (Desktop)")
        assert_no_hero_buttons(ds_page, "Student Schedule (Desktop)")
        assert_mascot_animating(ds_page, "exam")
        ds_page.screenshot(
            path=os.path.join(SHOT_DIR, "student_portal_desktop.png"),
            full_page=True,
        )
        # Also capture desktop Step 1 Hero Card for visual report!
        ds_page.get_by_role("button", name="Ganti Kelas").click()
        ds_page.wait_for_selector("text=Pilih tingkat kelas")
        assert ds_page.get_by_role("button", name="Batal").count() == 0, (
            "Step 1 Desktop must NOT have a Batal button"
        )
        assert_mascot_animating(ds_page, "tidy")
        ds_page.screenshot(
            path=os.path.join(SHOT_DIR, "student_class_picker_desktop.png"),
            full_page=True,
        )
        # Verify IX B has active OPEN exam right now, and Rest context (beka-rest) on empty Besok tab
        ds_page.locator("button").filter(
            has=ds_page.get_by_text("Tingkat IX", exact=True)
        ).click()
        ds_page.get_by_role("button", name="IX B").click()
        ds_page.wait_for_selector("text=UJIAN SEDANG DIBUKA")
        assert_mascot_animating(ds_page, "exam")
        ds_page.get_by_role("tab", name="Besok").click()
        ds_page.wait_for_selector("text=TIDAK ADA JADWAL UJIAN")
        assert_mascot_animating(ds_page, "rest")
        print("[PASS] Active exam on IX B and empty-schedule Rest (beka-rest) mascot verified")
        ctx_desktop.close()

        ctx_op.close()
        ctx_student.close()
        browser.close()

    assert not page_errors, f"Uncaught page errors detected: {page_errors}"
    # Filter out deliberate offline network error logs triggered during set_offline(True)
    unexpected_console = [
        e for e in console_errors if "ERR_INTERNET_DISCONNECTED" not in e and "Failed to fetch" not in e
    ]
    assert not unexpected_console, f"Unexpected console errors: {unexpected_console}"
    print("[ALL PASS] Playwright E2E, Real-Time SSE, Security & Offline checks passed!")


if __name__ == "__main__":
    main()
