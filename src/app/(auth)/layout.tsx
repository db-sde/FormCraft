import { Brand } from "@/components/app-shell/brand";
import { AuthProviders } from "@/components/auth/auth-providers";
import { googleSignInEnabled } from "@/domains/identity/providers";
import { currentAppHost } from "@/lib/white-label/current-app-host";

/** The logo above a centred index card on the paper background. On
 * phones the card loses its frame and fills the screen. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // On an agency's own sign-in address (white-label phase C) there's no
  // Google button: Google's consent screen names Haikuform's app.
  const { brand } = await currentAppHost();
  const google = brand ? false : await googleSignInEnabled();
  const wl = brand?.whiteLabel;
  return (
    <div className="bg-card sm:bg-background flex min-h-dvh flex-col px-5 pt-14 pb-6 sm:items-center sm:px-8 sm:py-10">
      <Brand size="sm" className="sm:hidden" />
      <div className="flex w-full flex-1 flex-col sm:max-w-[396px] sm:flex-none sm:items-center sm:gap-6 sm:pt-[6vh]">
        <Brand className="hidden sm:flex" />
        <AuthProviders google={google}>{children}</AuthProviders>
      </div>
      {wl && (wl.supportEmail || wl.legal?.termsUrl || wl.legal?.privacyUrl) && (
        <p className="text-muted-foreground mt-8 flex flex-wrap justify-center gap-x-3 gap-y-1 text-center text-[13px]">
          {wl.supportEmail && (
            <span>
              Need help?{" "}
              <a className="underline" href={`mailto:${wl.supportEmail}`}>
                {wl.supportEmail}
              </a>
            </span>
          )}
          {wl.legal?.termsUrl && (
            <a className="underline" href={wl.legal.termsUrl} rel="noopener noreferrer">
              Terms
            </a>
          )}
          {wl.legal?.privacyUrl && (
            <a className="underline" href={wl.legal.privacyUrl} rel="noopener noreferrer">
              Privacy
            </a>
          )}
        </p>
      )}
    </div>
  );
}
