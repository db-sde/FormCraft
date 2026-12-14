"use client";

import Link from "next/link";
import { PhoneHeaderSlot } from "./phone-header-slot";
import { usePathname } from "next/navigation";
import { Share2 } from "lucide-react";
import type { PublishState } from "@/domains/forms/queries";
import {
  FormPhoneHeader,
  FormPhoneStatusLine,
  FormPhoneTabs,
  type FormPhoneStatus,
  type FormPhoneTab,
} from "./form-phone-nav";

export function phoneStatusFor(state: PublishState): FormPhoneStatus {
  switch (state) {
    case "live":
      return { text: "Live", tone: "good" };
    case "unpublished":
      return { text: "Unpublished · the link is off", tone: "muted" };
    case "archived":
      return { text: "Archived", tone: "muted" };
    default:
      return { text: "Draft · not published yet", tone: "muted" };
  }
}

function tabFor(pathname: string): FormPhoneTab {
  return /\/responses(\/|$)/.test(pathname) ? "responses" : "settings";
}

/** The header of a form's Responses, Settings, Integrations and Share
 * pages on a phone: the same as the builder's (phone fixes P1-3). */
export function FormPhoneTop({
  formId,
  title,
  state,
}: {
  formId: string;
  title: string;
  state: PublishState;
}) {
  return (
    <FormPhoneHeader
      title={title}
      status={<FormPhoneStatusLine status={phoneStatusFor(state)} />}
      actions={
        <>
          <PhoneHeaderSlot />
          {state === "live" ? (
            <Link
              href={`/forms/${formId}/share`}
              aria-label="Share"
              className="fc-focus hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
            >
              <Share2 className="size-5" />
            </Link>
          ) : null}
        </>
      }
    />
  );
}

/** Their bottom tab bar, the current tab picked from the address. */
export function FormPhoneBottom({
  formId,
  responseCount,
  viewOnly,
}: {
  formId: string;
  responseCount: number;
  viewOnly: boolean;
}) {
  const pathname = usePathname();
  return (
    <FormPhoneTabs
      formId={formId}
      active={tabFor(pathname)}
      responseCount={responseCount}
      viewOnly={viewOnly}
    />
  );
}
