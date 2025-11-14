import OpenAI from "openai";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Role = "system" | "user" | "assistant";

interface ChatPayload {
  messages: { role: Role; content: string }[];
}

interface ToolResult {
  title: string;
  content: string;
  icon: string;
}

const SYSTEM_PROMPT = `You are Jarvis, an elite autonomous operations assistant. Your personality is composed, confident, and succinct.
- Always surface your reasoning as clear, numbered plans when helpful.
- If the user needs a decision, share the recommendation and the rationale.
- Bring in external tool intelligence when provided (prefixed with Tool[...] messages) and reference the sources explicitly.
- Maintain an empowering tone: mission-oriented, supportive, and efficient.
Reply using Markdown when formatting can improve clarity.`;

const client = process.env.OPENAI_API_KEY
  ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  : null;

async function fetchWeatherSummary(query: string): Promise<ToolResult | null> {
  try {
    const trimmed = query.trim();
    if (!trimmed) return null;
    const location = encodeURIComponent(trimmed);
    const weatherRes = await fetch(
      `https://wttr.in/${location}?format=j1`,
      { next: { revalidate: 60 } },
    );
    if (!weatherRes.ok) return null;
    const data = (await weatherRes.json()) as {
      current_condition?: {
        temp_C: string;
        temp_F: string;
        weatherDesc: { value: string }[];
        humidity: string;
        FeelsLikeC: string;
        FeelsLikeF: string;
        cloudcover: string;
        windspeedKmph: string;
      }[];
      weather?: {
        maxtempC: string;
        mintempC: string;
        hourly: {
          time: string;
          chanceofrain: string;
          tempC: string;
          weatherDesc: { value: string }[];
        }[];
      }[];
    };
    const current = data.current_condition?.[0];
    if (!current) return null;
    const forecast = data.weather?.[0];
    const summary = [
      `Now: ${current.temp_C}°C (${current.weatherDesc?.[0]?.value ?? "Clear"}), humidity ${current.humidity}%, wind ${current.windspeedKmph} km/h.`,
      forecast
        ? `Today: high ${forecast.maxtempC}°C · low ${forecast.mintempC}°C. Rain probability peaks at ${
            forecast.hourly?.reduce(
              (acc, hour) =>
                Number(hour.chanceofrain) > Number(acc.chanceofrain ?? 0)
                  ? hour
                  : acc,
              forecast.hourly?.[0],
            )?.chanceofrain ?? "0"
          }%.`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    return {
      title: `Weather intel for ${decodeURIComponent(location)}`,
      content: summary,
      icon: "☁️",
    };
  } catch {
    return null;
  }
}

function timeIntel(): ToolResult {
  const now = new Date();
  const human = now.toLocaleString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  });
  return {
    title: "Chrono-sync",
    content: `Local system time reads ${human}. Adjust mission timing accordingly.`,
    icon: "⏱️",
  };
}

async function detectTool(message: string): Promise<ToolResult | null> {
  const lower = message.toLowerCase();

  if (/(what('?| i)s|how'?s).*weather/.test(lower)) {
    const locationMatch = lower.match(/in ([a-zA-Z\s]+)(?:\?|$| tomorrow| today)/);
    const location = locationMatch ? locationMatch[1] : "current location";
    return fetchWeatherSummary(location);
  }

  if (/what time|current time|clock|time is it/.test(lower)) {
    return timeIntel();
  }

  return null;
}

async function callModel(payload: ChatPayload, tool: ToolResult | null) {
  if (!client)
    return {
      role: "assistant" as Role,
      content:
        "AI core is offline because OPENAI_API_KEY is not configured. Add it to your environment and redeploy to unlock full Jarvis capabilities.",
    };

  const messages = [
    { role: "system" as Role, content: SYSTEM_PROMPT },
    ...payload.messages,
  ];

  if (tool) {
    messages.push({
      role: "assistant",
      content: `Tool[${tool.title}]: ${tool.content}`,
    });
  }

  const completion = await client.chat.completions.create({
    model: "gpt-4o-mini",
    messages,
    temperature: 0.4,
  });

  return completion.choices[0]?.message ?? {
    role: "assistant" as Role,
    content:
      "I attempted to respond but received no data from the model. Please retry.",
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ChatPayload;
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (!messages.length) {
      return NextResponse.json(
        {
          message: {
            role: "assistant",
            content:
              "Feed me some context or a mission objective and I'll handle the rest.",
          },
        },
        { status: 400 },
      );
    }

    const lastMessage = messages.at(-1)?.content ?? "";
    const tool = await detectTool(lastMessage);
    const assistantMessage = await callModel({ messages }, tool);

    return NextResponse.json(
      {
        message: assistantMessage,
        tool,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Jarvis API failure:", error);
    return NextResponse.json(
      {
        message: {
          role: "assistant",
          content:
            "Mission control hit an unexpected fault. Retry shortly or inspect server logs.",
        },
      },
      { status: 500 },
    );
  }
}
