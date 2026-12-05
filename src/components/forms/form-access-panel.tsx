"use client";

import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";
import {
  setCaptchaAction,
  setFormPasswordAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/domains/forms/access-rules";

export type FormAccessSettings = {
  captchaRequired: boolean;
  passwordProtected: boolean;
};

const rowClass =
  "bg-background flex cursor-pointer items-start justify-between gap-4 rounded-sm px-3 py-2.5";
const hintClass = "text-muted-foreground text-[12.5px] leading-normal";

/**
 * Who can respond (master spec F-26, F-48): a shared password, or a
 * CAPTCHA. Both change the live link at once, without republishing, so
 * only people who may publish can change them. Close date and response
 * limit are in Open & closing (other screens §5).
 */
export function FormAccessPanel({
  formId,
  initial,
  captchaAvailable,
  canManage,
  only,
}: {
  formId: string;
  initial: FormAccessSettings;
  /** The server has Turnstile keys. */
  captchaAvailable: boolean;
  canManage: boolean;
  /** Which part to show: each has its own section in Settings. */
  only: "password" | "spam";
}) {
  const [savingPassword, startSavingPassword] = useTransition();
  const [savingCaptcha, startSavingCaptcha] = useTransition();
  const [password, setPassword] = useState("");
  const [protectedNow, setProtectedNow] = useState(initial.passwordProtected);
  const [captcha, setCaptcha] = useState(initial.captchaRequired);

  function savePassword(next: string | null) {
    startSavingPassword(async () => {
      const result = await setFormPasswordAction(formId, next);
      if (result.ok) {
        setProtectedNow(next !== null);
        setPassword("");
        toast.success(next === null ? "Password removed." : "Password saved.", {
          description:
            next === null
              ? "Anyone with the link can open the form again."
              : "People who used the old password will need the new one.",
        });
      } else {
        toast.error("Couldn't save the password.", { description: result.message });
      }
    });
  }

  function saveCaptcha(required: boolean) {
    setCaptcha(required);
    startSavingCaptcha(async () => {
      const result = await setCaptchaAction(formId, required);
      if (result.ok) {
        toast.success("Saved.");
      } else {
        setCaptcha(!required);
        toast.error("Couldn't save that.", { description: result.message });
      }
    });
  }

  const disabled = !canManage;

  return (
    <div className="flex flex-col gap-[26px]" data-testid="form-access-panel">
      {only === "password" && (
        <SettingsSection
          title="Password"
          description="People must enter a shared password before they see any question. It shows someone was given the password, not who they are."
        >
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              savePassword(password);
            }}
          >
            <p className="text-sm" data-testid="password-status">
              {protectedNow
                ? "On: the form asks for a password."
                : "Off: anyone with the link can open the form."}
            </p>
            <Label htmlFor="form-password">
              {protectedNow ? "New password" : "Password"}
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="form-password"
                type="password"
                autoComplete="new-password"
                value={password}
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={PASSWORD_MAX_LENGTH}
                disabled={disabled || savingPassword}
                onChange={(e) => setPassword(e.target.value)}
                className="h-[42px] w-full sm:w-64"
              />
              <Button
                type="submit"
                className="h-[42px]"
                disabled={
                  disabled || savingPassword || password.length < PASSWORD_MIN_LENGTH
                }
                data-loading={savingPassword || undefined}
              >
                {savingPassword && <ButtonSpinner />}
                {protectedNow ? "Change password" : "Set password"}
              </Button>
              {protectedNow && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-[42px]"
                  disabled={disabled || savingPassword}
                  onClick={() => savePassword(null)}
                >
                  Remove password
                </Button>
              )}
            </div>
            <p className="text-muted-foreground text-xs">
              At least {PASSWORD_MIN_LENGTH} characters. Changing it locks out everyone
              who used the old one.
            </p>
          </form>
        </SettingsSection>
      )}
      {only === "spam" && (
        <SettingsSection
          title="Spam protection"
          description="The hidden spam trap and rate limits are always on. A CAPTCHA adds a check most people never notice."
        >
          <label className={rowClass}>
            <span className="flex flex-col gap-0.5">
              <b className="text-sm">Require a CAPTCHA to submit</b>
              <span className={hintClass}>
                {captchaAvailable
                  ? "Uses Cloudflare Turnstile. If the check can't run, the submission is refused and the person can try again; their answers stay saved."
                  : "The bot check isn't set up on this site yet, so it can't be turned on for now. The spam trap and rate limits still protect this form."}
              </span>
            </span>
            <Switch
              checked={captcha}
              disabled={disabled || savingCaptcha || (!captchaAvailable && !captcha)}
              onCheckedChange={saveCaptcha}
              aria-label="Require a CAPTCHA to submit"
            />
          </label>
        </SettingsSection>
      )}
    </div>
  );
}
