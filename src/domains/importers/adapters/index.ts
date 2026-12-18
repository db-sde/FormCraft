import type { ImportTool } from "../tools";
import { formstackAdapter } from "./formstack";
import { jotformAdapter } from "./jotform";
import { surveyMonkeyAdapter } from "./surveymonkey";
import { tallyAdapter } from "./tally";
import { typeformAdapter } from "./typeform";
import type { ApiAdapter } from "./types";
import { wufooAdapter } from "./wufoo";

/** The API tools' adapters (P3 spec 60); Google and Microsoft Forms are
 * read from their public links instead (public.ts). */
export const API_ADAPTERS: Partial<Record<ImportTool, ApiAdapter>> = {
  typeform: typeformAdapter,
  jotform: jotformAdapter,
  surveymonkey: surveyMonkeyAdapter,
  tally: tallyAdapter,
  wufoo: wufooAdapter,
  formstack: formstackAdapter,
};

export type { ApiAdapter, LoadedForm, SourceFormSummary } from "./types";
