/**
 * The eight tools owners import from (P3 spec 60): what the owner gives,
 * where they find it, and what comes across. Shared by the server and
 * the import page; no secrets, no network.
 */

export const IMPORT_TOOLS = [
  "typeform",
  "jotform",
  "google_forms",
  "microsoft_forms",
  "surveymonkey",
  "tally",
  "wufoo",
  "formstack",
] as const;
export type ImportTool = (typeof IMPORT_TOOLS)[number];

export function isImportTool(value: unknown): value is ImportTool {
  return typeof value === "string" && (IMPORT_TOOLS as readonly string[]).includes(value);
}

export type ToolInfo = {
  id: ImportTool;
  name: string;
  /** The tile's initials and colour (screen imp-01). */
  initials: string;
  color: string;
  /** "api": the owner's token lists their forms; "link": one public form. */
  access: "api" | "link";
  /** What the owner pastes. */
  credentialLabel: string;
  placeholder: string;
  /** A second field some tools need (Wufoo's subdomain). */
  subdomain?: { label: string; placeholder: string };
  /** Accounts in another region use another API address. */
  regions?: { value: "us" | "eu"; label: string }[];
  /** Scopes or access to give the token. */
  scopes?: string;
  steps: string[];
  /** How to revoke the token afterwards. */
  revoke?: string;
  /** "Forms, logic, responses" under the tile. */
  brings: string;
  /** Whether past responses can come too. */
  responses: boolean;
};

export const TOOLS: Record<ImportTool, ToolInfo> = {
  typeform: {
    id: "typeform",
    name: "Typeform",
    initials: "TF",
    color: "#262627",
    access: "api",
    credentialLabel: "Personal access token",
    placeholder: "tfp_…",
    scopes: "Scopes needed: forms:read and responses:read",
    steps: [
      "In Typeform, open Account, then Your settings, then Personal tokens.",
      "Generate a token with the two scopes above and paste it here.",
    ],
    revoke: "In Typeform, open Your settings → Personal tokens and delete the token.",
    brings: "Forms, logic, responses",
    responses: true,
  },
  jotform: {
    id: "jotform",
    name: "Jotform",
    initials: "JF",
    color: "#FF6100",
    access: "api",
    credentialLabel: "API key",
    placeholder: "Your Jotform API key",
    regions: [
      { value: "us", label: "Standard (api.jotform.com)" },
      { value: "eu", label: "EU (eu-api.jotform.com)" },
    ],
    scopes: "Permission needed: Read access",
    steps: [
      "In Jotform, open Settings, then API.",
      "Create a new key with Read access and paste it here.",
    ],
    revoke: "In Jotform, open Settings → API and delete the key.",
    brings: "Forms, logic, responses",
    responses: true,
  },
  google_forms: {
    id: "google_forms",
    name: "Google Forms",
    initials: "GF",
    color: "#673AB7",
    access: "link",
    credentialLabel: "The form's public link",
    placeholder: "https://forms.gle/…",
    steps: [
      "In Google Forms: Send, then the link icon.",
      "Copy the link and paste it here.",
    ],
    brings: "Forms and sections",
    responses: false,
  },
  microsoft_forms: {
    id: "microsoft_forms",
    name: "Microsoft Forms",
    initials: "MF",
    color: "#038387",
    access: "link",
    credentialLabel: "The form's public link",
    placeholder: "https://forms.office.com/r/…",
    steps: [
      "In Microsoft Forms: Collect responses, then Copy link.",
      "Make sure anyone can respond, then paste the link here.",
    ],
    brings: "Forms and branching",
    responses: false,
  },
  surveymonkey: {
    id: "surveymonkey",
    name: "SurveyMonkey",
    initials: "SM",
    color: "#00BF6F",
    access: "api",
    credentialLabel: "Access token",
    placeholder: "Your private app's access token",
    regions: [
      { value: "us", label: "Standard (api.surveymonkey.com)" },
      { value: "eu", label: "EU (api.eu.surveymonkey.com)" },
    ],
    scopes: "Scopes needed: surveys_read and responses_read_detail",
    steps: [
      "On developer.surveymonkey.com, open My apps and create a private app.",
      "Give it the two scopes above, then copy the access token from Settings.",
    ],
    revoke: "On developer.surveymonkey.com, open My apps and delete the app.",
    brings: "Forms and responses",
    responses: true,
  },
  tally: {
    id: "tally",
    name: "Tally",
    initials: "T",
    color: "#000000",
    access: "api",
    credentialLabel: "API key",
    placeholder: "tly-…",
    steps: ["In Tally, open Settings, then API keys.", "Create a key and paste it here."],
    revoke: "In Tally, open Settings → API keys and delete the key.",
    brings: "Forms, logic, responses",
    responses: true,
  },
  wufoo: {
    id: "wufoo",
    name: "Wufoo",
    initials: "W",
    color: "#CF4B28",
    access: "api",
    credentialLabel: "API key",
    placeholder: "XXXX-XXXX-XXXX-XXXX",
    subdomain: {
      label: "Account subdomain",
      placeholder: "yourname (from yourname.wufoo.com)",
    },
    steps: [
      "In Wufoo, open Account, then API information.",
      "Copy the API key and your subdomain and paste them here.",
    ],
    revoke: "In Wufoo, open API information and generate a new key to retire this one.",
    brings: "Forms and responses",
    responses: true,
  },
  formstack: {
    id: "formstack",
    name: "Formstack",
    initials: "FS",
    color: "#21B573",
    access: "api",
    credentialLabel: "Personal access token",
    placeholder: "Your Formstack access token",
    steps: [
      "In Formstack, open Account, then API, then Applications.",
      "Create an application and paste its access token here.",
    ],
    revoke: "In Formstack, open API → Applications and delete the application.",
    brings: "Forms, logic, responses",
    responses: true,
  },
};
