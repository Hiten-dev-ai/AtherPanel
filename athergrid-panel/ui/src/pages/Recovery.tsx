import { useState, type FormEvent } from "react";
import { mutate } from "../api";
import { Button, ErrorBox, Field } from "../ui";
export default function Recovery({
  reset,
  back,
}: {
  reset: boolean;
  back: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    if (reset && v.password !== v.confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await mutate<{ message: string }>(
        `/api/v2/auth/${reset ? "reset-password" : "forgot-password"}`,
        reset
          ? {
              password: v.password,
              token: new URLSearchParams(location.hash.split("?")[1]).get(
                "token",
              ),
            }
          : { email: v.email },
      );
      setMessage(r.message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-card">
        <img src="/icons/athergrid.svg" width="52" height="52" alt="" />
        <h1>{reset ? "Choose a new password" : "Reset your password"}</h1>
        <p className="muted">
          {reset
            ? "Your reset link is valid for 15 minutes."
            : "Enter the email address saved in your panel profile."}
        </p>
        {message ? (
          <p className="notice">{message}</p>
        ) : (
          <form onSubmit={submit}>
            {reset ? (
              <>
                <Field label="New password">
                  <input
                    type="password"
                    name="password"
                    minLength={12}
                    maxLength={200}
                    autoComplete="new-password"
                    required
                  />
                </Field>
                <Field label="Confirm password">
                  <input
                    type="password"
                    name="confirm"
                    minLength={12}
                    maxLength={200}
                    autoComplete="new-password"
                    required
                  />
                </Field>
              </>
            ) : (
              <Field label="Email address">
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                />
              </Field>
            )}
            <ErrorBox error={error} />
            <Button type="submit" kind="primary" busy={busy}>
              {reset ? "Reset password" : "Send reset link"}
            </Button>
          </form>
        )}
        <Button kind="quiet" onClick={back}>
          Back to sign in
        </Button>
      </section>
    </main>
  );
}
