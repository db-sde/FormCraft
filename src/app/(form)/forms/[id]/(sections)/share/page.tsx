import { getWorkspacePlan } from "@/domains/billing";
import { workspaceLiveBase } from "@/lib/white-label/workspace-brand";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import type { Metadata } from "next";
import Link from "next/link";
import { AtSign, ExternalLink, Mail, MessageCircle, Rocket, Share2 } from "lucide-react";
import {
  getDraftForEdit,
  getFormSettings,
  getPublishedSchema,
  hasLeadCapture,
} from "@/domains/forms";
import { leadCaptureStatus } from "@/domains/leads";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { CopyLinkField } from "@/components/forms/copy-link-field";
import { ShareEmbed, ShareQr } from "@/components/forms/share-popover";
import type { ExitStats } from "@/components/forms/exit-intent-settings";
import { EXIT_INTENT_LOCKED, readExitConfig } from "@/domains/forms/exit-intent";
import { EmbedOriginsForm } from "@/components/forms/embed-origins-form";
import { PublishButton } from "@/components/forms/publish-button";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { loadFormForPage } from "../../load-form";
import { CopyLinkRow, ShareNow } from "@/components/forms/share-now";
import { PhoneReveal } from "@/components/shared/phone-reveal";
import { PlanLockNote } from "@/components/shared/plan-gate";
import { ShareWordPress } from "@/components/forms/share-wordpress";
import { customDomainOf } from "@/domains/domains/custom-domains";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { canAdmin } from "@/domains/workspaces";
import { TestLinksCard, type TestLinkItem } from "@/components/forms/test-links-card";
import {
  ExtraTimeLinksCard,
  type ExtraTimeLinkItem,
} from "@/components/forms/extra-time-links-card";
import { MAX_EXTRA_TIME_LINKS } from "@/domains/quiz/links";
import { EXTRA_LINKS_LOCKED, timerOf } from "@/domains/quiz/timer";
import { assignableMembers } from "@/domains/responses/records";
import { isActive } from "@/domains/testing/settings";
import { SendsCard, type SendItem } from "@/components/surveys/sends-card";
import { SchedulesCard, type ScheduleItem } from "@/components/surveys/schedules-card";
import { dayLabel, describeRule, ScheduleRule } from "@/domains/surveys/schedule-rules";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Share` };
}

export default async function SharePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ embed?: string }>;
}) {
  const { id: formId } = await params;
  const { embed } = await searchParams;
  const {
    supabase,
    workspace,
    form,
    isLive,
    hasUnpublishedChanges,
    publishState,
    viewOnly,
  } = await loadFormForPage(formId);
  const [draft, published, settings, { entitlements }] = await Promise.all([
    getDraftForEdit(supabase, formId, workspace.id),
    getPublishedSchema(supabase, formId),
    getFormSettings(supabase, formId, workspace.id),
    getWorkspacePlan(supabase, workspace.id),
  ]);
  const leadCapture = leadCaptureStatus({
    draftHasContactStep: hasLeadCapture(draft?.schema.questions ?? []),
    publishedHasContactStep: hasLeadCapture(published?.questions ?? []),
    isLive,
    savesUnfinished:
      (settings?.savePartialResponses ?? true) && entitlements.partial_responses,
    planSavesUnfinished: entitlements.partial_responses,
  });

  // A timed quiz (P3 spec 49): its extra-time links (Pro).
  const quizSchema = draft?.schema ?? published ?? null;
  const quizTimer = quizSchema ? timerOf(quizSchema) : null;
  const [embedStats, exitStats, customHost, whiteLabel, testLinks, extraLinks] =
    await Promise.all([
      embedStatsFor(supabase, formId),
      exitStatsFor(supabase, formId),
      customDomainOf(supabase, workspace.id).catch(() => null),
      effectiveWhiteLabel(supabase, workspace.id).catch(() => null),
      viewOnly ? null : testLinksFor(supabase, formId, workspace.id),
      !viewOnly && quizTimer?.extra.links && entitlements.quiz_extra_time_links
        ? extraTimeLinksFor(supabase, formId)
        : null,
    ]);
  const [sends, schedules] = isLive
    ? await Promise.all([sendsFor(supabase, formId), schedulesFor(supabase, formId)])
    : [[], []];
  const { data: embedAllowed } = await supabase
    .from("forms")
    .select("embed_origins, embed_config")
    .eq("id", formId)
    .maybeSingle();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  // The same address the link above shows: the agency's domain while
  // white-label serves it (retest HF-21: share-to links had the app's).
  const liveBase = await workspaceLiveBase();
  const url = liveBase ? `${liveBase}/${form.slug}` : `${appUrl}/f/${form.slug}`;
  const shareText = encodeURIComponent(`${form.title} — ${url}`);

  return (
    <div className="flex flex-col gap-6">
      <FormSectionHeader
        formId={formId}
        title={form.title}
        active="share"
        state={publishState}
        hasChanges={hasUnpublishedChanges}
        crumbs={[{ label: "Share" }]}
      />

      {!isLive ? (
        <EmptyState
          icon={Rocket}
          tint="var(--chip-draft-bg)"
          title="Publish to get your link"
          description="Your form is still a draft, so nobody can open it yet. Publishing creates a public link. You can keep editing afterwards and publish changes whenever you're ready."
          actions={
            <>
              <PublishButton formId={formId} size="lg" />
              <Button asChild variant="outline" size="lg">
                <Link href={`/forms/${formId}`}>Keep editing</Link>
              </Button>
            </>
          }
        />
      ) : (
        <div className="flex flex-col gap-[26px]">
          {hasUnpublishedChanges && (
            <div className="flex flex-col gap-3 rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-4 py-3 text-sm text-[var(--alert-warning-fg)] sm:flex-row sm:items-center sm:justify-between">
              <p>
                <b>Unpublished changes.</b> Respondents still see the last published
                version until you publish them.
              </p>
              <PublishButton formId={formId} label="Publish changes" />
            </div>
          )}

          <SettingsSection
            title="Link"
            description="Send it anywhere: email, chat, social posts or your bio. Anyone with the link can respond, no account needed."
            wide
          >
            {/* Phones: the link and the ways to send it (phone fixes P1-6). */}
            <div className="flex flex-col gap-3 md:hidden">
              <CopyLinkRow slug={form.slug} />
              <ShareNow slug={form.slug} title={form.title} />
            </div>
            <div className="flex flex-col gap-3 max-md:hidden">
              <CopyLinkField slug={form.slug} />
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <a href={`/f/${form.slug}`} target="_blank" rel="noreferrer">
                    <ExternalLink /> Open live form
                  </a>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`mailto:?subject=${encodeURIComponent(form.title)}&body=${encodeURIComponent(url)}`}
                  >
                    <Mail /> Email
                  </a>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`https://wa.me/?text=${shareText}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle /> WhatsApp
                  </a>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Share2 /> LinkedIn
                  </a>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`https://twitter.com/intent/tweet?text=${shareText}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <AtSign /> X
                  </a>
                </Button>
              </div>
            </div>
          </SettingsSection>

          {/* Email to a contact list (P3 spec 40). */}
          <SettingsSection
            title="Email to a list"
            description="Send each person on a contact list their own link, see who answered, and remind the rest."
            wide
          >
            <SendsCard
              formId={formId}
              sends={sends}
              canEdit={!viewOnly}
              locked={entitlements.survey_sends ? null : notOnPlanMessage("survey_sends")}
            />
          </SettingsSection>

          {/* Recurring surveys (P3 spec 42). */}
          <SettingsSection
            title="Recurring surveys"
            description="Send it to a list every week, month or quarter, and see how the answers move from one wave to the next."
            wide
          >
            <SchedulesCard
              formId={formId}
              schedules={schedules}
              canEdit={!viewOnly}
              locked={
                entitlements.recurring_surveys
                  ? null
                  : notOnPlanMessage("recurring_surveys")
              }
            />
          </SettingsSection>

          {/* On a phone the QR code is one of the ways to send it, above. */}
          <div className="max-md:hidden">
            <SettingsSection
              title="QR code"
              description="For posters, slides or a table tent. It opens the live form."
              wide
            >
              <ShareQr slug={form.slug} />
            </SettingsSection>
          </div>

          <PhoneReveal
            label="Put it on your website"
            hint="Embed code, popup or button"
            defaultOpen={embed === "1"}
          >
            <SettingsSection
              title="Embed on your website"
              description="Paste this where you want the form to appear. The standard embed resizes to fit each question, and embedded visits are counted separately."
              wide
            >
              <div className="flex flex-col gap-3.5">
                <div className="text-muted-foreground flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[13px]">
                  <dl className="contents">
                    {(
                      [
                        ["Embed impressions", embedStats.impressions],
                        ["Opened", embedStats.opens],
                        ["Completed in an embed", embedStats.completed],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label} className="flex gap-1.5">
                        <dt>{label}</dt>
                        <dd className="text-foreground font-semibold">
                          {value.toLocaleString()}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <span>Last 30 days</span>
                </div>
                <ShareEmbed
                  // White-label (P1 spec 3): the custom domain and code
                  // with no brand in it.
                  formUrl={
                    whiteLabel && customHost
                      ? `https://${customHost}/${form.slug}`
                      : undefined
                  }
                  neutral={whiteLabel !== null}
                  slug={form.slug}
                  formId={form.id}
                  title={form.title}
                  popupEmbeds={entitlements.popup_embeds}
                  color={
                    published?.theme.primaryColor ?? draft?.schema.theme.primaryColor
                  }
                  themes={(published?.themeVariants ?? []).map(({ id, name }) => ({
                    id,
                    name,
                  }))}
                  exit={{
                    initial: readExitConfig(embedAllowed?.embed_config),
                    locked: entitlements.exit_intent ? null : EXIT_INTENT_LOCKED,
                    canEdit: !viewOnly,
                    stats: entitlements.exit_intent ? exitStats : null,
                  }}
                />
                <EmbedOriginsForm
                  formId={form.id}
                  initial={embedAllowed?.embed_origins ?? null}
                  lockedReason={
                    entitlements.embed_controls
                      ? null
                      : notOnPlanMessage("embed_controls")
                  }
                />
              </div>
            </SettingsSection>
          </PhoneReveal>

          <PhoneReveal label="Put it on WordPress" hint="Plugin, key and shortcode">
            <SettingsSection
              title="Put this form on WordPress"
              description="A block, a shortcode and an Elementor widget, in the free Haikuform plugin."
              wide
            >
              <ShareWordPress
                formUrl={customHost ? `https://${customHost}/${form.slug}` : url}
                customHost={customHost}
                allowlist={embedAllowed?.embed_origins ?? null}
                canMakeKey={canAdmin(workspace.role)}
                wordpressImpressions={embedStats.wordpress}
              />
            </SettingsSection>
          </PhoneReveal>
        </div>
      )}

      {!viewOnly && quizTimer && (
        <SettingsSection
          title="Extra-time links"
          description="A link for one person that gives their attempt more time, for example Farah Qureshi · 2x."
          wide
        >
          {!entitlements.quiz_extra_time_links ? (
            <p className="text-muted-foreground text-[13.5px]">{EXTRA_LINKS_LOCKED}</p>
          ) : extraLinks ? (
            <ExtraTimeLinksCard
              formId={formId}
              links={extraLinks}
              formUrl={url}
              defaultFactor={quizTimer.extra.factor}
              max={MAX_EXTRA_TIME_LINKS}
            />
          ) : (
            <p className="text-muted-foreground text-[13.5px]">
              Turn on Extra-time links in the quiz timer (Build → select a question → Quiz
              timer), then make them here.
            </p>
          )}
        </SettingsSection>
      )}

      {testLinks && (
        <SettingsSection
          title="Test links"
          description="Run the form for real, or try unpublished changes, without counting responses."
          wide
        >
          <TestLinksCard
            formId={formId}
            links={testLinks}
            published={!!published}
            linkBase={`${customHost ? `https://${customHost}` : appUrl}/t/`}
          />
        </SettingsSection>
      )}

      <SettingsSection
        title={leadCapture.title}
        description={leadCapture.description}
        last
      >
        {leadCapture.state === "off" ? (
          <Button asChild size="sm">
            <Link href={`/forms/${formId}?leadCapture=1`}>Add lead capture</Link>
          </Button>
        ) : leadCapture.state === "paused" && !entitlements.partial_responses ? (
          // No setting turns it on: the plan does.
          <PlanLockNote feature="partial_responses" />
        ) : leadCapture.state === "paused" ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/forms/${formId}/settings`}>Open settings</Link>
          </Button>
        ) : leadCapture.state === "needs_publish" ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/forms/${formId}`}>Open in builder</Link>
          </Button>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href={`/leads?form=${formId}`}>View leads</Link>
          </Button>
        )}
      </SettingsSection>
    </div>
  );
}

