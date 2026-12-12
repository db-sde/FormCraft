import type { Metadata } from "next";
import { cn } from "cn";
import { notFound } from "next/navigation";
import { getFormSettings } from "@/domains/forms";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { FormPageActions } from "@/components/forms/form-page-actions";
import { FormSettingsPanel } from "@/components/forms/form-settings-panel";
import { OpenClosingEditor } from "@/components/forms/open-closing-editor";
import {
  PhoneSectionBack,
  PhoneSectionList,
} from "@/components/forms/phone-section-list";
import {
  SETTINGS_SECTIONS,
  SettingsNav,
  isSettingsSection,
  type SettingsSectionKey,
} from "@/components/forms/settings-nav";
import { VersionHistory } from "@/components/forms/version-history";
import { listVersions } from "@/domains/forms/versions/history";
import { AbTestPanel } from "@/components/forms/ab-test-panel";
import { listExperiments } from "@/domains/experiments";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { hasPermission } from "@/domains/workspaces/permissions";
import { loadFormForPage } from "../../load-form";
import { FormAccessPanel } from "@/components/forms/form-access-panel";
import { FormKioskPanel } from "@/components/forms/form-kiosk-panel";
import { getKioskPinHash, readKioskConfig } from "@/domains/forms/kiosk";
import { countAcceptedResponses } from "@/domains/forms/availability";
import { getPasswordHash } from "@/domains/forms/access";
import { isTurnstileConfigured } from "@/domains/abuse/turnstile";
import { createAdminClient } from "@/lib/supabase/admin";
import { VariantTestPanel } from "@/components/forms/variant-test-panel";
import { ConfidentialPanel } from "@/components/forms/confidential-panel";
import { FormSeoPanel } from "@/components/forms/form-seo-panel";
import { ArchiveFormSection } from "@/components/forms/archive-form-section";
import { defaultShareDescription, readSeo } from "@/domains/forms/seo";
import { readConfidential } from "@/domains/responses/feedback-report";
import { listVariantTests, variantResults } from "@/domains/forms/variant-tests";
import { hasLogic } from "@/domains/forms/variants";
import { parseFormSchema } from "@/domains/forms/schema";
import {
  DuplicateBlockingPanel,
  type MatchOption,
} from "@/components/forms/duplicate-blocking-panel";
import { matchProblem, readDuplicateBlocking } from "@/domains/forms/duplicate-blocking";
import { listBlockedRepeats } from "@/domains/responses/repeats";
import { recallChoices } from "@/domains/logic/recall";
import type { FormSchemaV1 } from "@/domains/forms/schema";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Settings` };
}

function hasPassed(iso: string | null): boolean {
  return iso !== null && Date.parse(iso) <= Date.now();
}

export default async function FormSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const { id: formId } = await params;
  const sectionParam = (await searchParams).section;
  const section: SettingsSectionKey = isSettingsSection(sectionParam)
    ? sectionParam
    : "open";
  const { supabase, workspace, form, isLive, publishState, hasUnpublishedChanges } =
    await loadFormForPage(formId, { editorsOnly: true });
  const settings = await getFormSettings(supabase, formId, workspace.id);
  if (!settings) notFound();

  const admin = createAdminClient();
  const [
    versions,
    tests,
    plan,
    canPublish,
    { data: others },
    { data: access },
    accepted,
    passwordHash,
    kioskPinHash,
  ] = await Promise.all([
    listVersions(supabase, formId),
    listExperiments(supabase, formId),
    getWorkspacePlan(supabase, workspace.id),
    hasPermission(supabase, workspace.id, "publish"),
    supabase
      .from("forms")
      .select("id, title, form_versions!inner(status)")
      .eq("workspace_id", workspace.id)
      .eq("form_versions.status", "published")
      .neq("id", formId)
      .is("deleted_at", null)
      .order("title")
      .limit(200),
    supabase
      .from("forms")
      .select(
        "duplicate_blocking, opens_at, schedule_tz, not_open_title, not_open_message, not_open_button_label, not_open_button_url, not_open_countdown, closes_at, closed_message, closed_title, closed_button_label, closed_button_url, response_cap, full_message, captcha_required, kiosk_config, confidential, seo, archived_at",
      )
      .eq("id", formId)
      .single(),
    // The page already checked this person may edit the form; the hash
    // is only reduced to "has a password".
    countAcceptedResponses(admin, formId),
    getPasswordHash(admin, formId),
    getKioskPinHash(admin, formId),
  ]);
  // In-form variants (F-29): the draft's variant, what's live, and the
  // form's tests with results for the open one.
  const [{ data: versionRows }, variantTests] = await Promise.all([
    supabase
      .from("form_versions")
      .select("status, schema")
      .eq("form_id", formId)
      .in("status", ["draft", "published"]),
    listVariantTests(supabase, formId),
  ]);
  const draftSchema = versionRows?.find((v) => v.status === "draft");
  const publishedSchema = versionRows?.find((v) => v.status === "published");
  const draftForm = draftSchema ? parseFormSchema(draftSchema.schema) : null;
  const liveForm = publishedSchema ? parseFormSchema(publishedSchema.schema) : null;
  const openTest = variantTests.find((t) => t.status !== "ended") ?? null;
  const blocked =
    section === "duplicates"
      ? await listBlockedRepeats(supabase, formId).catch(() => null)
      : null;
  const openResults = openTest ? await variantResults(supabase, openTest) : null;

  const meta: Partial<Record<SettingsSectionKey, string>> = {
    open: access?.archived_at
      ? "Archived"
      : access?.opens_at && !hasPassed(access.opens_at)
        ? "Scheduled"
        : hasPassed(access?.closes_at ?? null)
          ? "Closed"
          : undefined,
    password: passwordHash !== null ? "On" : undefined,
    spam: access?.captcha_required ? "On" : undefined,
    unfinished: settings.savePartialResponses ? "On" : "Off",
    duplicates: access?.duplicate_blocking ? "On" : undefined,
    ab: tests.some((t) => t.status === "running") || openTest ? "Running" : undefined,
  };
  // A phone opens on the list of sections (P1-9); a section is ?section=.
  const phoneList = !isSettingsSection(sectionParam);
  const sectionHref = (key: string) => `/forms/${formId}/settings?section=${key}`;

  return (
    <div className="flex flex-col gap-6 max-md:gap-5">
      {phoneList ? (
        <PhoneSectionList
          label="Form settings"
          groups={[
            ...(["Access", "Responses", "Sharing", "Experiments", "Form"] as const).map(
              (group) => ({
                label: group,
                rows: SETTINGS_SECTIONS.filter((s) => s.group === group).map((s) => ({
                  href: sectionHref(s.key),
                  label: s.label,
                  meta: meta[s.key],
                })),
              }),
            ),
            {
              label: "Integrations",
              rows: [
                {
                  href: `/forms/${formId}/integrations`,
                  label: "Notifications and connected apps",
                },
              ],
            },
          ]}
        />
      ) : (
        <PhoneSectionBack
          href={`/forms/${formId}/settings`}
          back="Back to settings"
          title={SETTINGS_SECTIONS.find((s) => s.key === section)?.label ?? "Settings"}
        />
      )}
      <FormSectionHeader
        formId={formId}
        title={form.title}
        active="settings"
        state={publishState}
        hasChanges={hasUnpublishedChanges}
        actions={
          <FormPageActions
            formId={formId}
            isLive={isLive}
            archived={publishState === "archived"}
          />
        }
      />
      <div
        className={cn(
          "grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8",
          phoneList && "max-md:hidden",
        )}
      >
        <SettingsNav formId={formId} current={section} meta={meta} />
        <div className="min-w-0">
          {(section === "open" || section === "link") && access && (
            <OpenClosingEditor
              key={JSON.stringify([
                access,
                settings.slug,
                passwordHash !== null,
                accepted,
              ])}
              formId={formId}
              appUrl={process.env.NEXT_PUBLIC_APP_URL ?? ""}
              part={section}
              canManage={canPublish}
              initial={{
                formTitle: form.title,
                opensAt: access.opens_at,
                scheduleTz: access.schedule_tz,
                notOpen: {
                  title: access.not_open_title,
                  message: access.not_open_message,
                  button:
                    access.not_open_button_label && access.not_open_button_url
                      ? {
                          label: access.not_open_button_label,
                          url: access.not_open_button_url,
                        }
                      : null,
                  showCountdown: access.not_open_countdown,
                },
                closesAt: access.closes_at,
                closedNow: hasPassed(access.closes_at),
                closedTitle: access.closed_title,
                closedMessage: access.closed_message,
                closedButton:
                  access.closed_button_label && access.closed_button_url
                    ? { label: access.closed_button_label, url: access.closed_button_url }
                    : null,
                responseCap: access.response_cap,
                fullMessage: access.full_message,
                accepted,
                passwordProtected: passwordHash !== null,
                archived: Boolean(access.archived_at),
                slug: settings.slug,
              }}
            />
          )}
          {(section === "password" || section === "spam") && access && (
            <FormAccessPanel
              formId={formId}
              only={section}
              initial={{
                captchaRequired: access.captcha_required,
                passwordProtected: passwordHash !== null,
              }}
              captchaAvailable={isTurnstileConfigured()}
              canManage={canPublish}
            />
          )}
          {section === "unfinished" && (
            <FormSettingsPanel formId={formId} initial={settings} />
          )}
          {section === "duplicates" && access && (draftForm || liveForm) && (
            <DuplicateBlockingPanel
              formId={formId}
              initial={readDuplicateBlocking(access.duplicate_blocking)}
              questions={matchOptions((liveForm ?? draftForm)!, draftForm)}
              recall={recallChoices((draftForm ?? liveForm)!)}
              blocked={blocked ?? { total: 0, latest: [] }}
              canManage={canPublish}
            />
          )}
          {section === "confidential" && access && draftForm && (
            <ConfidentialPanel
              formId={formId}
              initial={readConfidential(access.confidential)}
              hasResponses={accepted > 0}
              groupQuestions={draftForm.questions
                .filter((q) => q.type === "single_select" || q.type === "dropdown")
                .map((q) => ({ id: q.id, label: q.label.trim() || "Untitled" }))}
              canManage={canPublish}
            />
          )}
          {section === "seo" && access && (
            <FormSeoPanel
              formId={formId}
              formTitle={form.title}
              defaultDescription={
                draftForm ? (defaultShareDescription(draftForm) ?? "") : ""
              }
              host={
                new URL(process.env.NEXT_PUBLIC_APP_URL ?? "https://haikuform.app").host
              }
              initial={readSeo(access.seo)}
              allowed={plan.entitlements.custom_seo}
              canManage={canPublish}
            />
          )}
          {section === "kiosk" && access && (
            <FormKioskPanel
              formId={formId}
              kioskLink={`${process.env.NEXT_PUBLIC_APP_URL ?? ""}/f/${settings.slug}?kiosk=1`}
              initial={readKioskConfig(access.kiosk_config)}
              hasPin={kioskPinHash !== null}
              canManage={canPublish}
            />
          )}
          {section === "ab" && (
            <div className="flex flex-col gap-6">
              <div>
                <h2 className="font-heading text-2xl font-bold">A/B testing</h2>
                <p className="text-muted-foreground mt-1.5 max-w-[640px] text-sm">
                  Split visitors between two versions and see which one more people
                  finish: another of your forms, or a variant of this one with different
                  wording.
                </p>
              </div>
              <AbTestPanel
                formId={formId}
                formTitle={form.title}
                tests={tests}
                candidates={(others ?? []).map((f) => ({ id: f.id, title: f.title }))}
                allowed={plan.entitlements.ab_testing}
                canManage={canPublish}
              />
              {draftForm && (
                <VariantTestPanel
                  formId={formId}
                  draft={draftForm}
                  publishedVariantIds={(liveForm?.variants ?? []).map((v) => v.id)}
                  hasLogic={hasLogic(draftForm)}
                  test={
                    openTest && openResults ? { ...openTest, results: openResults } : null
                  }
                  history={variantTests}
                  allowed={plan.entitlements.ab_testing}
                  canManage={canPublish}
                />
              )}
            </div>
          )}
          {section === "versions" && (
            <VersionHistory formId={formId} versions={versions} />
          )}
          {section === "archive" && (
            <ArchiveFormSection formId={formId} archived={Boolean(access?.archived_at)} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Questions for "Question to match": the draft's, in order, each with
 * why it can't be matched (P1 spec 8). One that's only live still shows. */
function matchOptions(live: FormSchemaV1, draft: FormSchemaV1 | null): MatchOption[] {
  const source = draft ?? live;
  return [...source.questions]
    .filter((q) => q.type !== "welcome_screen" && q.type !== "page_break")
    .sort((a, b) => a.order - b.order)
    .map((q) => ({
      id: q.id,
      label: q.label.replace(/\{\{[^}]*\}\}/g, "…").trim() || "Untitled",
      type: q.type,
      problem: matchProblem(q),
    }));
}
