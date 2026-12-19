import { HAIKUFORM_DEFAULT } from "@/domains/themes/presets";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type OnboardingStep = { id: string; label: string; done: boolean; href: string };

export type WorkspaceOverview = {
  formCount: number;
  memberCount: number;
  steps: OnboardingStep[];
};

/** The looks forms start with: white and navy before 4 Dec 2026, the
 * Haikuform Classic theme since. Either one means "not themed yet". */
const STARTER_THEMES = [
  { primaryColor: "#0f172a", backgroundColor: "#ffffff" },
  {
    primaryColor: HAIKUFORM_DEFAULT.primaryColor,
    backgroundColor: HAIKUFORM_DEFAULT.backgroundColor,
  },
];

/**
 * What the sidebar needs: how many forms and members, and the four
 * "Getting started" steps (create, theme, publish, then connect Sheets —
 * or, where this server can't connect Sheets, get a first response).
 * Runs as the signed-in user, so row-level security scopes every count.
 */
export async function getWorkspaceOverview(
  supabase: Client,
  workspaceId: string,
  options: { sheetsAvailable: boolean } = { sheetsAvailable: true },
): Promise<WorkspaceOverview> {
  const [forms, members, sheets, total, firstResponse] = await Promise.all([
    supabase
      .from("forms")
      // Only the theme of each version: whole schemas are large, and
      // this runs for the sidebar on every page.
      .select("id, created_at, archived_at, form_versions(status, theme:schema->theme)")
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .in("form_versions.status", ["draft", "published"])
      .order("updated_at", { ascending: false })
      .limit(50),
    supabase
      .from("workspace_members")
      .select("user_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    supabase
      .from("sheets_connections")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId),
    supabase
      .from("forms")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      // Archived forms aren't in the list, so not in its count (QA FC17-03).
      .is("archived_at", null),
    options.sheetsAvailable
      ? null
      : supabase
          .from("responses")
          .select("id, forms!inner(workspace_id)")
          .eq("forms.workspace_id", workspaceId)
          .eq("status", "completed")
          .eq("is_preview", false)
          .limit(1),
  ]);

  const rows = forms.data ?? [];
  const totalForms = total.count;

  // The links go to the form the checklist was started with: the first
  // one made that's still in the list (bug list HF-80: they went to the
  // last one edited, often a copy).
  const first = rows
    .filter((f) => f.archived_at === null)
    .reduce<(typeof rows)[number] | undefined>(
      (oldest, f) => (!oldest || f.created_at < oldest.created_at ? f : oldest),
      undefined,
    )?.id;
  const themed = rows.some((f) =>
    (f.form_versions ?? []).some((v) => {
      const theme = v.theme as Record<string, unknown> | null;
      return (
        !!theme &&
        !STARTER_THEMES.some(
          (t) =>
            theme.primaryColor === t.primaryColor &&
            theme.backgroundColor === t.backgroundColor,
        )
      );
    }),
  );
  const live = rows.some((f) =>
    (f.form_versions ?? []).some((v) => v.status === "published"),
  );
  const formHref = (tab = "") => (first ? `/forms/${first}${tab}` : "/dashboard");

  return {
    formCount: totalForms ?? rows.length,
    memberCount: members.count ?? 1,
    steps: [
      { id: "create", label: "Create a form", done: rows.length > 0, href: "/dashboard" },
      {
        id: "theme",
        label: "Pick a theme",
        done: themed,
        href: formHref("?panel=theme"),
      },
      { id: "publish", label: "Publish it", done: live, href: formHref("/share") },
      options.sheetsAvailable
        ? {
            id: "sheets",
            label: "Connect Google Sheets",
            done: (sheets.count ?? 0) > 0,
            href: formHref("/integrations"),
          }
        : {
            id: "response",
            label: "Get your first response",
            done: (firstResponse?.data?.length ?? 0) > 0,
            href: formHref("/share"),
          },
    ],
  };
}
