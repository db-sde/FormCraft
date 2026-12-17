import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  capWarning,
  describeRule,
  describeRuns,
  nextRun,
  ScheduleRule,
  ScheduleSettings,
  trendKindOf,
  upcomingRuns,
  wavesCsv,
  withinEnd,
  type WaveItem,
} from "@/domains/surveys/schedule-rules";
import { localParts, remindersUntil, skipReasonText } from "@/domains/surveys/model";
import { linkClosed } from "@/domains/surveys/invite";
import type { QuestionV1 } from "@/domains/forms/schema/v1";

const IST = "Asia/Kolkata";
const at = (iso: string) => Date.parse(iso);
const local = (t: number, tz: string) => {
  const p = localParts(t, tz);
  return `${p.date} ${String(Math.floor(p.minutes / 60)).padStart(2, "0")}:${String(p.minutes % 60).padStart(2, "0")}`;
};

describe("recurring survey dates (P3 spec 42)", () => {
  const firstTuesday: ScheduleRule = { every: "month", nth: 1, weekday: 2, time: 600 };

  it("finds the first Tuesday at 10:00 AM in the schedule's zone", () => {
    // Wave 6 went on Tue 1 Dec 2026; the next is Tue 5 Jan 2027.
    const next = nextRun(firstTuesday, IST, at("2026-12-01T04:30:00Z"));
    expect(local(next, IST)).toBe("2027-01-05 10:00");
    expect(next).toBe(at("2027-01-05T04:30:00Z"));
    const three = upcomingRuns(firstTuesday, IST, at("2026-12-20T00:00:00Z"), 3);
    expect(describeRuns(three, IST, 600)).toBe(
      "Waves go out on Tue 5 Jan, Tue 2 Feb and Tue 2 Mar 2027 at 10:00 AM.",
    );
  });

  it("keeps 10:00 AM across daylight saving", () => {
    const weekly: ScheduleRule = { every: "week", weekday: 1, time: 600 };
    const ny = "America/New_York";
    const runs = upcomingRuns(weekly, ny, at("2027-03-01T00:00:00Z"), 3);
    // 8 Mar 2027 is before the change (UTC-5); 15 Mar after (UTC-4).
    expect(runs.map((t) => local(t, ny))).toEqual([
      "2027-03-01 10:00",
      "2027-03-08 10:00",
      "2027-03-15 10:00",
    ]);
    expect(runs[1]! - runs[0]!).toBe(7 * 86_400_000);
    expect(runs[2]! - runs[1]!).toBe(7 * 86_400_000 - 3_600_000);
  });

  it("does the last weekday, a day of the month, and quarters", () => {
    const last: ScheduleRule = { every: "month", nth: -1, weekday: 5, time: 540 };
    expect(local(nextRun(last, "UTC", at("2027-01-01T00:00:00Z")), "UTC")).toBe(
      "2027-01-29 09:00",
    );
    const day15: ScheduleRule = { every: "quarter", day: 15, time: 600 };
    const q = upcomingRuns(day15, "UTC", at("2027-02-01T00:00:00Z"), 3);
    expect(q.map((t) => local(t, "UTC"))).toEqual([
      "2027-04-15 10:00",
      "2027-07-15 10:00",
      "2027-10-15 10:00",
    ]);
    expect(describeRule(day15)).toBe("Quarterly, day 15");
    expect(describeRule(firstTuesday)).toBe("Monthly, first Tuesday");
    expect(describeRule({ every: "week", weekday: 2, time: 0 })).toBe(
      "Weekly on Tuesday",
    );
  });

  it("never offers the 29th to 31st, and checks the rule", () => {
    expect(ScheduleRule.safeParse({ every: "month", day: 31, time: 600 }).success).toBe(
      false,
    );
    expect(ScheduleRule.safeParse({ every: "month", time: 600 }).success).toBe(false);
    expect(ScheduleRule.safeParse({ every: "week", weekday: 1, time: 605 }).success).toBe(
      false,
    );
  });

  it("starts on the start date, and stops at the end", () => {
    const runs = upcomingRuns(firstTuesday, IST, at("2026-12-20T00:00:00Z"), 5, {
      startsOn: "2027-02-01",
      maxWaves: 2,
    });
    expect(runs.map((t) => local(t, IST))).toEqual([
      "2027-02-02 10:00",
      "2027-03-02 10:00",
    ]);
    expect(
      withinEnd(
        at("2027-03-02T04:30:00Z"),
        3,
        { endsOn: "2027-03-01", maxWaves: null },
        IST,
      ),
    ).toBe(false);
    expect(describeRuns([], IST, 600)).toBe("No more waves: the schedule has ended.");
  });

  it("resuming on 10 Jan picks 2 Feb, never the missed 5 Jan", () => {
    const next = nextRun(firstTuesday, IST, at("2027-01-10T06:00:00Z"));
    expect(local(next, IST)).toBe("2027-02-02 10:00");
  });

  it("warns when a wave can't finish before the next", () => {
    expect(capWarning({ waveNo: 7, reach: 2_500, cap: 1_000, daysApart: 7 })).toBeNull();
    expect(capWarning({ waveNo: 7, reach: 2_500, cap: 1_000, daysApart: 2 })).toBe(
      "Wave 7 needs 3 days to send at your daily limit, but waves are 2 days apart. Some people may get two in a row.",
    );
    expect(capWarning({ waveNo: 7, reach: 2_500, cap: null, daysApart: 2 })).toBeNull();
  });

  it("follows scales, ratings and single choices", () => {
    const q = (type: string, settings: object) =>
      ({ type, settings }) as unknown as QuestionV1;
    expect(trendKindOf(q("opinion_scale", { min: 0, max: 10 }))).toBe("nps");
    expect(trendKindOf(q("opinion_scale", { min: 1, max: 5 }))).toBe("average");
    expect(trendKindOf(q("rating", { max: 5 }))).toBe("average");
    expect(trendKindOf(q("single_select", { options: [] }))).toBe("choice");
    expect(trendKindOf(q("long_text", {}))).toBeNull();
  });

  it("validates settings", () => {
    const base = {
      name: "Monthly NPS",
      listId: null,
      rule: firstTuesday,
      startsOn: "2027-01-05",
      ends: { kind: "never" },
      skipRecentDays: 45,
      linkDays: null,
      trendQuestionId: null,
      email: {
        fromName: "Lotus Fibre",
        replyTo: "owner@example.com",
        subject: "A quick question",
        message: "Hi",
      },
    };
    expect(ScheduleSettings.safeParse(base).success).toBe(true);
    expect(ScheduleSettings.safeParse({ ...base, skipRecentDays: 3 }).success).toBe(
      false,
    );
    expect(ScheduleSettings.safeParse({ ...base, linkDays: 10 }).success).toBe(false);
    expect(
      ScheduleSettings.safeParse({ ...base, ends: { kind: "after", waves: 60 } }).success,
    ).toBe(false);
  });
});

