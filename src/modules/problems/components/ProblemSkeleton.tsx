/** Placeholder with the problem page's shape, shown for the moment its URL-specific part streams in. */
export function ProblemSkeleton() {
  return (
    <div aria-hidden="true" className="animate-pulse pt-8 motion-reduce:animate-none">
      <div className="h-4 w-24 rounded-sm bg-band" />
      <div className="mt-6 flex items-start gap-6 sm:gap-8">
        <div className="h-40 w-12 shrink-0 rounded-sm bg-band ring-1 ring-line" />
        <div className="w-full max-w-2xl space-y-3">
          <div className="h-4 w-32 rounded-sm bg-band" />
          <div className="h-12 w-full rounded-sm bg-band" />
          <div className="h-12 w-2/3 rounded-sm bg-band" />
        </div>
      </div>
    </div>
  );
}
