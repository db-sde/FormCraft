"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { ListSummary } from "@/domains/choice-lists/manage";
import type { ChainSource } from "@/domains/choice-lists/builder";
import { GEONAMES_CREDIT } from "@/domains/choice-lists/model";
import { ListEditor } from "@/components/lists/lists-manager";

/**
 * "Dependent dropdowns" in the question picker (P3 spec 57): where the
 * choices come from, then one dropdown per level, already linked.
 */
export function DependentChainDialog({
  lists: initial,
  sheetAllowed,
  onCreate,
  onClose,
}: {
  lists: ListSummary[];
  sheetAllowed: boolean;
  onCreate: (chain: ChainSource) => void;
  onClose: () => void;
}) {
  const [lists, setLists] = useState(initial);
  const [source, setSource] = useState<"places" | "own" | "sheet">("places");
  const [placeLevels, setPlaceLevels] = useState<2 | 3>(3);
  const [listId, setListId] = useState("");
  const [making, setMaking] = useState(false);
  const shown = lists.filter((l) => l.source === (source === "sheet" ? "sheet" : "own"));
  const picked = shown.find((l) => l.id === listId) ?? null;

  if (making)
    return (
      <ListEditor
        list={null}
        onClose={(saved) => {
          setMaking(false);
          if (!saved) return;
          setLists((ls) => [
            ...ls,
            {
              id: saved.id,
              name: saved.name,
              levels: saved.levels,
              source: "own",
              itemCount: 0,
              usedBy: 0,
              updatedAt: new Date().toISOString(),
              refreshedAt: null,
              lastError: null,
              paused: false,
              copiedFrom: null,
            },
          ]);
          setListId(saved.id);
        }}
      />
    );

  const option = (key: typeof source, title: string, text: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={source === key}
      onClick={() => {
        setSource(key);
        setListId("");
      }}
      className={cn(
        "flex flex-col items-start gap-0.5 rounded-md border p-3 text-left",
        source === key ? "border-ink bg-accent" : "border-border",
      )}
    >
      <b className="text-sm">{title}</b>
      <span className="text-muted-foreground text-xs">{text}</span>
    </button>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="chain-dialog">
        <DialogHeader>
          <DialogTitle>Dependent dropdowns</DialogTitle>
          <DialogDescription>
            Each level is its own dropdown question, with choices that depend on the one
            above.
          </DialogDescription>
        </DialogHeader>
        <div
          role="radiogroup"
          aria-label="Where the choices come from"
          className="grid gap-2"
        >
          {option(
            "places",
            "Places",
            "Country, state or region, and city. " + GEONAMES_CREDIT + ".",
          )}
          {option(
            "own",
            "My own list",
            "Pasted rows or a CSV, such as product then model.",
          )}
          {option(
            "sheet",
            "Google Sheet",
            "A list read from a sheet, refreshed every 15 minutes.",
          )}
        </div>
        {source === "places" && (
          <label className="flex items-center gap-2 text-sm">
            Levels
            <select
              className="border-border h-9 rounded-md border px-2"
              value={placeLevels}
              onChange={(e) => setPlaceLevels(Number(e.target.value) as 2 | 3)}
            >
              <option value={3}>Country, state and city</option>
              <option value={2}>Country and state</option>
            </select>
          </label>
        )}
        {source === "sheet" && !sheetAllowed && (
          <p
            className="bg-accent rounded-sm px-3 py-2 text-sm"
            data-testid="sheet-lists-plan"
          >
            Lists from Google Sheets are on Pro and up.
          </p>
        )}
        {source !== "places" && (source === "own" || sheetAllowed) && (
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex flex-col gap-1">
              List
              <select
                aria-label="List"
                className="border-border h-9 rounded-md border px-2"
                value={listId}
                onChange={(e) => setListId(e.target.value)}
              >
                <option value="">Choose a list</option>
                {shown.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.levels.join(" › ")})
                  </option>
                ))}
              </select>
            </label>
            {source === "own" ? (
              <Button
                variant="outline"
                className="self-start"
                onClick={() => setMaking(true)}
              >
                New list
              </Button>
            ) : (
              <a
                href="/lists"
                target="_blank"
                rel="noreferrer"
                className="self-start underline"
              >
                Make a sheet list on the Lists page
              </a>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={source !== "places" && !picked}
            onClick={() =>
              onCreate(
                source === "places"
                  ? { source: "places", levels: placeLevels }
                  : { source: "list", listId: picked!.id, levels: picked!.levels },
              )
            }
          >
            Add {source === "places" ? placeLevels : (picked?.levels.length ?? "")}{" "}
            questions
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
