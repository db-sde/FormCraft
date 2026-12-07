"use client";

import { FormCustomCss, FormRenderer } from "@/components/runtime/form-renderer";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";

/** A template to try as a respondent would (phone fixes P2-12). Like the
 * builder's Preview: nothing is saved or sent, and there's no form to
 * count a visit against. */
export function TemplatePreview({ compiled }: { compiled: CompiledFormV1 }) {
  return (
    <div className="fc-custom-scope shadow-card h-[min(640px,calc(100dvh-220px))] min-h-[480px] overflow-hidden rounded-[18px] border bg-white">
      <FormCustomCss css={compiled.schema.theme.customCss} />
      <FormRenderer
        compiled={compiled}
        brandingRemovable
        redirectOnEnding={false}
        mode="auto"
        className="h-full"
      />
    </div>
  );
}
