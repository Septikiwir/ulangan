import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    // Aturan React Compiler baru (eslint-config-next 16) menandai pola lama
    // yang sudah berjalan (setState di awal effect pemuatan data, update ref
    // callback). Diturunkan ke warning agar terlihat dan ditinjau bertahap,
    // bukan memblokir CI; bukan untuk kode baru.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "drizzle/**",
      "public/**",
      "coverage/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
