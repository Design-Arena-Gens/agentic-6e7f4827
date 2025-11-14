"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Role = "user" | "assistant" | "system";

interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  status?: "thinking" | "done" | "error";
  meta?: {
    title?: string;
    icon?: string;
  };
}

interface ToolResult {
  title: string;
  content: string;
  icon: string;
}

interface RecognitionInstance {
  start: () => void;
  stop: () => void;
  abort: () => void;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart?: () => void;
  onend?: () => void;
  onerror?: (event: Event) => void;
  onresult?: (event: unknown) => void;
}

type RecognitionConstructor = new () => RecognitionInstance;

declare global {
  interface Window {
    webkitSpeechRecognition?: RecognitionConstructor;
    SpeechRecognition?: RecognitionConstructor;
  }
}

const defaultWelcome = `Hello, I'm your Jarvis-tier copilot. Ask me to orchestrate plans, pull live intel, or brief you on anything.`;

const quickPrompts = [
  "Summarize the latest AI breakthroughs from this week.",
  "Give me a 3-step plan to learn Rust in 30 days.",
  "What's the weather and outfit I should pick for Berlin tomorrow?",
  "Create a status update for my product team about our launch readiness.",
];

const capabilityCards = [
  {
    title: "Autonomous Planning",
    description: "Breaks complex requests into actionable steps with reasoning.",
    icon: "🧠",
  },
  {
    title: "Live Intelligence",
    description: "Can pull weather, news, and knowledge in real-time when needed.",
    icon: "🌐",
  },
  {
    title: "Voice Ready",
    description: "Full duplex voice capture and spoken responses when supported.",
    icon: "🎙️",
  },
  {
    title: "Contextual Memory",
    description: "Keeps conversation context to tailor strategic recommendations.",
    icon: "🗂️",
  },
];

