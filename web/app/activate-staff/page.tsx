"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import api from "@/lib/api";
import { getErrorMessage } from "@/lib/types";
export default function Activate() {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [role, done] = useState(""),
    [show, toggle] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      f = new FormData(form),
      password = String(f.get("password"));
    if (password !== f.get("repeat")) return fail("Passwords must match.");
    setBusy(true);
    fail("");
    try {
      const { data } = await api.post("/auth/activate-staff", {
        email: String(f.get("email")).trim(),
        code: String(f.get("code")).replace(/\s/g, ""),
        password,
      });
      form.reset();
      done(data.role);
    } catch (e) {
      fail(getErrorMessage(e, "Could not activate your account. Try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-100 px-4 py-8">
      <section className="sf-card p-6 sm:p-9 w-full max-w-md">
        <div className="font-bold text-blue-700">
          ShopFlow <span className="text-slate-400">/</span> Staff
        </div>
        <h1 className="my-3 font-bold tracking-tight text-2xl">
          {role ? "Your account is active" : "Activate staff account"}
        </h1>
        {role ? (
          <p role="status">
            {role === "mechanic"
              ? "Open the ShopFlow mobile app and sign in with your new password."
              : "Sign in with your email and new password to open your workspace."}
          </p>
        ) : (
          <>
            <p className="text-slate-600 text-sm">
              Enter the code from your latest invitation. Codes expire after 30
              minutes.
            </p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              {[
                "Email address",
                "Invitation code",
                "New password",
                "Confirm password",
              ].map((label, i) => (
                <label key={label} className="block text-sm font-bold">
                  {label}
                  <input
                    className="sf-input block w-full mt-1 p-3 font-normal"
                    name={["email", "code", "password", "repeat"][i]}
                    required
                    type={
                      i === 0 ? "email" : i < 2 || show ? "text" : "password"
                    }
                    autoComplete={
                      i === 0
                        ? "email"
                        : i === 1
                          ? "one-time-code"
                          : "new-password"
                    }
                    minLength={i > 1 ? 8 : undefined}
                    maxLength={i > 1 ? 72 : undefined}
                    placeholder={
                      i === 1
                        ? "16-character code"
                        : i === 2
                          ? "At least 8 characters"
                          : ""
                    }
                  />
                </label>
              ))}
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={show}
                  onChange={(e) => toggle(e.target.checked)}
                />
                Show passwords
              </label>
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              <button
                className="sf-primary w-full p-3 rounded-xl font-bold"
                disabled={busy}
              >
                {busy ? "Activating…" : "Activate account"}
              </button>
            </form>
          </>
        )}
        <Link
          className="block text-center mt-6 text-blue-700 text-sm font-bold"
          href="/login"
        >
          Return to web sign-in
        </Link>
      </section>
    </main>
  );
}
