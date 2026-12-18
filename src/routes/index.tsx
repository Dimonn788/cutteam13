import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import markup from "../lib/site-markup.html?raw";
import { initializeSite } from "../lib/site-behavior.js";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CutTeam13 — превью и монтаж видео" },
      {
        name: "description",
        content:
          "CutTeam13 — креативная студия превью и монтажа видео для YouTube, TikTok и Reels. Понятный прайс, согласованные сроки, правки включены.",
      },
      { property: "og:title", content: "CutTeam13 — превью и монтаж видео" },
      { property: "og:description", content: "Превью от 150 ₽, монтаж от 200 ₽, правки включены." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem("cutteam13-theme");
    } catch {
      /* Storage can be unavailable. */
    }
    document.documentElement.dataset["theme"] =
      stored === "dark" || stored === "light"
        ? stored
        : window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark";
    return initializeSite();
  }, []);
  // Only trusted, inspected source markup is rendered here; visitor input is never HTML.
  return <div id="top" dangerouslySetInnerHTML={{ __html: markup }} />;
}
