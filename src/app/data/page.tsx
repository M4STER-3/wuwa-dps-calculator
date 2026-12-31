import { Suspense } from "react";
import { Catalogue } from "@/features/guide/catalogue";
import s from "@/features/lab/lab.module.css";

export const metadata = { title: "Catalogue · WUWA LAB" };
export default function DataPage() {
  return (
    <div className={s.page}>
      <Suspense fallback={<p role="status">Chargement du catalogue…</p>}>
        <Catalogue />
      </Suspense>
    </div>
  );
}
