import Image from "next/image";
import { type GuideItem, iconPath } from "./model";
import g from "./guide.module.css";
export function GuideIcon({ item }: { item: GuideItem }) {
  const icon = iconPath(item.icon);
  return (
    <span
      className={g.icon}
      data-element={
        "element" in item ? item.element : "bonuses" in item ? "set" : "item"
      }
    >
      {icon && <Image src={icon} width={72} height={72} unoptimized alt="" />}
    </span>
  );
}
