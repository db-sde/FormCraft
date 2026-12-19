"use client";

import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMemberCan } from "@/components/shared/member-permissions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "cn";

/** "Export" with a choice of CSV or Excel — the same table either way. */
export function ExportMenu({
  href,
  className,
  label = "Export",
  size,
  iconOnly = false,
}: {
  href: string;
  className?: string;
  label?: string;
  size?: "sm";
  /** A 44px icon button, for a phone header (phone fixes P1-7). */
  iconOnly?: boolean;
}) {
  const excelHref = `${href}${href.includes("?") ? "&" : "?"}format=xlsx`;
  // Not for a member who can't export (bug list HF-25); the export
  // routes refuse them either way.
  if (!useMemberCan("export_responses")) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {iconOnly ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Download or export"
            className={cn("size-11 rounded-full", className)}
          >
            <Download className="size-5" />
          </Button>
        ) : (
          <Button
            variant="outline"
            size={size}
            className={cn("font-semibold", className)}
          >
            <Download />
            {label}
            <ChevronDown className="size-3.5 opacity-70" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[200px]">
        <DropdownMenuItem asChild>
          <a href={excelHref} download>
            <FileSpreadsheet /> Excel (.xlsx)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={href} download>
            <FileText /> CSV (.csv)
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
