"use client";

import {
  BookOpen,
  Calculator,
  FlaskConical,
  Globe,
  Languages,
  ShieldCheck,
  FileText,
} from "lucide-react";

export function SubjectIcon({
  icon,
  className = "h-5 w-5",
}: {
  icon?: string | null;
  className?: string;
}) {
  switch (icon) {
    case "calculator":
      return <Calculator className={className} aria-hidden="true" />;
    case "book-open":
      return <BookOpen className={className} aria-hidden="true" />;
    case "languages":
      return <Languages className={className} aria-hidden="true" />;
    case "flask-conical":
      return <FlaskConical className={className} aria-hidden="true" />;
    case "globe":
      return <Globe className={className} aria-hidden="true" />;
    case "shield-check":
      return <ShieldCheck className={className} aria-hidden="true" />;
    default:
      return <FileText className={className} aria-hidden="true" />;
  }
}