export default function Home() {
  const generateId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: generateId(),
      role: "assistant",
      content: defaultWelcome,
      createdAt: Date.now(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [listening, setListening] = useState(false);
  const [toolResult, setToolResult] = useState<ToolResult | null>(null);
  const recognitionRef = useRef<RecognitionInstance | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const speechSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    return (
      "webkitSpeechRecognition" in window ||
      "SpeechRecognition" in window
    );
  }, []);

  const speak = (text: string) => {
    if (typeof window === "undefined") return;
    if (!("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.pitch = 1.08;
    utterance.volume = 0.95;
    utterance.voice =
      window.speechSynthesis
        .getVoices()
        .find((voice) => voice.name.toLowerCase().includes("jarvis")) ??
      window.speechSynthesis.getVoices().find((voice) => voice.name.includes("Nova")) ??
      null;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    if (!speechSupported || recognitionRef.current) return;
    const SpeechRecognitionCtor =
      window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;
    const recognizer = new SpeechRecognitionCtor() as RecognitionInstance;
    recognizer.continuous = false;
    recognizer.lang = "en-US";
    recognizer.interimResults = true;

    recognizer.onstart = () => setListening(true);
    recognizer.onend = () => setListening(false);
    recognizer.onerror = () => setListening(false);
    recognizer.onresult = (event: unknown) => {
      const speechEvent = event as {
        results: ArrayLike<{ 0: { transcript: string } }>;
      };
      if (!speechEvent?.results) return;
      const transcript = Array.from(speechEvent.results)
        .map((result) => result[0].transcript)
        .join(" ");
      setInput(transcript.trim());
    };

    recognitionRef.current = recognizer;
  }, [speechSupported]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isThinking]);

  useEffect(() => {
    if (!autoSpeak) return;
    const latest = [...messages].reverse().find((m) => m.role === "assistant");
    if (!latest) return;
    speak(latest.content);
  }, [messages, autoSpeak]);

  const sendMessage = async (value?: string, viaQuickPrompt = false) => {
    const content = (value ?? input).trim();
    if (!content) return;
    const userMessage: ChatMessage = {
      id: generateId(),
      role: "user",
      content,
      createdAt: Date.now(),
    };

    const newMessages = viaQuickPrompt
      ? [
          ...messages,
          {
            ...userMessage,
            content: `(${content})`,
          },
        ]
      : [...messages, userMessage];
    setMessages(newMessages);
    setInput("");
    setIsThinking(true);
    setToolResult(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessages
            .filter((m) => m.role !== "system")
            .map(({ role, content }) => ({ role, content })),
        }),
      });

      if (!response.ok) {
        throw new Error("Assistant unavailable");
      }

      const payload = (await response.json()) as {
        message: { role: Role; content: string };
        tool?: ToolResult | null;
      };

      if (payload.tool) {
        setToolResult(payload.tool);
      }

      const assistantMessage: ChatMessage = {
        id: generateId(),
        role: payload.message.role,
        content: payload.message.content,
        createdAt: Date.now(),
        status: "done",
        meta: payload.tool
          ? {
              title: payload.tool.title,
              icon: payload.tool.icon,
            }
          : undefined,
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error) {
      console.error("Jarvis UI fetch error", error);
      const assistantMessage: ChatMessage = {
        id: generateId(),
        role: "assistant",
        content:
          "Jarvis back-end encountered turbulence while reaching out to HQ. Try again in a moment or verify the OPENAI_API_KEY on Vercel.",
        createdAt: Date.now(),
        status: "error",
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleVoiceCapture = () => {
    if (!speechSupported || !recognitionRef.current) return;
    if (listening) {
      recognitionRef.current.stop();
      return;
    }
    recognitionRef.current.start();
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage();
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden">
      <div className="pointer-events-none absolute inset-0 opacity-30">
        <div className="absolute -top-48 left-1/3 h-96 w-96 rounded-full bg-cyan-500/25 blur-3xl" />
        <div className="absolute top-1/3 -left-32 h-96 w-96 rounded-full bg-fuchsia-500/20 blur-3xl" />
      </div>

      <main className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col gap-8 px-4 pb-20 pt-16 sm:px-6 lg:px-10">
        <header className="flex flex-col gap-3">
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-cyan-500/40 bg-cyan-500/10 px-4 py-1 text-xs font-semibold uppercase tracking-[0.25em] text-cyan-200">
            Jarvis Mode
          </div>
          <h1 className="text-4xl font-semibold leading-tight text-slate-100 sm:text-5xl">
            Command your personal intelligence agent.
          </h1>
          <p className="max-w-2xl text-lg text-slate-300/90">
            Drop missions, get tactical plans, spin up content, or ask for live
            intel. Jarvis coordinates tools, knowledge, and voice into one
            autonomous operator.
          </p>
        </header>

        <section className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="jarvis-grid glass relative flex min-h-[540px] flex-col overflow-hidden rounded-3xl p-6 shadow-lg">
            <div className="flex justify-between gap-4 border-b border-slate-700/40 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-100">
                  Realtime Feed
                </h2>
                <p className="text-sm text-slate-400">
                  Voice {speechSupported ? "online" : "offline"} · Memory
                  stabilized · Tools armed
                </p>
              </div>
              <button
                className={`hidden rounded-full px-4 py-2 text-sm font-medium transition sm:inline-flex ${
                  autoSpeak ? "bg-cyan-500/20 text-cyan-200" : "bg-slate-800 text-slate-300"
                }`}
                onClick={() => setAutoSpeak((prev) => !prev)}
              >
                {autoSpeak ? "Voice: Auto" : "Voice: Manual"}
              </button>
            </div>

            <div className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto pr-2">
              {messages.map((message) => (
                <article
                  key={message.id}
                  className={`group relative w-full rounded-2xl border border-transparent px-4 py-3 transition ${
                    message.role === "assistant"
                      ? "bg-slate-900/60 border-slate-700/40"
                      : "bg-slate-800/60 border-slate-600/40 ml-auto"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-slate-400">
                    <span>
                      {message.role === "assistant" ? "Jarvis" : "Commander"}
                    </span>
                    <span className="text-slate-500">
                      {new Date(message.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {message.status === "error" && (
                      <span className="text-red-400">link lost</span>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-base leading-relaxed text-slate-100">
                    {message.content}
                  </p>
                  {message.meta && (
                    <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs text-cyan-100/90">
                      <span>{message.meta.icon}</span>
                      <span>{message.meta.title}</span>
                    </div>
                  )}
                </article>
              ))}

              {isThinking && (
                <article className="w-full max-w-sm rounded-2xl border border-slate-700/40 bg-slate-900/60 px-4 py-3 text-slate-200">
                  <div className="flex items-center gap-3">
                    <div className="h-3 w-3 animate-ping rounded-full bg-cyan-400" />
                    <span className="text-sm tracking-[0.2em] uppercase text-slate-400">
                      Jarvis: Reasoning
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-slate-300/90">
                    triangulating data streams...
                  </p>
                </article>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={handleSubmit}
              className="mt-6 flex flex-col gap-3 rounded-2xl border border-slate-700/40 bg-slate-900/70 p-3 sm:flex-row"
            >
              <div className="relative flex-1">
                <textarea
                  rows={1}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Deploy a plan or ask for intel..."
                  className="h-14 w-full resize-none rounded-xl border border-slate-600/50 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/30"
                />
                {speechSupported && (
                  <button
                    type="button"
                    onClick={handleVoiceCapture}
                    className={`absolute bottom-2 right-2 flex h-10 w-10 items-center justify-center rounded-xl transition ${
                      listening ? "voice-pulse animate-pulse" : "bg-slate-800/80"
                    }`}
                  >
                    <span className="text-xl">{listening ? "🔴" : "🎙️"}</span>
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="flex h-12 min-w-[120px] items-center justify-center rounded-xl bg-cyan-500/80 px-4 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400/80 disabled:cursor-not-allowed disabled:bg-slate-700/60 disabled:text-slate-400"
                disabled={isThinking}
              >
                {isThinking ? "Coordinating..." : "Deploy"}
              </button>
            </form>

            <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-400">
              <button
                type="button"
                onClick={() => setAutoSpeak((prev) => !prev)}
                className="rounded-full border border-slate-600/40 px-3 py-1 transition hover:border-cyan-400/70 hover:text-cyan-200"
              >
                {autoSpeak ? "🔊 Auto voice enabled" : "🔈 Tap to auto-speak"}
              </button>
              <span className="rounded-full border border-slate-600/40 px-3 py-1">
                Context depth: {messages.length}
              </span>
            </div>
          </div>

          <aside className="flex flex-col gap-6">
            <div className="glass jarvis-grid neon-border rounded-3xl p-6">
              <h3 className="text-sm font-semibold uppercase tracking-[0.3em] text-slate-300">
                Quick Commands
              </h3>
              <div className="mt-4 flex flex-col gap-3">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => sendMessage(prompt, true)}
                    className="rounded-2xl border border-slate-700/40 bg-slate-900/70 px-4 py-3 text-left text-sm text-slate-200 transition hover:border-cyan-400/60 hover:bg-slate-900/90"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            <div className="glass rounded-3xl border border-slate-700/30 p-6">
              <h3 className="text-sm font-semibold uppercase tracking-[0.3em] text-slate-300">
                Capabilities
              </h3>
              <ul className="mt-4 space-y-4 text-sm text-slate-300">
                {capabilityCards.map((capability) => (
                  <li
                    key={capability.title}
                    className="rounded-2xl border border-slate-700/40 bg-slate-900/70 px-4 py-3"
                  >
                    <div className="flex items-center gap-2 text-cyan-200">
                      <span>{capability.icon}</span>
                      <span className="font-semibold text-slate-100">
                        {capability.title}
                      </span>
                    </div>
                    <p className="mt-2 text-slate-400">{capability.description}</p>
                  </li>
                ))}
              </ul>
            </div>

            {toolResult && (
              <div className="glass rounded-3xl border border-cyan-500/40 p-6">
                <div className="flex items-center gap-2 text-cyan-200">
                  <span>{toolResult.icon}</span>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.3em] text-slate-300">
                    {toolResult.title}
                  </h3>
                </div>
                <p className="mt-3 text-sm text-slate-200 whitespace-pre-wrap">
                  {toolResult.content}
                </p>
              </div>
            )}
          </aside>
        </section>
      </main>
    </div>
  );
}
