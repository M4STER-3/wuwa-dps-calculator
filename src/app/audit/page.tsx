import { Suspense } from "react";
import { AuditPage } from "@/features/lab/audit";
import s from "@/features/lab/lab.module.css";

export const metadata = { title: "Audit des DPS · WUWA LAB" };
export default function ReportPage() {
  return (
    <div className={s.page}>
      <Suspense fallback={<p role="status">Chargement des rotations…</p>}>
        <AuditPage />
      </Suspense>
    </div>
  );
}