/** Embed numbers (F-24), last 30 days: one impression and one open per
 * page load, deduped by the server. */
async function embedStatsFor(
  supabase: Awaited<ReturnType<typeof loadFormForPage>>["supabase"],
  formId: string,
) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const countEvents = async (eventType: string) =>
    (
      await supabase
        .from("analytics_events")
        .select("id", { count: "exact", head: true })
        .eq("form_id", formId)
        .eq("event_type", eventType)
        .eq("is_preview", false)
        .gte("created_at", since)
    ).count ?? 0;
  const [impressions, opens, { count: completed }, { count: wordpress }] =
    await Promise.all([
      countEvents("embed_impression"),
      countEvents("embed_opened"),
      supabase
        .from("responses")
        .select("id", { count: "exact", head: true })
        .eq("form_id", formId)
        .eq("embedded", true)
        .eq("status", "completed")
        .eq("is_preview", false)
        .gte("completed_at", since),
      // From the WordPress plugin (P1 spec 6), tagged by the embed script.
      supabase
        .from("analytics_events")
        .select("id", { count: "exact", head: true })
        .eq("form_id", formId)
        .eq("event_type", "embed_impression")
        .eq("is_preview", false)
        .eq("metadata->>embed_source", "wordpress")
        .gte("created_at", since),
    ]);
  return { impressions, opens, completed: completed ?? 0, wordpress: wordpress ?? 0 };
}

