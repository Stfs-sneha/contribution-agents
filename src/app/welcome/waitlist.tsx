"use client";

import { useActionState } from "react";
import { joinWaitlist } from "./actions";
import { WAITLIST_SKILLS } from "./skills";

export function Waitlist() {
  const [state, action, pending] = useActionState(joinWaitlist, {});
  return (
    <div className="welcome-form">
      <p role="status">{state.done && "You're on the waitlist. We'll email you when the app opens to more people."}</p>
      {!state.done && (
        <form action={action}>
          <div>
            <label htmlFor="waitlist-email">Email</label>
            <input id="waitlist-email" name="email" type="email" autoComplete="email" maxLength={254} required defaultValue={state.email} aria-describedby="waitlist-error waitlist-privacy" />
          </div>
          <div>
            <label htmlFor="waitlist-skill">Main skill</label>
            <select key={state.skill} id="waitlist-skill" name="skill" required defaultValue={state.skill ?? ""}>
              <option value="" disabled>Choose one</option>
              {WAITLIST_SKILLS.map((skill) => <option key={skill}>{skill}</option>)}
            </select>
          </div>
          <div hidden>
            <label htmlFor="waitlist-website">Leave this empty</label>
            <input id="waitlist-website" name="website" tabIndex={-1} autoComplete="off" />
          </div>
          <button type="submit" disabled={pending} className="welcome-button">Join the waitlist</button>
          <p id="waitlist-error" role="alert">{state.error}</p>
          <p id="waitlist-privacy" className="welcome-privacy">
            We store your email, your main skill and the date you joined, only to tell you when the app opens and to see which skills people have.
            To be removed, message the person whose LinkedIn post brought you here.
          </p>
        </form>
      )}
    </div>
  );
}
