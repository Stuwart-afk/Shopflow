"use client";
import { staffApi } from "@/lib/api";
import Image from "next/image";
import { useRef, useState } from "react";
export default function InspectionPhotos({
  photos = [],
}: {
  photos?: { uri: string }[];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [src, set] = useState("");
  if (!photos.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {photos.map(({ uri }, i) => (
        <button
          key={i}
          type="button"
          onClick={() => {
            set(uri);
            ref.current?.showModal();
          }}
        >
          <Image
            unoptimized
            src={uri}
            alt={"Evidence " + (i + 1)}
            width={80}
            height={64}
            className="h-16 w-20 rounded-lg object-cover"
          />
        </button>
      ))}
      <dialog
        ref={ref}
        aria-label="Inspection evidence"
        className="m-auto max-h-[94dvh] max-w-[95vw] rounded-xl p-3 backdrop:bg-slate-950/70"
      >
        <button
          type="button"
          className="mb-2 p-2 font-bold"
          onClick={() => ref.current?.close()}
        >
          Close photo
        </button>
        {src && (
          <Image
            unoptimized
            alt="Inspection evidence"
            src={src}
            width={1000}
            height={900}
            className="max-h-[78dvh] w-auto object-contain"
          />
        )}
      </dialog>
    </div>
  );
}

export function QcEvidence({ job, id }: { job: string; id: string }) {
  const [photos, set] = useState<{ uri: string }[]>(),
    [failed, fail] = useState(false);
  return photos ? (
    <InspectionPhotos photos={photos} />
  ) : (
    <button
      className="py-2 font-semibold text-blue-700"
      onClick={() =>
        staffApi
          .qcPhotos(job, id)
          .then(set)
          .catch(() => fail(true))
      }
    >
      {failed ? "Retry photos" : "View failure photos"}
    </button>
  );
}