/** Exit popups (P3 spec 52), last 30 days: how often one opened and how
 * many responses came from one, on computers and on phones. */
async function exitStatsFor(
  supabase: Awaited<ReturnType<typeof loadFormForPage>>["supabase"],
  formId: string,
): Promise<ExitStats> {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const count = async (eventType: string, device: "computer" | "phone") =>
    (
      await supabase
        .from("analytics_events")
        .select("id", { count: "exact", head: true })
        .eq("form_id", formId)
        .eq("event_type", eventType)
        .eq("is_preview", false)
        .eq("metadata->>embed_trigger", "exit")
        .eq("metadata->>device", device)
        .gte("created_at", since)
    ).count ?? 0;
  const [cShown, cAnswered, pShown, pAnswered] = await Promise.all([
    count("embed_opened", "computer"),
    count("embed_submitted", "computer"),
    count("embed_opened", "phone"),
    count("embed_submitted", "phone"),
  ]);
  return {
    shown: cShown + pShown,
    responses: cAnswered + pAnswered,
    computer: { shown: cShown, responses: cAnswered },
    phone: { shown: pShown, responses: pAnswered },
  };
}

/** The form's extra-time links (P3 spec 49), newest first. Read
 * through row-level security; the token's hash isn't readable. */
async function extraTimeLinksFor(
  supabase: Awaited<ReturnType<typeof loadFormForPage>>["supabase"],
  formId: string,
): Promise<ExtraTimeLinkItem[]> {
  const { data } = await supabase
    .from("quiz_extra_time_links")
    .select("id, label, factor, created_at, used_at")
    .eq("form_id", formId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(MAX_EXTRA_TIME_LINKS);
  return (data ?? []).map((r) => ({
    id: r.id,
    label: r.label,
    factor: Number(r.factor),
    createdAt: r.created_at,
    usedAt: r.used_at,
  }));
}

/** The form's working test links (P3 spec 55), newest first, with how
 * many test responses each has sent. Read through row-level security. */
async function testLinksFor(
  supabase: Awaited<ReturnType<typeof loadFormForPage>>["supabase"],
  formId: string,
  workspaceId: string,
): Promise<TestLinkItem[]> {
  const [{ data: rows }, { data: tests }, members] = await Promise.all([
    supabase
      .from("form_test_links")
      .select("id, name, target, created_by, created_at, expires_at, revoked_at")
      .eq("form_id", formId)
      .is("revoked_at", null)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("responses")
      .select("test_link_id")
      .eq("form_id", formId)
      .eq("is_test", true)
      .not("test_link_id", "is", null)
      .limit(1000),
    assignableMembers(supabase, workspaceId),
  ]);
  const counts = new Map<string, number>();
  for (const t of tests ?? [])
    if (t.test_link_id) counts.set(t.test_link_id, (counts.get(t.test_link_id) ?? 0) + 1);
  const names = new Map(members.map((m) => [m.id, m.name]));
  return (rows ?? [])
    .filter((r) => isActive(r))
    .map((r) => ({
      id: r.id,
      name: r.name,
      target: r.target === "draft" ? "draft" : "live",
      madeBy: (r.created_by && names.get(r.created_by)) || "A former teammate",
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      tests: counts.get(r.id) ?? 0,
    }));
}

/** The form's sends to contact lists, newest first (P3 spec 40). */
async function sendsFor(
  supabase: Awaited<ReturnType<typeof loadFormForPage>>["supabase"],
  formId: string,
): Promise<SendItem[]> {
  const { data } = await supabase
    .from("survey_sends")
    .select("id, name, status, scheduled_at, started_at, created_at, contact_lists(name)")
    .eq("form_id", formId)
    // A recurring survey's waves are under its schedule (P3 spec 42).
    .is("wave_no", null)
    .order("created_at", { ascending: false })
    .limit(20);
  // Head counts per send: no rows come back, only the numbers.
  const counts = new Map<string, { total: number; completed: number }>();
  await Promise.all(
    (data ?? [])
      .filter((s) => s.status !== "draft")
      .map(async (s) => {
        const base = () =>
          supabase
            .from("survey_send_recipients")
            .select("id", { count: "exact", head: true })
            .eq("send_id", s.id);
        const [total, completed] = await Promise.all([
          base().neq("status", "skipped"),
          base().eq("status", "completed"),
        ]);
        counts.set(s.id, { total: total.count ?? 0, completed: completed.count ?? 0 });
      }),
  );
  return (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    status: s.status,
    listName: (s.contact_lists as { name: string } | null)?.name ?? null,
    at: s.started_at ?? s.scheduled_at ?? s.created_at,
    total: counts.get(s.id)?.total ?? 0,
    completed: counts.get(s.id)?.completed ?? 0,
  }));
}

/** The form's recurring surveys, newest first (P3 spec 42). */
async function schedulesFor(
  supabase: Awaited<ReturnType<typeof loadFormForPage>>["supabase"],
  formId: string,
): Promise<ScheduleItem[]> {
  const { data } = await supabase
    .from("survey_schedules")
    .select(
      "id, name, status, rule, waves_sent, next_run_at, time_zone, contact_lists(name)",
    )
    .eq("form_id", formId)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []).map((s) => {
    const rule = ScheduleRule.safeParse(s.rule);
    return {
      id: s.id,
      name: s.name,
      status: s.status,
      rule: rule.success ? describeRule(rule.data) : "",
      listName: (s.contact_lists as { name: string } | null)?.name ?? null,
      wavesSent: s.waves_sent,
      next:
        s.status === "active" && s.next_run_at
          ? `next wave ${dayLabel(Date.parse(s.next_run_at), s.time_zone)}`
          : null,
    };
  });
}
