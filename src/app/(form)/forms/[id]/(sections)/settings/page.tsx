import type { Metadata } from "next";
import { PrefillPanel } from "@/components/forms/prefill-panel";
import { supportsPrefill } from "@/domains/forms/prefill";
import { isPersonalQuestion } from "@/domains/sources/prefill";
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
import { getWorkspacePlan, notOnPlanMessage } from "@/domains/billing/entitlements";
import { hasPermission } from "@/domains/workspaces/permissions";
import { loadFormForPage } from "../../load-form";
import { FormAccessPanel } from "@/components/forms/form-access-panel";
import { CountryRulePanel } from "@/components/forms/country-rule-panel";
import { countryBlockLog } from "@/domains/geo/log";
import { readGeoRule } from "@/domains/geo/rule";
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
import { ResponseEditsPanel } from "@/components/forms/response-edits-panel";
import { ConsentCertificatesPanel } from "@/components/forms/consent-certificates-panel";
import { saveFormCustomCodeAction } from "./actions";
import { CustomCodePanel } from "@/components/forms/custom-code-panel";
import { hasCode, readCustomCode } from "@/domains/custom-code/rules";
import { recentCodeChanges } from "@/domains/custom-code/server";
import { isConsentQuestion } from "@/domains/leads/checks";
import {
  EditSettings,
  editsUnavailableReason,
  lockedQuestions,
  readEditSettings,
} from "@/domains/responses/edit-settings";
import { getConfirmationSettings } from "@/domains/notifications/confirmation";
import { readPaymentConfig } from "@/domains/payments/config";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import type { Json } from "@/lib/supabase/database.types";
import { listBlockedRepeats } from "@/domains/responses/repeats";
import { recallChoices } from "@/domains/logic/recall";
import type { FormSchemaV1 } from "@/domains/forms/schema";
import { EncryptionPanel } from "@/components/encryption/encryption-panel";
import { encryptionMembers, plainResponseCount } from "@/domains/encryption/server";
import { encryptionContext, formEncryption } from "@/domains/encryption/state";
import { encryptionOn, latestSchema } from "@/domains/encryption/manage";
import { ENCRYPTED_EDITS_REASON, encryptableQuestions } from "@/domains/encryption/rules";
import { canAdmin } from "@/domains/workspaces/team";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";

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
  searchParams: Promise<{ section?: string; recover?: string }>;
}) {
  const { id: formId } = await params;
  const query = await searchParams;
  const sectionParam = query.section;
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
        "duplicate_blocking, opens_at, schedule_tz, not_open_title, not_open_message, not_open_button_label, not_open_button_url, not_open_countdown, closes_at, closed_message, closed_title, closed_button_label, closed_button_url, response_cap, full_message, captcha_required, kiosk_config, confidential, seo, archived_at, response_edits, payment_config, keep_consent_certificates, geo_rule",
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
  // Editing after sending (P2 spec 6): the questions and what locks them,
  // where the email goes, and how many were edited lately.
  const editsSection =
    section === "edits" && (liveForm ?? draftForm)
      ? await editsSectionData(
          admin,
          formId,
          (draftForm ?? liveForm)!,
          liveForm,
          access,
          !!access?.keep_consent_certificates && plan.entitlements.consent_certificates,
        )
      : null;

  // Consent certificates (P2 spec 5): the form's consent questions and
  // how many certificates it has.
  const consentCount =
    section === "consent"
      ? ((
          await admin
            .from("consent_certificates")
            .select("id, responses!inner(form_id)", { count: "exact", head: true })
            .eq("responses.form_id", formId)
        ).count ?? 0)
      : 0;

  // Custom code (P2 spec 7): the form's and the workspace's code, the
  // custom domain it runs on, and its recent changes.
  const codeSection =
    section === "code"
      ? await (async () => {
          const [{ data: row }, { data: ws }, { data: domains }, changes] =
            await Promise.all([
              admin
                .from("forms")
                .select("slug, custom_code, custom_code_off_at, custom_code_off_reason")
                .eq("id", formId)
                .single(),
              admin
                .from("workspaces")
                .select("custom_code")
                .eq("id", workspace.id)
                .single(),
              admin
                .from("custom_domains")
                .select("hostname")
                .eq("workspace_id", workspace.id)
                .eq("status", "verified")
                .order("created_at")
                .limit(1),
              recentCodeChanges(admin, workspace.id, { type: "form", id: formId }),
            ]);
          return {
            slug: row?.slug ?? undefined,
            code: readCustomCode(row?.custom_code),
            staffOff: row?.custom_code_off_at
              ? { reason: row.custom_code_off_reason }
              : null,
            workspaceHasCode: hasCode(readCustomCode(ws?.custom_code)),
            domain: domains?.[0]?.hostname ?? null,
            changes,
          };
        })()
      : null;

  // Encrypted forms (P3 spec 38): settings, your key and who can read.
  const encryptionSection =
    section === "encryption"
      ? await encryptionSectionData(admin, formId, workspace.id)
      : null;

  // Restrict by country (P3 spec 54): the log beside the settings.
  const countryLog =
    section === "country"
      ? await countryBlockLog(supabase, formId).catch(() => ({
          total: 0,
          byCountry: [],
          recent: [],
        }))
      : null;
  const countryRule = readGeoRule(access?.geo_rule);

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
    country: countryRule ? "On" : undefined,
    unfinished: settings.savePartialResponses ? "On" : "Off",
    duplicates: access?.duplicate_blocking ? "On" : undefined,
    edits: readEditSettings(access?.response_edits) ? "On" : undefined,
    consent: access?.keep_consent_certificates ? "On" : undefined,
    code: codeSection && hasCode(codeSection.code) ? "On" : undefined,
    encryption: encryptionSection?.settings?.enabled ? "On" : undefined,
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
          {section === "country" && countryLog && (
            <CountryRulePanel
              formId={formId}
              initial={countryRule}
              languages={{
                default: (liveForm ?? draftForm)?.languages?.default ?? "en",
                others: (liveForm ?? draftForm)?.languages?.others ?? [],
              }}
              upgrade={
                plan.entitlements.country_rules ? null : notOnPlanMessage("country_rules")
              }
              canManage={canPublish}
              log={countryLog}
              previewUrl={
                isLive
                  ? `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/f/${settings.slug}?country_preview=1`
                  : null
              }
              workspaceName={workspace.name}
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
          {section === "edits" && editsSection && (
            <ResponseEditsPanel
              formId={formId}
              initial={editsSection.initial}
              questions={editsSection.questions}
              recipient={editsSection.recipient}
              unavailable={editsSection.unavailable}
              upgrade={
                plan.entitlements.respondent_edits
                  ? null
                  : notOnPlanMessage("respondent_edits")
              }
              canManage={canPublish}
              stats={editsSection.stats}
            />
          )}
          {section === "consent" && access && (
            <ConsentCertificatesPanel
              formId={formId}
              initial={access.keep_consent_certificates}
              consentQuestions={((draftForm ?? liveForm)?.questions ?? [])
                .filter(isConsentQuestion)
                .map((q) => q.label)}
              upgrade={
                plan.entitlements.consent_certificates
                  ? null
                  : notOnPlanMessage("consent_certificates")
              }
              canManage={canPublish}
              count={consentCount}
            />
          )}
          {section === "code" && codeSection && (
            <CustomCodePanel
              scope="form"
              initial={codeSection.code}
              save={saveFormCustomCodeAction.bind(null, formId)}
              upgrade={
                plan.entitlements.custom_code ? null : notOnPlanMessage("custom_code")
              }
              canManage={canPublish}
              domain={codeSection.domain}
              slug={codeSection.slug}
              takesPayments={access?.payment_config != null}
              staffOff={codeSection.staffOff}
              workspaceHasCode={codeSection.workspaceHasCode}
              trackingHref={`/forms/${formId}/integrations?section=analytics`}
              changes={codeSection.changes}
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
          {section === "encryption" && encryptionSection && (
            <EncryptionPanel
              formId={formId}
              me={encryptionSection.me}
              initial={encryptionSection.settings}
              activeKey={encryptionSection.activeKey}
              members={encryptionSection.members}
              questions={encryptionSection.questions}
              plainCount={encryptionSection.plainCount}
              upgrade={
                plan.entitlements.encrypted_forms
                  ? null
                  : notOnPlanMessage("encrypted_forms")
              }
              canManage={canPublish}
              isAdmin={canAdmin(workspace.role)}
              recover={query.recover === "1"}
            />
          )}
          {section === "prefill" && draftForm && (
            <PrefillPanel
              formId={formId}
              questions={draftForm.questions
                .filter((q) => supportsPrefill(q))
                .map((q) => ({
                  id: q.id,
                  label: q.label.replace(/\{\{[^}]*\}\}/g, "…").trim() || "Untitled",
                  personal: isPersonalQuestion(q),
                }))}
              hiddenFields={(draftForm.hiddenFields ?? []).map((h) => h.name)}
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

/** What Settings → Editing after sending needs (P2 spec 6). */
async function editsSectionData(
  admin: ReturnType<typeof createAdminClient>,
  formId: string,
  draft: FormSchemaV1,
  live: FormSchemaV1 | null,
  access: { response_edits: Json | null; payment_config: Json | null } | null,
  /** The form keeps consent certificates (P2 spec 5), on a plan that has them. */
  keepsCertificates: boolean,
) {
  const confirmation = await getConfirmationSettings(admin, formId);
  const recipientId = confirmation.enabled ? confirmation.recipientQuestionId : null;
  const auto = lockedQuestions(
    draft,
    { locked: [] },
    readPaymentConfig(access?.payment_config ?? null),
    { recipient: recipientId, consentCertificates: keepsCertificates },
  );
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ count: total }, { count: edited }] = await Promise.all([
    admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("status", "completed")
      .eq("is_test", false)
      .gte("completed_at", since),
    admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("status", "completed")
      .eq("is_test", false)
      .gte("completed_at", since)
      .gt("edit_count", 0),
  ]);
  const raw = EditSettings.safeParse(access?.response_edits);
  return {
    initial: raw.success ? raw.data : null,
    questions: draft.questions
      .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type))
      .map((q) => {
        const lock = auto.get(q.id);
        return {
          id: q.id,
          label: q.label.trim() || "Untitled",
          lock: lock && lock !== "owner" ? lock : null,
        };
      }),
    recipient: recipientId
      ? (draft.questions.find((q) => q.id === recipientId)?.label.trim() ?? "Email")
      : null,
    unavailable:
      editsUnavailableReason(draft) ??
      (live ? editsUnavailableReason(live) : null) ??
      ((await encryptionOn(admin, formId)) ? ENCRYPTED_EDITS_REASON : null),
    stats: { edited: edited ?? 0, total: total ?? 0 },
  };
}

/** What Settings → Encryption needs (P3 spec 38). The page already
 * checked this person may see the form; keys here are public halves. */
async function encryptionSectionData(
  admin: ReturnType<typeof createAdminClient>,
  formId: string,
  workspaceId: string,
) {
  const { user } = await getCurrentWorkspace();
  const [state, schema] = await Promise.all([
    formEncryption(admin, formId),
    latestSchema(admin, formId),
  ]);
  const [members, plainCount, context] = await Promise.all([
    encryptionMembers(admin, workspaceId, state.active?.id ?? null),
    plainResponseCount(admin, formId),
    schema ? encryptionContext(admin, formId, schema) : Promise.resolve({}),
  ]);
  const mine = members.find((m) => m.id === user.id);
  return {
    settings: state.settings,
    activeKey: state.active
      ? {
          id: state.active.id,
          version: state.active.version,
          fingerprint: state.active.fingerprint,
        }
      : null,
    members: members.map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      fingerprint: m.fingerprint,
      publicKey: m.publicKey,
      canRead: m.canRead,
    })),
    me: {
      id: user.id,
      name: mine?.name ?? user.email ?? "member",
      key:
        mine?.fingerprint && mine.keyCreatedAt
          ? { fingerprint: mine.fingerprint, createdAt: mine.keyCreatedAt }
          : null,
    },
    questions: schema ? encryptableQuestions(schema, context) : [],
    plainCount,
  };
}
