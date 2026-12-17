import { useState, useId } from "react";
import { names, basics, extra, choices, type Fields } from "./catalog";
export function ProfileFields({
  car = false,
  initial = {},
  legacy,
}: {
  car?: boolean;
  initial?: Fields;
  legacy?: string;
}) {
  const id = useId();
  const [data, set] = useState<Fields>(initial);
  function group(labels: Record<string, string>) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Object.entries(labels).map(([key, title]) => {
          const k = key as keyof Fields;
          const list = choices(k, data.make);
          const fixed = ["fuel_type", "transmission", "vehicle_type"].includes(
            k,
          );
          const required =
            title.endsWith("*") ||
            key in basics ||
            key === "make" ||
            key === "model";
          const props = {
            name: k,
            value: data[k] ?? "",
            required,
            className: "sf-input mt-1 w-full min-w-0 p-2.5 text-sm font-normal",
            onChange: (
              event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>,
            ) =>
              set({
                ...data,
                [k]: event.target.value,
                ...(k === "make" ? { model: "" } : {}),
              }),
          };
          return (
            <label
              key={key}
              className={
                "min-w-0 text-xs font-semibold text-slate-600 " +
                (k === "address" ? "sm:col-span-2" : "")
              }
            >
              {title}
              {required && !title.endsWith("*") ? " *" : ""}
              {fixed ? (
                <select {...props}>
                  <option value="">Select</option>
                  {list.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              ) : (
                <>
                  <input
                    {...props}
                    pattern={required ? ".*\\S.*" : undefined}
                    maxLength={
                      k === "address"
                        ? 240
                        : k === "make" || k === "model"
                          ? 80
                          : 60
                    }
                    list={list ? id + k : undefined}
                    placeholder={list ? "Search or type another value" : ""}
                  />
                  {list && (
                    <datalist id={id + k}>
                      {list.map((v) => (
                        <option key={v} value={v} />
                      ))}
                    </datalist>
                  )}
                </>
              )}
            </label>
          );
        })}
      </div>
    );
  }
  return (
    <div className="col-span-full min-w-0 space-y-3">
      {car ? (
        <>
          {group({ make: "Make", model: "Model", ...basics })}
          <p className="text-xs text-slate-500">
            Missing make or model? Type it directly.
          </p>
          <details className="rounded-xl border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-blue-700">
              Additional specifications (optional)
            </summary>
            <div className="mt-3">{group(extra)}</div>
          </details>
        </>
      ) : (
        <>
          {legacy && !initial.first_name && (
            <p className="text-sm text-slate-600">
              Confirm the name on file · {legacy}
            </p>
          )}
          {group(names)}
        </>
      )}
    </div>
  );
}
