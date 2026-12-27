import Link from "next/link";
import { cn } from "cn";
import { agentInitials } from "@/domains/chat-forms/settings";
import type { Transcript } from "@/domains/chat-forms/records";

/** "Chat" beside a response that began as a chat (P3 spec 51). */
export function ChatTag() {
  return (
    <span
      data-testid="chat-tag"
      className="border-border rounded-full border px-1.5 py-px text-[11px] font-bold"
    >
      Chat
    </span>
  );
}

/** Answers | Transcript on a chat response's page. */
export function ChatTabs({
  base,
  active,
}: {
  base: string;
  active: "answers" | "transcript";
}) {
  const tab = (key: "answers" | "transcript", label: string) => (
    <Link
      href={key === "answers" ? base : `${base}?tab=transcript`}
      aria-current={active === key ? "page" : undefined}
      scroll={false}
      className={cn(
        "fc-focus -mb-px border-b-2 px-3.5 py-2 text-sm font-semibold",
        active === key
          ? "border-ink text-foreground"
          : "text-muted-foreground border-transparent",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Response views" className="border-border flex gap-1 border-b">
      {tab("answers", "Answers")}
      {tab("transcript", "Transcript")}
    </nav>
  );
}

/**
 * The chat transcript beside the values taken from it (screen chat-02):
 * each value links to the message it came from ("from message 5").
 */
export function ChatTranscript({
  transcript,
  values,
}: {
  transcript: Transcript;
  values: { questionId: string; label: string; formatted: string }[];
}) {
  const initials = agentInitials(transcript.agentName);
  const shown = values.filter((v) => v.formatted.trim() !== "");
  return (
    <div
      data-testid="chat-transcript"
      className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]"
    >
      <section
        aria-label="Transcript"
        className="border-border bg-card flex flex-col gap-2.5 rounded-lg border p-4"
      >
        {transcript.messages.length === 0 && (
          <p className="text-muted-foreground text-sm">
            This form doesn&apos;t keep transcripts, so only the values were saved.
          </p>
        )}
        {transcript.messages.map((m) =>
          m.role === "agent" ? (
            <div
              key={m.seq}
              id={`msg-${m.seq}`}
              className="flex max-w-[85%] items-end gap-2"
            >
              <span
                aria-hidden
                className="bg-foreground text-background inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
              >
                {initials}
              </span>
              <p className="border-border rounded-2xl rounded-bl-sm border px-3 py-2 text-sm whitespace-pre-wrap">
                <span className="text-muted-foreground mr-1.5 text-[11px] tabular-nums">
                  {m.seq}
                </span>
                {m.body}
              </p>
            </div>
          ) : (
            <p
              key={m.seq}
              id={`msg-${m.seq}`}
              className="bg-foreground text-background max-w-[80%] self-end rounded-2xl rounded-br-sm px-3 py-2 text-sm whitespace-pre-wrap target:ring-2 target:ring-[#E2452C]"
            >
              <span className="mr-1.5 text-[11px] tabular-nums opacity-70">{m.seq}</span>
              {m.body}
            </p>
          ),
        )}
      </section>
      <div className="flex flex-col gap-3">
        <section className="border-border bg-card rounded-lg border p-4">
          <h2 className="text-muted-foreground mb-2 text-[11px] font-bold tracking-[0.08em] uppercase">
            Values taken from the chat
          </h2>
          <dl className="flex flex-col gap-2" data-testid="chat-values">
            {shown.map((v) => {
              const seq = transcript.sources[v.questionId];
              return (
                <div key={v.questionId} className="flex flex-col text-sm">
                  <dt className="text-muted-foreground">{v.label}</dt>
                  <dd className="font-semibold break-words">{v.formatted}</dd>
                  {seq ? (
                    transcript.messages.some((m) => m.seq === seq) ? (
                      <a
                        href={`#msg-${seq}`}
                        className="text-muted-foreground w-fit text-xs underline underline-offset-2"
                      >
                        from message {seq}
                      </a>
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        from message {seq}
                      </span>
                    )
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      in the classic form
                    </span>
                  )}
                </div>
              );
            })}
          </dl>
        </section>
        <section className="border-border bg-card flex flex-col gap-1.5 rounded-lg border p-4 text-sm">
          <h2 className="text-muted-foreground text-[11px] font-bold tracking-[0.08em] uppercase">
            This chat
          </h2>
          <div className="flex">
            <span className="text-muted-foreground flex-1">form_style</span>
            <b>chat</b>
          </div>
          <div className="flex">
            <span className="text-muted-foreground flex-1">chat_credits</span>
            <b className="tabular-nums">{transcript.creditsUsed}</b>
          </div>
          <div className="flex">
            <span className="text-muted-foreground flex-1">Switched to classic</span>
            <b>{transcript.switchedToClassic ? "Yes" : "No"}</b>
          </div>
          <p className="text-muted-foreground text-xs">
            {transcript.replies} agent {transcript.replies === 1 ? "reply" : "replies"}, 1
            credit each. Taps and the Submit used no credit.
          </p>
        </section>
      </div>
    </div>
  );
}