describe("waves", () => {
  it("names why someone was skipped", () => {
    expect(skipReasonText("answered:2026-12-03:6")).toBe("Answered on 3 Dec (wave 6)");
    expect(skipReasonText("answered:2026-11-03:")).toBe("Answered on 3 Nov");
    expect(skipReasonText("next_wave")).toBe("The next wave started first");
  });

  it("closes a wave's links when it closes", () => {
    const sent = "2026-12-01T04:30:00Z";
    const close = "2027-01-05T04:30:00Z";
    expect(linkClosed({ sent_at: sent, links_close_at: close }, at(close) - 1)).toBe(
      false,
    );
    expect(linkClosed({ sent_at: sent, links_close_at: close }, at(close))).toBe(true);
    // A wave closes at its own time, even past LINK_DAYS (quarterly).
    expect(
      linkClosed({ sent_at: sent, links_close_at: "2027-03-01T00:00:00Z" }, at(close)),
    ).toBe(false);
    expect(linkClosed({ sent_at: sent, links_close_at: null }, at(close))).toBe(true);
    expect(linkClosed({ sent_at: sent }, at("2026-12-20T00:00:00Z"))).toBe(false);
  });

  it("stops reminders when links close", () => {
    const finished = at("2026-12-02T00:00:00Z");
    expect(remindersUntil({ links_close_at: null }, finished)).toBe(
      "2027-01-02T00:00:00.000Z",
    );
    expect(remindersUntil({ links_close_at: "2026-12-10T00:00:00Z" }, finished)).toBe(
      "2026-12-10T00:00:00.000Z",
    );
  });

  it("exports the waves table", () => {
    const wave = (n: number, nps: number | null, open = false): WaveItem => ({
      id: `w${n}`,
      waveNo: n,
      at: `2026-0${n}-07T04:30:00Z`,
      status: "sent",
      open,
      sent: 100,
      skipped: 5,
      responses: 30,
      promoters: 15,
      passives: 9,
      detractors: 6,
      trendValue: nps,
      trendN: 30,
      breakdown: null,
    });
    const csv = wavesCsv([wave(1, 31), wave(2, -12, true)], IST, { kind: "nps" });
    expect(csv.split("\r\n")).toEqual([
      "Wave,Date,Sent,Skipped,Responses,Rate (%),Promoters,Passives,Detractors,NPS,Status",
      "1,2026-01-07,100,5,30,30,15,9,6,31,Closed",
      "2,2026-02-07,100,5,30,30,15,9,6,-12,In progress",
      "",
    ]);
  });
});
