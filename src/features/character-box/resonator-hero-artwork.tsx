import Image from "next/image";
import { projection } from "@/data/lab-projection";

export function ResonatorHeroArtwork({
  assetId,
  name,
}: {
  assetId: string;
  name: string;
}) {
  const record = projection.c[assetId];
  const src = record?.art ?? record?.icon;
  if (!src) return null;
  const size = record.art ? 280 : 116;
  return (
    <div style={{ width: "100%", maxWidth: size, margin: "0 auto 16px" }}>
      <Image
        src={src}
        width={size}
        height={size}
        style={{ width: "100%", height: "auto", objectFit: "contain" }}
        alt={name}
        unoptimized
      />
    </div>
  );
}
