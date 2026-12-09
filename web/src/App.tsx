import { useEffect, useState } from "react";
import { ChatTab } from "./chat/ChatTab.tsx";
import { LibraryTab } from "./library/LibraryTab.tsx";

type Tab = "library" | "chat";
const tabFromHash = (): Tab => (location.hash.startsWith("#chat") ? "chat" : "library");

export function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app">
      <header className="top">
        <h1>Reading log</h1>
        <nav className="tabs">
          <a href="#library" className={tab === "library" ? "on" : ""}>Library</a>
          <a href="#chat" className={tab === "chat" ? "on" : ""}>Chat</a>
        </nav>
      </header>
      {/* Both stay mounted so switching tabs keeps the chat and the open book. */}
      <div className="tab-body" hidden={tab !== "library"}><LibraryTab /></div>
      <div className="tab-body" hidden={tab !== "chat"}><ChatTab active={tab === "chat"} /></div>
    </div>
  );
}
