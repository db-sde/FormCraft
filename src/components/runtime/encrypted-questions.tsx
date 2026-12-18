"use client";

import { createContext, useContext } from "react";

/**
 * Encrypted forms (P3 spec 38): which questions the respondent's browser
 * encrypts, and the keys of files it encrypted before uploading them
 * (kept in this tab's memory only, and sealed into the answers at
 * submit). Absent on forms that encrypt nothing and in the builder's
 * preview.
 */
export type EncryptedFileMeta = {
  key: string;
  iv: string;
  name: string;
  type: string;
  size: number;
};

export type EncryptedQuestions = {
  ids: ReadonlySet<string>;
  files: Map<string, EncryptedFileMeta>;
};

export const EncryptedQuestionsContext = createContext<EncryptedQuestions | null>(null);

export function useEncryptedQuestions(): EncryptedQuestions | null {
  return useContext(EncryptedQuestionsContext);
}
