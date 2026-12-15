"use client";

import { useId } from "react";

/**
 * Animated 2D SVG overlays for student exam cards, ported from the
 * preview-animasi-card.html design: jagged ice frame with falling snow
 * particles for not-yet-open exams, flickering flames with rising embers
 * for exams whose time has passed, and (from
 * preview-animasi-card-tanah-frame.html) an earthen crust frame with
 * cracks, stones, and drifting soil dust for manually closed exams.
 */
export function ExamCardEffect({ variant }: { variant: "frozen" | "burned" | "earth" }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <div className="exam-card-fx" aria-hidden="true">
      <svg
        viewBox="0 0 340 270"
        preserveAspectRatio="none"
        className="exam-card-effect-svg"
        focusable="false"
      >
        {variant === "frozen" ? (
          <>
            <defs>
              <linearGradient id={`${uid}-ice`} x1="0" y1="0" x2="1" y2=".9">
                <stop stopColor="#ecfbff"  />
                <stop offset=".45" stopColor="#b1def7"  />
                <stop offset="1" stopColor="#6ea9d2"  />
              </linearGradient>
            </defs>
            <rect x="3" y="3" width="334" height="264" rx="26" fill="none" stroke="#9ed5f6" strokeWidth="6" opacity=".7" />
<g fill={`url(#${uid}-ice)`} stroke="#8ec6e9" strokeWidth=".8">
<path d="M0 30Q0 0 30 0H310Q340 0 340 30L329 41 325 19 310 15 300 32 289 15 267 20 246 10 227 17 198 9 183 20 162 11 145 19 129 9 104 20 91 11 69 22 52 12 36 28 26 16 13 35 9 53Z" />
<path d="M0 30 11 42 8 63 17 81 8 101 16 124 7 141 15 169 7 188 15 211 8 230 24 249 15 259 0 242Z" />
<path d="M340 33 330 44 333 62 324 83 334 104 325 133 332 152 324 176 333 194 325 214 334 229 321 251 330 259 340 241Z" />
<path d="M0 240 16 230 24 245 38 231 54 249 78 240 98 251 123 241 147 251 165 240 189 252 211 241 236 251 260 238 280 248 301 230 315 243 330 225 340 240V270H0Z" />
</g>
<g fill="#dcf5ff" stroke="#a3cde7">
<path d="M3 240 6 205 15 195 24 220 22 258Z" /><path d="M15 260 25 232 36 220 45 243 42 270Z" /><path d="M307 268 307 233 319 211 328 235 327 268Z" /><path d="M324 257 328 216 339 205 340 248Z" />
</g>
<g fill="#8fbfe1" opacity=".9"><path d="m6 205 9-10-3 44-9 1Z" /><path d="m25 232 11-12-8 50-13-10Z" /><path d="m307 233 12-22-5 57h-7Z" /></g>
<g fill="none" stroke="#f4fcff" strokeWidth="1.6" strokeLinecap="round" className="ice-shine">
<path d="M7 30Q12 5 33 5H307Q326 5 333 28" /><path d="M9 44 8 63 17 81 8 101 16 124" /><path d="m24 245 14-14 16 18 24-9 20 11 25-10" /><path d="m310 15-10 17m-231-10-17-10m-37 192-3 27" /><path d="m319 216-5 40" />
</g>
<g fill="none" stroke="#84b8d5" strokeWidth="1.1" opacity=".6"><path d="m11 101 17 9-6 17 18 10-4 16m-8-43 11-8m290 79-18 9 5 15-13 12m8-27-12-6m-245 64 15-22 10 3m206 25-15-20-13 2m-199-228 10 22-8 15" /></g><g transform="translate(11 25)"><g className="ice-particle" style={{ animationDelay: "-1s" }} stroke="#fff" fill="none" strokeWidth="1.25" strokeLinecap="round"><path d="M-4 0H4M0-4V4M-3-3 3 3M-3 3 3-3" /></g></g><g transform="translate(325 50)"><g className="ice-particle" style={{ animationDelay: "-2.4s" }} stroke="#fff" fill="none" strokeWidth="1.25" strokeLinecap="round"><path d="M-4 0H4M0-4V4M-3-3 3 3M-3 3 3-3" /></g></g><g transform="translate(20 104)"><g className="ice-particle" style={{ animationDelay: "-0.4s" }} stroke="#fff" fill="none" strokeWidth="1.25" strokeLinecap="round"><path d="M-4 0H4M0-4V4M-3-3 3 3M-3 3 3-3" /></g></g><g transform="translate(319 22)"><g className="ice-particle" style={{ animationDelay: "-3.2s" }} stroke="#fff" fill="none" strokeWidth="1.25" strokeLinecap="round"><path d="M-4 0H4M0-4V4M-3-3 3 3M-3 3 3-3" /></g></g><g transform="translate(13 154)"><g className="ice-particle" style={{ animationDelay: "-1.9s" }} stroke="#fff" fill="none" strokeWidth="1.25" strokeLinecap="round"><path d="M-4 0H4M0-4V4M-3-3 3 3M-3 3 3-3" /></g></g>
          </>
        ) : variant === "earth" ? (
          <>
<defs>

<linearGradient id={`${uid}-soil-main`} x1="0" y1="0" x2="1" y2="1">
<stop stopColor="#d7b28b"/><stop offset=".52" stopColor="#a9784f"/><stop offset="1" stopColor="#70482f"/>
</linearGradient>
<linearGradient id={`${uid}-soil-light`} x1="0" y1="0" x2="1" y2="1">
<stop stopColor="#ead0ad"/><stop offset="1" stopColor="#b9875b"/>
</linearGradient>
<linearGradient id={`${uid}-soil-dark`} x1="0" y1="0" x2="1" y2="1">
<stop stopColor="#9a6a45"/><stop offset="1" stopColor="#573a2a"/>
</linearGradient>
</defs>


<rect x="3" y="3" width="334" height="264" rx="25" fill="none" stroke="#a87950" strokeWidth="5" opacity=".45"/>

<path d="M0 31Q0 0 30 0H310Q340 0 340 30L330 39 324 20 310 15 300 31 287 15 268 20 246 10 226 18 200 9 182 20 161 11 145 19 127 9 105 20 90 11 69 22 51 12 35 27 25 16 13 35 8 53Z" fill={`url(#${uid}-soil-main)`} stroke="#875a3a" strokeWidth="1"/>
<path d="M8 29Q17 8 36 8L55 17 72 12 92 20 111 12 130 21 148 13 164 22 184 13 204 21 225 13 246 19 266 14 286 23 305 12 326 28" fill="none" stroke="#efd5b3" strokeWidth="3" strokeLinecap="round" className="soil-shine"/>

<path d="M0 30 11 42 8 63 17 81 8 101 16 124 7 141 15 169 7 188 15 211 8 230 24 249 15 259 0 242Z" fill={`url(#${uid}-soil-main)`} stroke="#875a3a" strokeWidth="1"/>
<path d="M9 48 16 65 10 84 18 103 11 125 17 146 11 166 19 188 12 207 20 231" fill="none" stroke="#e3c19b" strokeWidth="2" opacity=".85"/>

<path d="M340 33 330 44 333 62 324 83 334 104 325 133 332 152 324 176 333 194 325 214 334 229 321 251 330 259 340 241Z" fill={`url(#${uid}-soil-main)`} stroke="#875a3a" strokeWidth="1"/>
<path d="M331 48 324 66 331 86 323 105 330 128 325 150 331 170 324 192 331 213 324 235" fill="none" stroke="#e3c19b" strokeWidth="2" opacity=".8"/>

<path d="M0 240 16 230 24 245 38 231 54 249 78 240 98 251 123 241 147 251 165 240 189 252 211 241 236 251 260 238 280 248 301 230 315 243 330 225 340 240V270H0Z" fill={`url(#${uid}-soil-dark)`} stroke="#68452f" strokeWidth="1"/>
<path d="M13 248 31 239 48 254 68 245 91 257 112 247 135 257 158 247 180 258 203 247 226 257 249 245 271 255 293 241 315 250 331 237" fill="none" stroke="#d6ad82" strokeWidth="2" opacity=".85"/>

<g fill={`url(#${uid}-soil-light)`} stroke="#805436" strokeWidth="1">
<path d="M3 240 6 205 15 195 24 220 22 258Z"/>
<path d="M15 260 25 232 36 220 45 243 42 270Z"/>
<path d="M307 268 307 233 319 211 328 235 327 268Z"/>
<path d="M324 257 328 216 339 205 340 248Z"/>
<path d="M17 9 31 3 43 11 38 25 22 26Z"/>
<path d="M286 8 302 3 316 12 309 25 292 22Z"/>
</g>
<g fill="#6d482f" opacity=".82">
<path d="m5 207 10-12-3 44-9 1Z"/><path d="m25 232 11-12-8 50-13-10Z"/>
<path d="m307 233 12-22-5 57h-7Z"/><path d="m324 217 13-12 3 43-12 9Z"/>
<path d="m25 14 9-8 7 5-5 13Z"/><path d="m294 12 9-7 8 8-7 9Z"/>
</g>

<g fill="none" stroke="#563a29" strokeWidth="1.5" strokeLinecap="round" className="soil-crack">
<path d="m15 55 8 8-4 11 9 7m-14 18 8 7-4 12"/>
<path d="m325 58-8 9 5 10-9 8m13 19-8 8 5 12"/>
<path d="m43 245 8-7 9 9m20-4 8-7 9 8m155 2 9-8 8 9m18-5 8-7 8 7"/>
<path d="m62 17 7 6-4 7m207-12-7 8 5 7"/>
</g>

<g fill="#62432f" stroke="#d4ad83" strokeWidth=".8">
<ellipse cx="17" cy="177" rx="5" ry="3"/><ellipse cx="325" cy="183" rx="5" ry="3"/>
<path d="m12 128 5-5 6 3-2 7-7 1Z"/><path d="m316 143 6-6 6 4-2 7-8 1Z"/>
<ellipse cx="63" cy="247" rx="5" ry="3"/><ellipse cx="280" cy="247" rx="6" ry="3"/>
</g>

<g fill="#e8c9a4">
<circle className="soil-dust" style={{ animationDelay: "-1s" }} cx="12" cy="30" r="2"/>
<circle className="soil-dust d2" cx="326" cy="50" r="2.2"/>
<circle className="soil-dust d3" cx="19" cy="151" r="1.8"/>
<circle className="soil-dust d4" cx="318" cy="196" r="2"/>
<circle className="soil-dust d2" cx="43" cy="250" r="1.8"/>
</g>
          </>
        ) : (
          <>
            <defs>
              <linearGradient id={`${uid}-fire`} x1="0" y1="1" x2="0" y2="0">
                <stop stopColor="#dc4a26"  />
                <stop offset=".45" stopColor="#ff7830"  />
                <stop offset="1" stopColor="#ffc34d"  />
              </linearGradient>
            </defs>
            <rect x="4" y="4" width="332" height="262" rx="25" fill="none" stroke="#9b4e2d" opacity=".4" strokeWidth="5" />
<path d="M2 210 8 219 4 230 14 240 21 239 28 250 45 245 58 257 78 249 97 258 121 252 147 259 171 251 195 260 218 251 234 256 257 247 273 251 289 240 301 244 315 230 324 233 338 214V270H0Z" fill="#63362b" opacity=".8" />
<path className="fire-heat" d="M2 210 8 219 4 230 14 240 21 239 28 250 45 245 58 257 78 249 97 258 121 252 147 259 171 251 195 260 218 251 234 256 257 247 273 251 289 240 301 244 315 230 324 233 338 214" fill="none" stroke="#f97530" strokeWidth="2.7" />
<g className="fire-flame"><path d="M0 270V193Q12 209 6 221 20 216 15 201 33 221 19 237 34 233 30 219 49 239 35 252 55 241 52 230 67 248 63 257 83 253 79 241 97 255 93 270Z" fill="#d64b29" />
<path d="M0 270V221Q8 233 14 224 19 245 24 239 28 233 28 229 38 247 35 253 49 252 48 245 61 259 74 270Z" fill={`url(#${uid}-fire)`} /><path d="M0 270q9-10 9-19 7 13 12 10 5-5 4-12 12 15 23 21Z" fill="#ffe6a0" /></g>
<g className="fire-flame fire-f2"><path d="M244 270q16-11 14-27 17 8 16 15 13-13 8-25 18 10 15 20 14-7 10-23-3-12 7-23 2 15 8 16 9-12 7-24-3-9 9-28 2 18 2 30v69Z" fill="#d94d29" />
<path d="M268 270q15-13 18-25 9 5 10 13 12-11 15-17 4-7 1-17 13 8 13 23 12-13 12-35l3 19v39Z" fill={`url(#${uid}-fire)`} /><path d="M302 270q16-10 15-21 5 10 10 6 7-9 7-25 6 15 6 40Z" fill="#ffe6a0" /></g>
<g className="fire-flame fire-f3"><path d="M51 270q22-8 26-24 4 14 11 17 16-12 15-20 17 7 17 19 13-3 22-13 13 9 13 17 21-14 19-24 17 6 22 22 18-5 25-18 4 15 14 15 13-7 15-18 18 16 32 27Z" fill="#f68a31" /><path d="M85 270 104 255 122 270 144 261 157 270 177 255 194 268 221 258 238 270Z" fill="#ffd66e" /></g>
<path d="M0 267 32 263 58 268 84 264 115 270 144 264 165 268 191 264 215 269 241 263 267 268 296 263 340 266V270H0Z" fill="#914128" /><g transform="translate(8 260)"><circle className="fire-ember" style={{ animationDelay: "-0.2s" }} r="1.8" fill="#ffbc49" /></g><g transform="translate(20 253)"><circle className="fire-ember" style={{ animationDelay: "-1.1s" }} r="1.8" fill="#ffbc49" /></g><g transform="translate(34 258)"><circle className="fire-ember" style={{ animationDelay: "-0.6s" }} r="1.8" fill="#ffbc49" /></g><g transform="translate(313 260)"><circle className="fire-ember" style={{ animationDelay: "-1.2s" }} r="1.8" fill="#ffbc49" /></g><g transform="translate(325 245)"><circle className="fire-ember" style={{ animationDelay: "-0.4s" }} r="1.8" fill="#ffbc49" /></g><g transform="translate(334 263)"><circle className="fire-ember" style={{ animationDelay: "-1.5s" }} r="1.8" fill="#ffbc49" /></g>
          </>
        )}
      </svg>
    </div>
  );
}
