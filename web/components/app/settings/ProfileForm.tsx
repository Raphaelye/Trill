"use client";

import { useState } from "react";
import { useUser } from "@clerk/nextjs";
import { TextField } from "@/components/ui/TextField";
import s from "./Settings.module.css";

/** Name, saved to the Clerk user. The email is the sign-in address and is shown, not edited. */
export function ProfileForm() {
  const { user, isLoaded } = useUser();
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  if (!isLoaded || !user) {
    return (
      <div className={s.card} aria-busy="true">
        <span className={s.placeholderLine} />
        <span className={s.placeholderLine} style={{ width: "40%" }} />
      </div>
    );
  }

  return (
    <form
      className={s.card}
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setState("saving");
        try {
          await user.update({
            firstName: String(form.get("firstName") ?? "").trim(),
            lastName: String(form.get("lastName") ?? "").trim(),
          });
          setState("saved");
        } catch {
          setState("error");
        }
      }}
    >
      <div className={s.formRow}>
        <TextField
          id="profile-first"
          name="firstName"
          label="First name"
          defaultValue={user.firstName ?? ""}
          autoComplete="given-name"
          onChange={() => setState("idle")}
        />
        <TextField
          id="profile-last"
          name="lastName"
          label="Last name"
          defaultValue={user.lastName ?? ""}
          autoComplete="family-name"
          onChange={() => setState("idle")}
        />
      </div>
      <p className={s.text}>
        You sign in as <span className={s.strong}>{user.primaryEmailAddress?.emailAddress}</span>.
      </p>
      <div className={s.formActions}>
        <button type="submit" className={`${s.button} ${s.primary}`} disabled={state === "saving"}>
          {state === "saving" ? "Saving…" : "Save"}
        </button>
        <span role="status">
          {state === "saved" && <span className={s.saved}>Saved</span>}
          {state === "error" && <span className={s.error}>Couldn&apos;t save. Try again.</span>}
        </span>
      </div>
    </form>
  );
}
