"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { staffApi } from "@/lib/api";
import type { Vehicle } from "@/lib/types";

export default function VehiclePhoto({
  vehicle,
  size = 44,
  className = "mr-3 inline-block",
}: {
  vehicle?: Vehicle | null;
  size?: number;
  className?: string;
}) {
  const id = vehicle?.id,
    version = vehicle?.photo_version;
  const [photo, set] = useState<{ version: string; uri: string }>();
  useEffect(() => {
    if (!id || !version) return;
    let live = true;
    staffApi
      .vehiclePhoto(id)
      .then((uri) => {
        if (live) set({ version, uri });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [id, version]);
  return photo && version === photo.version ? (
    <Image
      unoptimized
      className={`${className} rounded-xl object-cover align-middle`}
      src={photo.uri}
      width={size}
      height={size}
      style={{ height: size, width: size }}
      alt="Customer vehicle"
    />
  ) : (
    <svg
      className={`${className} rounded-xl bg-blue-50 p-2 text-blue-700`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden="true"
    >
      <path d="M3 17v-6l3-7h12l3 7v6H3zm0-7h18M5 17v3m14-3v3M6 14h3m6 0h3" />
    </svg>
  );
}
