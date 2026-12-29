import type { Metadata } from "next";
import { Familjen_Grotesk } from "next/font/google";
import Link from "next/link";
import { Mark, Story } from "./story";
import { Waitlist } from "./waitlist";
import "./welcome.css";

const grotesk = Familjen_Grotesk({ subsets: ["latin"] });

const title = "Contribution Agents: open-source projects for GSoC 2027";
const description = "Agents that match open-source organizations to your skills, read their AI rules and follow their maintainers.";

// The card that LinkedIn and others show for a shared link. The picture is opengraph-image.png in this folder.
export const metadata: Metadata = {
  metadataBase: new URL("https://contribution-agents.vercel.app"),
  title: { absolute: title },
  description,
  openGraph: { title, description, url: "/", siteName: "Contribution Agents", type: "website" },
};

/** What signed-out visitors see at "/". src/proxy.ts sends them here. */
export default function WelcomePage() {
  return (
    <div className={`welcome ${grotesk.className}`}>
      <header className="welcome-bar">
        <span className="flex items-center gap-2.5 font-medium"><Mark />Contribution Agents</span>
        <a href="#waitlist" className="welcome-button">Join the waitlist</a>
      </header>
      <main>
        <Story />
        <section className="welcome-close">
          <h2>The agents never post, comment or apply for you</h2>
          <div className="welcome-close-foot">
            <p>They do the reading. You choose the project, write the code and talk to the maintainers yourself.</p>
            <p>This is an early version with one user. Join the waitlist to hear when it opens to more people.</p>
          </div>
          <div id="waitlist"><Waitlist /></div>
          <footer>
            <span className="flex items-center gap-2.5 font-medium"><Mark />Contribution Agents</span>
            <span>Independent project, not run by Google. Organization data from the public GSoC 2026 list.</span>
            <Link href="/login">Sign in</Link>
          </footer>
        </section>
      </main>
    </div>
  );
}
