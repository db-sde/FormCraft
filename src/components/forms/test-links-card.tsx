"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus } from "lucide-react";
import {
  createTestLinkAction,
  revokeTestLinkAction,
} from "@/app/(form)/forms/[id]/(sections)/share/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { LocalTime } from "@/components/local-time";
import {
  DEFAULT_TEST_SETTINGS,
  expiresAt,
  KEEP_DAYS,
  MAX_ACTIVE_TEST_LINKS,
  TEST_EXPIRY,
  TEST_EXPIRY_LABEL,
  type TestExpiry,
  type TestLinkSettings,
} from "@/domains/testing/settings";
import { toast } from "@/lib/toast";
import { useLiveList } from "@/components/shared/use-live-list";
import { cn } from "cn";

export type TestLinkItem = {
  id: string;
  name: string;
  target: "live" | "draft";
  madeBy: string;
  createdAt: string;
  expiresAt: string | null;
  tests: number;
};

/**
 * Test links (P3 spec 55), on Share: up to five at a time. A link's
 * address is shown once, when it's made; only its hash is kept.
 */
export function TestLinksCard({
  formId,
  links: serverLinks,
  published,
  linkBase,
}: {
  formId: string;
  links: TestLinkItem[];
  /** Never published: only the draft can be tested. */
  published: boolean;
  /** Where links point, without the token: "https://…/t/". */
  linkBase: string;
}) {
  const router = useRouter();
  // The count and list change with the action's answer (HF-123).
  const { list: links, add, remove } = useLiveList(serverLinks);
  const [pending, start] = useTransition();
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<{ name: string; url: string } | null>(null);
  const [name, setName] = useState("");
  const [target, setTarget] = useState<"live" | "draft">(published ? "live" : "draft");
  const [expiry, setExpiry] = useState<TestExpiry>("14d");
  const [settings, setSettings] = useState<TestLinkSettings>(DEFAULT_TEST_SETTINGS);
  const full = links.length >= MAX_ACTIVE_TEST_LINKS;

  function create() {
    start(async () => {
      const result = await createTestLinkAction(formId, {
        name,
        target,
        expiry,
        settings,
      });
      if (!result.ok) return void toast.error(result.message);
      if (result.id)
        add({
          id: result.id,
          name: name.trim(),
          target,
          madeBy: "You",
          createdAt: new Date().toISOString(),
          expiresAt: expiresAt(expiry),
          tests: 0,
        });
      setMade({ name: name.trim(), url: `${linkBase}${result.token}` });
      setMaking(false);
      setName("");
      setSettings(DEFAULT_TEST_SETTINGS);
      router.refresh();
    });
  }

  async function revoke(link: TestLinkItem) {
    const ok = await confirmDialog({
      title: `Revoke "${link.name}"?`,
      description:
        "The link stops working at once. Test responses already sent stay until they're deleted.",
      confirmLabel: "Revoke",
      destructive: true,
    });
    if (!ok) return;
    start(async () => {
      const result = await revokeTestLinkAction(formId, link.id);
      if (!result.ok) return void toast.error(result.message);
      remove(link.id);
      toast.success("Link revoked.");
      router.refresh();
    });
  }

  const set = <K extends keyof TestLinkSettings>(key: K, value: TestLinkSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  return (
    <div className="flex flex-col gap-4" data-testid="test-links">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-[13.5px]">
          Anyone with this link can send test responses. They won&apos;t count, and your
          apps won&apos;t get them.
        </p>
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground text-[13px] tabular-nums">
            {links.length} of {MAX_ACTIVE_TEST_LINKS}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={full || making}
            title={full ? "Revoke a link to make another." : undefined}
            onClick={() => {
              setMade(null);
              setMaking(true);
            }}
          >
            <Plus /> New link
          </Button>
        </div>
      </div>

      {made && (
        <div className="bg-muted flex flex-col gap-1.5 rounded-sm px-3 py-2.5">
          <div className="text-[13px]">
            <b>{made.name}</b>: copy it now. For safety it isn&apos;t shown again.
          </div>
          <div className="flex items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate text-[12.5px]"
              data-testid="test-link-url"
            >
              {made.url}
            </code>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard.writeText(made.url);
                toast.success("Link copied.");
              }}
            >
              <Copy /> Copy
            </Button>
          </div>
        </div>
      )}

      {making && (
        <section
          aria-label="New test link"
          className="border-border flex flex-col gap-3.5 rounded-lg border p-3.5"
        >
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="test-link-name">Name</Label>
              <Input
                id="test-link-name"
                value={name}
                maxLength={60}
                placeholder="Priya's checks"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Version to test</Label>
              <Select
                value={target}
                onValueChange={(v) => setTarget(v === "draft" ? "draft" : "live")}
              >
                <SelectTrigger aria-label="Version to test" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {published && <SelectItem value="live">Live version</SelectItem>}
                  <SelectItem value="draft">Draft (unpublished changes)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Link expires</Label>
              <Select value={expiry} onValueChange={(v) => setExpiry(v as TestExpiry)}>
                <SelectTrigger aria-label="Link expires" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TEST_EXPIRY.map((e) => (
                    <SelectItem key={e} value={e}>
                      {TEST_EXPIRY_LABEL[e]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Keep test responses</Label>
              <Select
                value={String(settings.keepDays)}
                onValueChange={(v) => set("keepDays", Number(v))}
              >
                <SelectTrigger aria-label="Keep test responses" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KEEP_DAYS.map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {d} days
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <ToggleRow
            label="Email me the notifications"
            hint='Subject starts with "[Test]"'
            checked={settings.notify}
            onChange={(v) => set("notify", v)}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[14px] font-medium">
                Confirmation email to the respondent
              </div>
            </div>
            <Select
              value={settings.confirmation}
              onValueChange={(v) => set("confirmation", v === "off" ? "off" : "members")}
            >
              <SelectTrigger aria-label="Confirmation email" className="w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="members">Only to workspace members</SelectItem>
                <SelectItem value="off">Off</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <ToggleRow
            label="Send to webhooks and Zapier"
            hint='Sent with "test": true and X-Haikuform-Test: 1'
            checked={settings.webhooks}
            onChange={(v) => set("webhooks", v)}
          />
          <p className="text-muted-foreground text-[12.5px]">
            Other integrations never get test responses. HubSpot and Google Sheets will
            log them as &ldquo;Skipped: test&rdquo;.
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={create} disabled={pending || !name.trim()}>
              {pending && <ButtonSpinner />}
              Make link
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMaking(false)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      {links.length > 0 && (
        <table className="w-full text-[13.5px]">
          <thead>
            <tr className="text-muted-foreground text-left text-[12px]">
              <th className="py-1.5 font-semibold">Name</th>
              <th className="py-1.5 font-semibold">Version</th>
              <th className="py-1.5 font-semibold">Expires</th>
              <th className="py-1.5 text-right font-semibold">Tests</th>
              <th className="py-1.5" />
            </tr>
          </thead>
          <tbody>
            {links.map((link) => (
              <tr key={link.id} className="border-border border-t">
                <td className="py-2">
                  <div className="font-semibold">{link.name}</div>
                  <div className="text-muted-foreground text-[12px]">
                    Made by {link.madeBy} ·{" "}
                    <LocalTime iso={link.createdAt} variant="day" />
                  </div>
                </td>
                <td className="py-2">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11.5px] font-bold",
                      link.target === "draft"
                        ? "bg-[#fdf1d6] text-[#7a4b00]"
                        : "bg-accent border-border border",
                    )}
                  >
                    {link.target === "draft" ? "Draft" : "Live version"}
                  </span>
                </td>
                <td className="py-2">
                  {link.expiresAt ? (
                    <LocalTime iso={link.expiresAt} variant="day" />
                  ) : (
                    "Never"
                  )}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {link.tests.toLocaleString()}
                </td>
                <td className="py-2 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => revoke(link)}
                  >
                    Revoke
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span>
        <span className="block text-[14px] font-medium">{label}</span>
        <span className="text-muted-foreground block text-[12.5px]">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </label>
  );
}
