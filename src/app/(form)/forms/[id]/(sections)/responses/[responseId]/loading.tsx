import { Skeleton } from "@/components/ui/skeleton";

/**
 * A response opening from the table. Without this, a click on a name
 * showed nothing until the page arrived, which on a slow line read as
 * the link not working (QA FC24-04, run 24).
 */
export default function ResponseLoading() {
  return (
    <div
      className="flex flex-col gap-5"
      aria-busy="true"
      aria-label="Opening the response"
    >
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-72" />
      <div className="grid gap-3.5 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
